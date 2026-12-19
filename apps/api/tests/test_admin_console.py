"""The admin console API against a real MongoDB.

Data goes in through the public endpoints (visits, downloads, events, contact, chat) and is read back
through /api/admin/*. Needs a MongoDB server; skipped unless TEST_MONGODB_URI is set:

    docker run -d -p 127.0.0.1:27099:27017 mongo:7
    TEST_MONGODB_URI=mongodb://127.0.0.1:27099 python -m pytest tests -q
"""
import csv
import io
import os
import uuid

import pytest
from fastapi.testclient import TestClient

URI = os.getenv("TEST_MONGODB_URI")
pytestmark = pytest.mark.skipif(not URI, reason="TEST_MONGODB_URI is not set")

EMAIL = "admin@example.com"
PASSWORD = "test-password-for-ci-only"
CHROME_WIN = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
BOT = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"


@pytest.fixture()
def client(monkeypatch):
    import main
    from app.core import security
    from app.core.config import settings

    db_name = f"vlabs_test_{uuid.uuid4().hex[:8]}"
    monkeypatch.setattr(settings, "MONGODB_URI", URI)
    monkeypatch.setattr(settings, "MONGODB_DB_NAME", db_name)
    monkeypatch.setattr(settings, "REDIS_URL", None)
    monkeypatch.setattr(settings, "GEMINI_API_KEY", None)
    monkeypatch.setattr(settings, "RESEND_API_KEY", None)
    monkeypatch.setattr(settings, "ADMIN_EMAIL", EMAIL)
    monkeypatch.setattr(settings, "ADMIN_PASSWORD", PASSWORD)
    monkeypatch.setattr(settings, "ADMIN_TOKEN", None)
    monkeypatch.setattr(security, "PBKDF2_ITER", 1000)
    security._cache.update(until=0.0, hash=None)
    security._users_cache.update(until=0.0, any=False)
    security._attempts.clear()

    with TestClient(main.app) as c:  # runs startup: connects to the test database and seeds the admin
        token = c.post("/api/auth/login", json={"email": EMAIL, "password": PASSWORD}).json()["token"]
        c.headers["Authorization"] = f"Bearer {token}"
        yield c
        from app.core.db import db_connection
        c.portal.call(db_connection.client.drop_database, db_name)


def seed(c: TestClient):
    def visit(url, ua, ip, session, **extra):
        r = c.post("/api/analytics/log-visit",
                   json={"url": url, "referrer": "https://www.linkedin.com/feed/", "screen_resolution": "1920x1080",
                         "language": "en-IN", "session_id": session, "timezone": "Asia/Kolkata", **extra},
                   headers={"user-agent": ua, "x-forwarded-for": f"{ip}, 10.0.0.1"})
        assert r.json()["stored"] is True

    visit("/", CHROME_WIN, "1.2.3.4", "s-desktop", utm_source="newsletter")
    visit("/projects/strutvane", CHROME_WIN, "1.2.3.4", "s-desktop")
    visit("/", IPHONE, "5.6.7.8", "s-phone")
    visit("/", BOT, "66.249.66.1", None)
    c.post("/api/analytics/log-download", json={"file_type": "resume_pdf", "source": "hero_button"},
           headers={"user-agent": CHROME_WIN, "x-forwarded-for": "1.2.3.4"})
    c.post("/api/analytics/log-event", json={"name": "project_open", "label": "strutvane", "path": "/"},
           headers={"x-forwarded-for": "1.2.3.4"})
    c.post("/api/analytics/log-event", json={"name": "link_click", "label": "strutvane:docs"},
           headers={"x-forwarded-for": "5.6.7.8"})
    for i in range(3):
        r = c.post("/api/contact", json={"name": f"Person {i}", "email": f"p{i}@example.com", "message": f"Hello number {i}",
                                         "company": "Acme" if i == 0 else None},
                   headers={"x-forwarded-for": "1.2.3.4", "user-agent": CHROME_WIN})
        assert r.json()["stored"] is True
    with c.stream("POST", "/api/chat/stream", json={"message": "What does Vishwajit build?", "session_id": "s-desktop"},
                  headers={"x-forwarded-for": "1.2.3.4"}) as r:
        body = "".join(r.iter_text())
    assert "[DONE]" in body


def test_admin_routes_need_sign_in(client):
    for path in ("/api/admin/overview", "/api/admin/visitors", "/api/admin/messages", "/api/admin/system", "/api/admin/export/visitors"):
        assert client.get(path, headers={"Authorization": ""}).status_code == 401, path
        assert client.get(path, headers={"Authorization": "Bearer wrong-token"}).status_code == 401, path
    assert client.delete("/api/admin/messages/0123456789abcdef01234567", headers={"Authorization": ""}).status_code == 401


def test_overview(client):
    seed(client)
    o = client.get("/api/admin/overview?days=30&tz_offset=330").json()
    t = o["totals"]
    assert t["visits"] == 4 and t["human_visits"] == 3 and t["bot_visits"] == 1
    assert t["unique_visitors"] == 2 and t["returning_visitors"] == 1
    assert t["downloads"] == 1 and t["messages"] == 3 and t["unreplied_messages"] == 3 and t["chats"] == 1
    assert len(o["daily"]) == 30 and o["daily"][-1]["visits"] == 4 and o["daily"][-1]["unique"] == 2
    assert sum(o["hours"]) == 3
    b = o["breakdowns"]
    assert {"label": "linkedin.com", "count": 3} in b["referrers"]
    assert {r["label"] for r in b["devices"]} == {"Desktop", "Mobile", "Bot"}
    assert b["browsers"][0] == {"label": "Chrome", "count": 2}
    assert b["projects_opened"] == [{"label": "strutvane", "count": 1}]
    assert b["campaigns"] == [{"label": "newsletter", "count": 1}]
    assert b["top_ips"][0] == {"label": "1.2.3.4", "count": 2}
    assert o["recent"] and o["previous"]["visits"] == 0


def test_visitor_table_filters_pages_and_detail(client):
    seed(client)
    page = client.get("/api/admin/visitors?size=5").json()
    assert page["total"] == 4 and page["pages"] == 1
    first = page["items"][0]
    assert first["ip_address"] == "66.249.66.1" and first["is_bot"] is True and first["device"] == "Bot"
    assert client.get("/api/admin/visitors?bots=human").json()["total"] == 3
    assert client.get("/api/admin/visitors?device=mobile").json()["total"] == 1
    assert client.get("/api/admin/visitors?q=strutvane").json()["total"] == 1
    p1 = client.get("/api/admin/visitors?size=5&page=1&bots=human").json()
    assert len(p1["items"]) == 3

    desktop = next(i for i in client.get("/api/admin/visitors").json()["items"] if i["url"] == "/projects/strutvane")
    d = client.get(f"/api/admin/visitors/{desktop['id']}").json()
    assert d["record"]["browser"] == "Chrome" and d["record"]["os"] == "Windows"
    assert len(d["journey"]) == 2 and d["visits_from_ip"] == 2
    assert len(d["related"]["messages"]) == 3 and len(d["related"]["downloads"]) == 1 and len(d["related"]["chats"]) == 1
    assert client.get("/api/admin/visitors/not-an-id").status_code == 404


def test_messages_actions(client):
    seed(client)
    msgs = client.get("/api/admin/messages?size=5").json()
    assert msgs["total"] == 3 and msgs["items"][0]["name"] == "Person 2"
    mid = msgs["items"][0]["id"]

    r = client.patch(f"/api/admin/messages/{mid}", json={"replied": True, "starred": True, "note": "Called back"})
    assert r.status_code == 200 and r.json()["replied"] is True and r.json()["replied_at"]
    assert client.get("/api/admin/messages?status=new").json()["total"] == 2
    assert client.get("/api/admin/messages?status=replied").json()["total"] == 1
    assert client.get("/api/admin/messages?status=starred").json()["total"] == 1
    assert client.get("/api/admin/messages?q=acme").json()["total"] == 1

    assert client.delete(f"/api/admin/messages/{mid}").status_code == 200
    assert client.get("/api/admin/messages").json()["total"] == 2
    assert client.delete(f"/api/admin/messages/{mid}").status_code == 404
    assert client.delete(f"/api/admin/admin_users/{mid}").status_code == 404  # only the console's own tables


def test_pagination(client):
    for i in range(12):
        client.post("/api/analytics/log-event", json={"name": "link_click", "label": f"link-{i}"})
    p1 = client.get("/api/admin/events?size=5&page=1").json()
    p3 = client.get("/api/admin/events?size=5&page=3").json()
    assert p1["total"] == 12 and p1["pages"] == 3 and len(p1["items"]) == 5 and len(p3["items"]) == 2
    assert p1["items"][0]["label"] == "link-11"
    assert client.get("/api/admin/events?name=project_open").json()["total"] == 0


def test_chats_downloads_export_and_system(client):
    seed(client)
    chats = client.get("/api/admin/chats").json()
    assert chats["total"] == 1
    chat = chats["items"][0]
    assert chat["question"] == "What does Vishwajit build?" and chat["mode"] == "offline" and len(chat["answer"]) > 20
    assert client.get("/api/admin/downloads").json()["items"][0]["file_type"] == "resume_pdf"

    r = client.get("/api/admin/export/messages")
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/csv")
    rows = list(csv.DictReader(io.StringIO(r.text)))
    assert len(rows) == 3 and rows[0]["email"] == "p2@example.com"
    assert client.get("/api/admin/export/admin_users").status_code == 404

    s = client.get("/api/admin/system").json()
    assert s["database"]["connected"] is True and s["database"]["collections"]["visitors"]["count"] == 4
    assert s["database"]["active_admin_sessions"] == 1 and s["session"]["email"] == EMAIL
    assert s["integrations"]["gemini_ai"] is False


def test_csv_formula_cells_are_neutralised(client):
    client.post("/api/contact", json={"name": "=HYPERLINK(\"x\")", "email": "evil@example.com", "message": "+1"})
    rows = list(csv.DictReader(io.StringIO(client.get("/api/admin/export/messages").text)))
    assert rows[0]["name"].startswith("'=") and rows[0]["message"] == "'+1"
