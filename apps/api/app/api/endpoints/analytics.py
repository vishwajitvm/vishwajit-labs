from fastapi import APIRouter, Depends, Request, HTTPException
from pydantic import BaseModel, Field
from datetime import datetime, timedelta
from typing import Optional
from app.core.db import get_database, safe_insert
from app.core.security import require_admin
from app.services.visitor_info import client_ip as first_ip

router = APIRouter()

class VisitorLog(BaseModel):
    url: str = Field(max_length=500)
    referrer: Optional[str] = Field(default=None, max_length=1000)
    screen_resolution: Optional[str] = Field(default=None, max_length=30)
    language: Optional[str] = Field(default=None, max_length=40)
    # Added for the admin console; older clients simply leave them out.
    session_id: Optional[str] = Field(default=None, max_length=64)
    timezone: Optional[str] = Field(default=None, max_length=64)
    viewport: Optional[str] = Field(default=None, max_length=30)
    title: Optional[str] = Field(default=None, max_length=200)
    utm_source: Optional[str] = Field(default=None, max_length=100)
    utm_medium: Optional[str] = Field(default=None, max_length=100)
    utm_campaign: Optional[str] = Field(default=None, max_length=100)
    returning: Optional[bool] = None


class DownloadLog(BaseModel):
    file_type: str = Field(max_length=60)  # e.g., "resume_pdf", "resume_html"
    source: Optional[str] = Field(default=None, max_length=60)  # e.g., "hero_button", "terminal"
    session_id: Optional[str] = Field(default=None, max_length=64)


class EventLog(BaseModel):
    """A click worth knowing about: a project opened, a link followed, the chat opened."""
    name: str = Field(pattern=r"^[a-z][a-z0-9_]{1,39}$")
    label: Optional[str] = Field(default=None, max_length=200)
    path: Optional[str] = Field(default=None, max_length=300)
    session_id: Optional[str] = Field(default=None, max_length=64)


@router.post("/log-visit")
async def log_visit(log: VisitorLog, request: Request):
    # Best effort: analytics must never error for a visitor.
    forwarded = request.headers.get("x-forwarded-for")
    fallback = request.client.host if request.client else None
    visit_entry = {
        **log.model_dump(exclude_none=True),
        "ip_address": first_ip(forwarded, fallback),
        "ip_chain": forwarded or fallback,
        "user_agent": (request.headers.get("user-agent") or "unknown")[:500],
        "visited_at": datetime.utcnow(),
    }
    stored = await safe_insert("visitors", visit_entry)
    return {"status": "success", "stored": bool(stored)}


@router.post("/log-download")
async def log_download(log: DownloadLog, request: Request):
    forwarded = request.headers.get("x-forwarded-for")
    download_entry = {
        **log.model_dump(exclude_none=True),
        "ip_address": first_ip(forwarded, request.client.host if request.client else None),
        "user_agent": (request.headers.get("user-agent") or "unknown")[:500],
        "downloaded_at": datetime.utcnow(),
    }
    stored = await safe_insert("downloads", download_entry)
    return {"status": "success", "stored": bool(stored)}


@router.post("/log-event")
async def log_event(log: EventLog, request: Request):
    forwarded = request.headers.get("x-forwarded-for")
    event = {
        **log.model_dump(exclude_none=True),
        "ip_address": first_ip(forwarded, request.client.host if request.client else None),
        "user_agent": (request.headers.get("user-agent") or "unknown")[:500],
        "created_at": datetime.utcnow(),
    }
    stored = await safe_insert("events", event)
    return {"status": "success", "stored": bool(stored)}


@router.get("/dashboard-stats", dependencies=[Depends(require_admin)])
async def get_dashboard_stats(db = Depends(get_database)):
    if db is None:
        return {"database": False, "visitors_count": 0, "downloads_count": 0, "messages_count": 0,
                "chat_logs_count": 0, "recent_messages": [], "recent_visits": []}

    try:
        # Real MongoDB aggregates
        visitors_count = await db["visitors"].count_documents({})
        downloads_count = await db["downloads"].count_documents({})
        messages_count = await db["messages"].count_documents({})
        chat_logs_count = await db["chat_logs"].count_documents({})
        
        # Recent contact messages
        recent_messages_cursor = db["messages"].find().sort("created_at", -1).limit(5)
        recent_messages = []
        async for msg in recent_messages_cursor:
            msg["_id"] = str(msg["_id"])
            recent_messages.append(msg)
            
        # Recent visitor log hits
        recent_visits_cursor = db["visitors"].find().sort("visited_at", -1).limit(10)
        recent_visits = []
        async for visit in recent_visits_cursor:
            visit["_id"] = str(visit["_id"])
            recent_visits.append(visit)
            
        return {
            "database": True,
            "visitors_count": visitors_count,
            "downloads_count": downloads_count,
            "messages_count": messages_count,
            "chat_logs_count": chat_logs_count,
            "recent_messages": recent_messages,
            "recent_visits": recent_visits
        }
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Database unavailable: {e.__class__.__name__}")
