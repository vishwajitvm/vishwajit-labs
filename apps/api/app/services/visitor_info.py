"""Small, dependency-free helpers that turn raw request data into readable facts for the admin console."""
import re
from typing import Optional
from urllib.parse import urlparse

_BOT = re.compile(
    r"bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|headless|lighthouse|pingdom|uptime|"
    r"monitor|curl|wget|python-requests|httpx|axios|go-http-client|node-fetch|vercel-screenshot",
    re.I,
)


def client_ip(forwarded: Optional[str], fallback: Optional[str]) -> str:
    """The visitor's own address: the first entry of X-Forwarded-For (later ones are proxies)."""
    return (forwarded or fallback or "unknown").split(",")[0].strip() or "unknown"


def parse_user_agent(ua: Optional[str]) -> dict:
    ua = ua or ""
    is_bot = bool(_BOT.search(ua)) or ua in ("", "unknown")

    if re.search(r"Edg(e|A|iOS)?/", ua):
        browser = "Edge"
    elif re.search(r"OPR/|Opera", ua):
        browser = "Opera"
    elif "SamsungBrowser" in ua:
        browser = "Samsung Internet"
    elif re.search(r"Firefox/|FxiOS/", ua):
        browser = "Firefox"
    elif re.search(r"Chrome/|CriOS/", ua):
        browser = "Chrome"
    elif "Safari/" in ua and "Version/" in ua:
        browser = "Safari"
    elif is_bot:
        browser = "Bot / script"
    else:
        browser = "Other"

    if re.search(r"iPhone|iPad|iPod", ua):
        os_name = "iOS"
    elif "Android" in ua:
        os_name = "Android"
    elif "Windows" in ua:
        os_name = "Windows"
    elif re.search(r"Mac OS X|Macintosh", ua):
        os_name = "macOS"
    elif "CrOS" in ua:
        os_name = "ChromeOS"
    elif "Linux" in ua:
        os_name = "Linux"
    else:
        os_name = "Other"

    if is_bot:
        device = "Bot"
    elif re.search(r"iPad|Tablet", ua) or ("Android" in ua and "Mobile" not in ua):
        device = "Tablet"
    elif re.search(r"Mobi|iPhone|iPod|Android", ua):
        device = "Mobile"
    else:
        device = "Desktop"

    return {"browser": browser, "os": os_name, "device": device, "is_bot": is_bot}


def referrer_host(referrer: Optional[str]) -> str:
    if not referrer or referrer == "direct":
        return "direct"
    try:
        host = urlparse(referrer).hostname or referrer
    except ValueError:
        return referrer[:80]
    return host[4:] if host.startswith("www.") else host
