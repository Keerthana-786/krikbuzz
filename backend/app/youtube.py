import logging
import os
import re
import time
import httpx

logger = logging.getLogger("boundaryverse.youtube")

YOUTUBE_ID_RE = re.compile(
    r"(?:youtube\.com/(?:watch\?v=|embed/|shorts/)|youtu\.be/)([A-Za-z0-9_-]{11})|^([A-Za-z0-9_-]{11})$"
)

CATEGORY_QUERIES = {
    "featured": "ICC cricket match highlights",
    "highlights": "cricket highlights official",
    "analysis": "cricket match analysis tactics",
    "batting": "cricket batting tutorial technique",
    "bowling": "cricket bowling tutorial pace spin",
    "news": "cricket news updates ICC",
    "stadium": "cricket stadium atmosphere tournament highlights",
}

OFFICIAL_CHANNELS = [
    {"name": "ICC Official", "url": "https://www.youtube.com/@ICC"},
    {"name": "IPL Official", "url": "https://www.youtube.com/@IPL"},
    {"name": "England & Wales Cricket Board", "url": "https://www.youtube.com/@ECB"},
    {"name": "Cricket Australia", "url": "https://www.youtube.com/@cricketcomau"},
]

_CACHE: dict[str, tuple[float, list[dict]]] = {}
_CACHE_TTL = 600.0


def extract_video_id(raw: str) -> str | None:
    m = YOUTUBE_ID_RE.search((raw or "").strip())
    if not m:
        return None
    return m.group(1) or m.group(2)


def manual_videos() -> list[dict]:
    """Parse manually configured video URLs/IDs from YOUTUBE_VIDEO_URLS (comma-separated)."""
    raw = os.getenv("YOUTUBE_VIDEO_URLS", "").strip()
    if not raw:
        return []
    out = []
    seen = set()
    for idx, entry in enumerate(raw.split(","), 1):
        vid = extract_video_id(entry)
        if not vid or vid in seen:
            continue
        seen.add(vid)
        out.append(
            {
                "id": vid,
                "title": f"Configured Cricket Video #{idx}",
                "channel": "Configured Source",
                "category": "featured",
                "embed_url": f"https://www.youtube-nocookie.com/embed/{vid}?rel=0&modestbranding=1",
                "watch_url": f"https://www.youtube.com/watch?v={vid}",
                "thumbnail": f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg",
            }
        )
    return out


async def fetch_videos(category: str = "featured", max_results: int = 8) -> dict:
    cat = category if category in CATEGORY_QUERIES else "featured"
    key = os.getenv("YOUTUBE_API_KEY", "").strip()
    manual = manual_videos()

    if not key:
        return {
            "configured": bool(manual),
            "mode": "manual" if manual else "unconfigured",
            "category": cat,
            "videos": manual,
            "official_channels": OFFICIAL_CHANNELS,
        }

    now = time.monotonic()
    cache_key = f"{cat}:{max_results}"
    cached = _CACHE.get(cache_key)
    if cached and now - cached[0] < _CACHE_TTL:
        return {
            "configured": True,
            "mode": "api",
            "category": cat,
            "videos": cached[1],
            "official_channels": OFFICIAL_CHANNELS,
        }

    params = {
        "part": "snippet",
        "type": "video",
        "videoEmbeddable": "true",
        "safeSearch": "strict",
        "maxResults": max(1, min(max_results, 12)),
        "q": CATEGORY_QUERIES[cat],
        "key": key,
    }
    try:
        async with httpx.AsyncClient(timeout=10) as c:
            r = await c.get("https://www.googleapis.com/youtube/v3/search", params=params)
            r.raise_for_status()
            items = r.json().get("items", [])
    except (httpx.HTTPError, ValueError) as exc:
        logger.warning("YouTube Data API error (%s)", type(exc).__name__)
        return {
            "configured": True,
            "mode": "manual_fallback" if manual else "error",
            "category": cat,
            "videos": manual,
            "official_channels": OFFICIAL_CHANNELS,
            "error": "YouTube Data API request failed; showing fallback if configured.",
        }

    videos = []
    for item in items:
        vid = item.get("id", {}).get("videoId")
        snip = item.get("snippet", {})
        if not vid:
            continue
        videos.append(
            {
                "id": vid,
                "title": snip.get("title", "Cricket Video"),
                "channel": snip.get("channelTitle", "YouTube"),
                "category": cat,
                "published_at": snip.get("publishedAt"),
                "embed_url": f"https://www.youtube-nocookie.com/embed/{vid}?rel=0&modestbranding=1",
                "watch_url": f"https://www.youtube.com/watch?v={vid}",
                "thumbnail": snip.get("thumbnails", {}).get("high", {}).get("url")
                or f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg",
            }
        )

    _CACHE[cache_key] = (now, videos)
    return {
        "configured": True,
        "mode": "api",
        "category": cat,
        "videos": videos,
        "official_channels": OFFICIAL_CHANNELS,
    }
