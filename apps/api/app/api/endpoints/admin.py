"""The admin console's API: overview statistics, paginated tables, record details, message actions,
CSV export and system health. Every route needs a signed-in admin (require_admin)."""
import asyncio
import csv
import io
import os
import platform
import re
import time
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from typing import Callable, Optional

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import APIRouter, Depends, Header, HTTPException, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.core.config import settings
from app.core.db import get_database, get_redis
from app.core.security import SESSIONS, bearer, require_admin, sha256_hex
from app.services.visitor_info import client_ip, parse_user_agent, referrer_host

router = APIRouter(dependencies=[Depends(require_admin)])

STARTED_AT = datetime.utcnow()
MAX_SCAN = 50_000        # records read for one overview: plenty for a portfolio, bounded for safety
MAX_EXPORT = 20_000

# collection -> (time field, fields searched by ?q=)
TABLES = {
    "visitors": ("visited_at", ["url", "referrer", "ip_address", "user_agent", "language", "timezone", "utm_source", "title"]),
    "messages": ("created_at", ["name", "email", "company", "job", "message", "budget"]),
    "downloads": ("downloaded_at", ["file_type", "source", "ip_address", "user_agent"]),
    "chat_logs": ("created_at", ["question", "answer", "ip_address", "mode"]),
    "events": ("created_at", ["name", "label", "path", "ip_address"]),
}


# ---------------------------------------------------------------- helpers
def db_or_503():
    db = get_database()
    if db is None:
        raise HTTPException(status_code=503, detail="The database isn't connected.")
    return db


def iso(value):
    return value.isoformat() + "Z" if isinstance(value, datetime) else value


def clean(doc: dict) -> dict:
    """JSON-safe copy of a document, with the readable facts the console shows next to the raw ones."""
    out = {k: (str(v) if isinstance(v, ObjectId) else iso(v)) for k, v in doc.items()}
    out["id"] = out.pop("_id", None)
    if "ip_address" in out:
        out["ip_address"] = client_ip(out.get("ip_address"), None)
    if "user_agent" in out:
        out.update(parse_user_agent(out.get("user_agent")))
    if "referrer" in out:
        out["referrer_host"] = referrer_host(out.get("referrer"))
    return out


def oid(value: str) -> ObjectId:
    try:
        return ObjectId(value)
    except (InvalidId, TypeError):
        raise HTTPException(status_code=404, detail="Record not found")


def since(days: int) -> Optional[datetime]:
    return datetime.utcnow() - timedelta(days=days) if days > 0 else None


def build_filter(collection: str, q: str = "", days: int = 0, extra: Optional[dict] = None) -> dict:
    time_field, search_fields = TABLES[collection]
    clauses = []
    if q.strip():
        rx = {"$regex": re.escape(q.strip()[:100]), "$options": "i"}
        clauses.append({"$or": [{f: rx} for f in search_fields]})
    start = since(days)
    if start:
        clauses.append({time_field: {"$gte": start}})
    if extra:
        clauses.append(extra)
    return {"$and": clauses} if clauses else {}


async def guarded(coro):
    try:
        return await asyncio.wait_for(coro, timeout=20)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Database unavailable: {e.__class__.__name__}")


async def paginate(collection: str, flt: dict, page: int, size: int, keep: Optional[Callable[[dict], bool]] = None) -> dict:
    """One page of a collection, newest first. `keep` filters on derived facts (device, bot) after reading."""
    db = db_or_503()
    time_field = TABLES[collection][0]

    async def run():
        col = db[collection]
        if keep is None:
            total = await col.count_documents(flt)
            cursor = col.find(flt).sort(time_field, -1).skip((page - 1) * size).limit(size)
            items = [clean(d) async for d in cursor]
        else:  # derived filters: read the matching window, filter, then slice
            rows = [clean(d) async for d in col.find(flt).sort(time_field, -1).limit(MAX_SCAN)]
            rows = [r for r in rows if keep(r)]
            total, items = len(rows), rows[(page - 1) * size: page * size]
        return {"items": items, "total": total, "page": page, "size": size,
                "pages": max(1, -(-total // size))}

    return await guarded(run())


def top(counter: Counter, n: int = 10) -> list:
    return [{"label": k or "unknown", "count": c} for k, c in counter.most_common(n)]


def visitor_key(v: dict) -> str:
    return v.get("session_id") or f"{v.get('ip_address')}|{v.get('user_agent')}"


# ---------------------------------------------------------------- overview
@router.get("/overview")
async def overview(days: int = Query(30, ge=0, le=3650), tz_offset: int = Query(0, ge=-840, le=840)):
    """Everything the Overview tab draws, for the last `days` days (0 = all time).
    `tz_offset` is the browser's offset from UTC in minutes, so days and hours match the admin's clock."""
    db = db_or_503()
    start = since(days)
    shift = timedelta(minutes=tz_offset)

    async def window(collection: str, projection: Optional[dict] = None, field: Optional[str] = None):
        field = field or TABLES[collection][0]
        flt = {field: {"$gte": start}} if start else {}
        return [d async for d in db[collection].find(flt, projection).sort(field, -1).limit(MAX_SCAN)]

    async def run():
        visits_raw, downloads, messages, chats, events = await asyncio.gather(
            window("visitors", {"user_agent": 1, "ip_address": 1, "session_id": 1, "visited_at": 1, "url": 1,
                                "referrer": 1, "language": 1, "timezone": 1, "screen_resolution": 1,
                                "utm_source": 1, "returning": 1}),
            window("downloads"), window("messages"), window("chat_logs"), window("events"),
        )
        totals_all = {name: await db[name].count_documents({}) for name in TABLES}
        unreplied_all = await db["messages"].count_documents({"replied": {"$ne": True}})

        visits = []
        for v in visits_raw:
            v["ip_address"] = client_ip(v.get("ip_address"), None)
            v.update(parse_user_agent(v.get("user_agent")))
            visits.append(v)
        humans = [v for v in visits if not v["is_bot"]]

        # previous period of the same length, for the trend arrows
        prev = None
        if start:
            prev_start = start - timedelta(days=days)
            prev_visits = await db["visitors"].count_documents({"visited_at": {"$gte": prev_start, "$lt": start}})
            prev_msgs = await db["messages"].count_documents({"created_at": {"$gte": prev_start, "$lt": start}})
            prev_dl = await db["downloads"].count_documents({"downloaded_at": {"$gte": prev_start, "$lt": start}})
            prev_chats = await db["chat_logs"].count_documents({"created_at": {"$gte": prev_start, "$lt": start}})
            prev = {"visits": prev_visits, "messages": prev_msgs, "downloads": prev_dl, "chats": prev_chats}

        # daily series in the admin's local time
        local_today = (datetime.utcnow() + shift).date()
        span = days if days > 0 else max(1, min(365, (local_today - ((min((v["visited_at"] for v in visits), default=datetime.utcnow())) + shift).date()).days + 1))
        series = {(local_today - timedelta(days=i)).isoformat(): {"visits": 0, "humans": 0, "unique": set(), "downloads": 0, "messages": 0, "chats": 0}
                  for i in range(span - 1, -1, -1)}

        def bucket(dt: datetime):
            return series.get((dt + shift).date().isoformat()) if isinstance(dt, datetime) else None

        hours = [0] * 24
        weekdays = [0] * 7
        for v in visits:
            b = bucket(v.get("visited_at"))
            if b:
                b["visits"] += 1
                if not v["is_bot"]:
                    b["humans"] += 1
                    b["unique"].add(visitor_key(v))
            if not v["is_bot"] and isinstance(v.get("visited_at"), datetime):
                local = v["visited_at"] + shift
                hours[local.hour] += 1
                weekdays[local.weekday()] += 1
        for name, docs, field in (("downloads", downloads, "downloaded_at"), ("messages", messages, "created_at"), ("chats", chats, "created_at")):
            for d in docs:
                b = bucket(d.get(field))
                if b:
                    b[name] += 1
        daily = [{"date": k, **{f: (len(val) if f == "unique" else val) for f, val in b.items()}} for k, b in series.items()]

        sessions = Counter(visitor_key(v) for v in humans)
        ip_counter = Counter(v["ip_address"] for v in humans)
        today_key = local_today.isoformat()

        return {
            "days": days,
            "generated_at": iso(datetime.utcnow()),
            "totals": {
                "visits": len(visits),
                "human_visits": len(humans),
                "bot_visits": len(visits) - len(humans),
                "unique_visitors": len(sessions),
                "unique_ips": len(ip_counter),
                "returning_visitors": sum(1 for c in sessions.values() if c > 1),
                "pages_per_visitor": round(len(humans) / len(sessions), 2) if sessions else 0,
                "visits_today": next((d["visits"] for d in daily if d["date"] == today_key), 0),
                "downloads": len(downloads),
                "messages": len(messages),
                "unreplied_messages": unreplied_all,
                "chats": len(chats),
                "avg_chat_ms": round(sum(c.get("duration_ms", 0) for c in chats) / len(chats)) if chats else 0,
                "events": len(events),
                "all_time": totals_all,
            },
            "previous": prev,
            "daily": daily,
            "hours": hours,
            "weekdays": weekdays,
            "breakdowns": {
                "pages": top(Counter(v.get("url") or "/" for v in humans)),
                "referrers": top(Counter(referrer_host(v.get("referrer")) for v in humans)),
                "browsers": top(Counter(v["browser"] for v in humans)),
                "os": top(Counter(v["os"] for v in humans)),
                "devices": top(Counter(v["device"] for v in visits)),
                "languages": top(Counter((v.get("language") or "unknown") for v in humans)),
                "timezones": top(Counter((v.get("timezone") or "unknown") for v in humans)),
                "screens": top(Counter((v.get("screen_resolution") or "unknown") for v in humans)),
                "campaigns": top(Counter(v.get("utm_source") for v in humans if v.get("utm_source"))),
                "top_ips": top(ip_counter),
                "downloads_by_type": top(Counter(d.get("file_type") or "unknown" for d in downloads)),
                "downloads_by_source": top(Counter(d.get("source") or "unknown" for d in downloads)),
                "chat_modes": top(Counter(c.get("mode") or "unknown" for c in chats)),
                "projects_opened": top(Counter(e.get("label") for e in events if e.get("name") == "project_open"), 15),
                "links_clicked": top(Counter(e.get("label") for e in events if e.get("name") == "link_click"), 15),
                "event_names": top(Counter(e.get("name") for e in events)),
            },
            "recent": sorted(
                [{"type": "visit", "at": iso(v["visited_at"]), "text": v.get("url") or "/", "sub": f'{v["browser"]} · {v["os"]} · {v["ip_address"]}'} for v in visits[:15]]
                + [{"type": "message", "at": iso(m.get("created_at")), "text": f'{m.get("name")} <{m.get("email")}>', "sub": (m.get("message") or "")[:120]} for m in messages[:10]]
                + [{"type": "download", "at": iso(d.get("downloaded_at")), "text": d.get("file_type"), "sub": d.get("source") or ""} for d in downloads[:10]]
                + [{"type": "chat", "at": iso(c.get("created_at")), "text": (c.get("question") or "")[:120], "sub": c.get("mode") or ""} for c in chats[:10]]
                + [{"type": "event", "at": iso(e.get("created_at")), "text": f'{e.get("name")}: {e.get("label") or ""}', "sub": e.get("path") or ""} for e in events[:10]],
                key=lambda r: r["at"] or "", reverse=True,
            )[:25],
        }

    return await guarded(run())


# ---------------------------------------------------------------- tables
def device_filter(device: str, bots: str) -> Optional[Callable[[dict], bool]]:
    if device == "all" and bots == "all":
        return None
    def keep(r: dict) -> bool:
        if bots == "human" and r.get("is_bot"):
            return False
        if bots == "bot" and not r.get("is_bot"):
            return False
        return device == "all" or r.get("device", "").lower() == device.lower()
    return keep


Page = Query(1, ge=1, le=100_000)
Size = Query(25, ge=5, le=200)
Days = Query(0, ge=0, le=3650)
Search = Query("", max_length=100)


@router.get("/visitors")
async def visitors(page: int = Page, size: int = Size, q: str = Search, days: int = Days,
                   device: str = Query("all", pattern="^(all|desktop|mobile|tablet|bot)$"),
                   bots: str = Query("all", pattern="^(all|human|bot)$")):
    return await paginate("visitors", build_filter("visitors", q, days), page, size, device_filter(device, bots))


@router.get("/visitors/{record_id}")
async def visitor_detail(record_id: str):
    db = db_or_503()

    async def run():
        doc = await db["visitors"].find_one({"_id": oid(record_id)})
        if not doc:
            raise HTTPException(status_code=404, detail="Record not found")
        v = clean(doc)
        same = {"session_id": doc["session_id"]} if doc.get("session_id") else {"ip_address": {"$regex": "^" + re.escape(v["ip_address"])}}
        journey = [clean(d) async for d in db["visitors"].find(same).sort("visited_at", -1).limit(50)]
        ip_rx = {"$regex": "^" + re.escape(v["ip_address"])}
        related = {
            "downloads": [clean(d) async for d in db["downloads"].find({"ip_address": ip_rx}).sort("downloaded_at", -1).limit(20)],
            "messages": [clean(d) async for d in db["messages"].find({"ip_address": ip_rx}).sort("created_at", -1).limit(20)],
            "chats": [clean(d) async for d in db["chat_logs"].find({"ip_address": ip_rx}).sort("created_at", -1).limit(20)],
            "events": [clean(d) async for d in db["events"].find({"ip_address": ip_rx}).sort("created_at", -1).limit(50)],
        }
        total_from_ip = await db["visitors"].count_documents({"ip_address": ip_rx})
        return {"record": v, "journey": journey, "related": related, "visits_from_ip": total_from_ip}

    return await guarded(run())


@router.get("/messages")
async def messages(page: int = Page, size: int = Size, q: str = Search, days: int = Days,
                   status: str = Query("all", pattern="^(all|new|replied|starred)$")):
    extra = {"new": {"replied": {"$ne": True}}, "replied": {"replied": True}, "starred": {"starred": True}}.get(status)
    return await paginate("messages", build_filter("messages", q, days, extra), page, size)


class MessageUpdate(BaseModel):
    replied: Optional[bool] = None
    starred: Optional[bool] = None
    note: Optional[str] = Field(default=None, max_length=2000)


@router.patch("/messages/{record_id}")
async def update_message(record_id: str, body: MessageUpdate):
    db = db_or_503()
    changes = body.model_dump(exclude_none=True)
    if not changes:
        raise HTTPException(status_code=422, detail="Nothing to change")
    if "replied" in changes:
        changes["replied_at"] = datetime.utcnow() if changes["replied"] else None
    changes["updated_at"] = datetime.utcnow()

    async def run():
        result = await db["messages"].update_one({"_id": oid(record_id)}, {"$set": changes})
        if result.matched_count == 0:
            raise HTTPException(status_code=404, detail="Record not found")
        return clean(await db["messages"].find_one({"_id": oid(record_id)}))

    return await guarded(run())


@router.get("/downloads")
async def downloads(page: int = Page, size: int = Size, q: str = Search, days: int = Days):
    return await paginate("downloads", build_filter("downloads", q, days), page, size)


@router.get("/chats")
async def chats(page: int = Page, size: int = Size, q: str = Search, days: int = Days,
                mode: str = Query("all", pattern="^(all|gemini|offline)$")):
    extra = None if mode == "all" else {"mode": mode}
    return await paginate("chat_logs", build_filter("chat_logs", q, days, extra), page, size)


@router.get("/events")
async def events(page: int = Page, size: int = Size, q: str = Search, days: int = Days,
                 name: str = Query("all", pattern="^[a-z][a-z0-9_]{1,39}$")):
    extra = None if name == "all" else {"name": name}
    return await paginate("events", build_filter("events", q, days, extra), page, size)


@router.delete("/{collection}/{record_id}")
async def delete_record(collection: str, record_id: str):
    """Delete one record (spam message, test visit…). The console asks for confirmation first."""
    if collection not in TABLES:
        raise HTTPException(status_code=404, detail="Unknown table")
    db = db_or_503()

    async def run():
        result = await db[collection].delete_one({"_id": oid(record_id)})
        if result.deleted_count == 0:
            raise HTTPException(status_code=404, detail="Record not found")
        return {"deleted": record_id}

    return await guarded(run())


# ---------------------------------------------------------------- CSV export
EXPORT_COLUMNS = {
    "visitors": ["visited_at", "url", "referrer", "ip_address", "browser", "os", "device", "is_bot", "language", "timezone",
                 "screen_resolution", "viewport", "session_id", "utm_source", "utm_medium", "utm_campaign", "user_agent"],
    "messages": ["created_at", "name", "email", "company", "job", "budget", "resume_url", "message", "replied", "starred", "note", "ip_address"],
    "downloads": ["downloaded_at", "file_type", "source", "ip_address", "browser", "os", "device"],
    "chat_logs": ["created_at", "question", "answer", "mode", "duration_ms", "turns", "ip_address", "browser", "device"],
    "events": ["created_at", "name", "label", "path", "ip_address", "browser", "device"],
}


@router.get("/export/{collection}")
async def export_csv(collection: str, q: str = Search, days: int = Days):
    if collection not in TABLES:
        raise HTTPException(status_code=404, detail="Unknown table")
    db = db_or_503()
    time_field = TABLES[collection][0]
    rows = await guarded(_read(db, collection, build_filter(collection, q, days), time_field))
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=EXPORT_COLUMNS[collection], extrasaction="ignore")
    writer.writeheader()
    for r in rows:
        # A cell starting with = + - @ would run as a formula in Excel: prefix it.
        writer.writerow({k: ("'" + v if isinstance(v, str) and v[:1] in "=+-@" else v) for k, v in r.items()})
    name = f"{collection}-{datetime.utcnow():%Y%m%d-%H%M}.csv"
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv",
                             headers={"Content-Disposition": f'attachment; filename="{name}"'})


async def _read(db, collection, flt, time_field):
    return [clean(d) async for d in db[collection].find(flt).sort(time_field, -1).limit(MAX_EXPORT)]


# ---------------------------------------------------------------- system
@router.get("/system")
async def system(authorization: Optional[str] = Header(default=None)):
    db = get_database()
    info = {
        "server_time": iso(datetime.utcnow()),
        "started_at": iso(STARTED_AT),
        "uptime_seconds": round((datetime.utcnow() - STARTED_AT).total_seconds()),
        "python": platform.python_version(),
        "commit": (os.getenv("RENDER_GIT_COMMIT") or "")[:7] or None,
        "branch": os.getenv("RENDER_GIT_BRANCH"),
        "service": os.getenv("RENDER_SERVICE_NAME"),
        "region": os.getenv("RENDER_REGION") or os.getenv("RENDER_INSTANCE_ID", "")[:12] or None,
        "integrations": {
            "gemini_ai": bool(settings.GEMINI_API_KEY),
            "gemini_model": settings.GEMINI_MODEL,
            "resend_email": bool(settings.RESEND_API_KEY),
            "contact_email_to": settings.CONTACT_EMAIL_TO,
            "sentry": bool(settings.SENTRY_DSN),
            "github_token": bool(settings.GITHUB_TOKEN),
            "redis_configured": bool(settings.REDIS_URL),
        },
        "database": {"connected": False},
        "redis": {"connected": False},
        "session": None,
    }

    if db is not None:
        try:
            t = time.monotonic()
            await asyncio.wait_for(db.command("ping"), timeout=5)
            ping_ms = round((time.monotonic() - t) * 1000)
            collections = {}
            for name, (field, _) in TABLES.items():
                count = await db[name].count_documents({})
                first = await db[name].find_one({}, {field: 1}, sort=[(field, 1)])
                last = await db[name].find_one({}, {field: 1}, sort=[(field, -1)])
                collections[name] = {"count": count, "first": iso((first or {}).get(field)), "last": iso((last or {}).get(field))}
            active = await db[SESSIONS].count_documents({"expires_at": {"$gt": datetime.utcnow()}})
            me = await db[SESSIONS].find_one({"_id": sha256_hex(bearer(authorization))})
            info["database"] = {"connected": True, "ping_ms": ping_ms, "name": settings.MONGODB_DB_NAME, "collections": collections,
                                "active_admin_sessions": active}
            if me:
                info["session"] = {"email": me.get("email"), "created_at": iso(me.get("created_at")), "expires_at": iso(me.get("expires_at"))}
        except Exception as e:
            info["database"] = {"connected": False, "error": e.__class__.__name__}

    redis = get_redis()
    if redis is not None:
        try:
            t = time.monotonic()
            await asyncio.wait_for(redis.ping(), timeout=3)
            info["redis"] = {"connected": True, "ping_ms": round((time.monotonic() - t) * 1000)}
        except Exception as e:
            info["redis"] = {"connected": False, "error": e.__class__.__name__}
    return info
