"""Cricket Cinema feed.

Uses only documented Google interfaces: the YouTube Data API v3 (when YOUTUBE_API_KEY is set) and
the public oEmbed endpoint (to title manually configured links). Pages are never scraped and no
video id is ever invented: with nothing configured the feed is empty and says so.
"""
import asyncio
import logging
import os
import re
import time

import httpx

logger = logging.getLogger("boundaryverse.youtube")

API = "https://www.googleapis.com/youtube/v3"
YOUTUBE_ID_RE = re.compile(
    r"(?:youtube(?:-nocookie)?\.com/(?:watch\?(?:[^#\s]*&)?v=|embed/|shorts/|live/)|youtu\.be/)([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])"
    r"|^([A-Za-z0-9_-]{11})$"
)

CATEGORIES = ("featured", "highlights", "analysis", "batting", "bowling", "tutorials", "news", "stadium")

# Categories served straight from official channel uploads (about 3 quota units per channel).
OFFICIAL_KEYWORDS = {
    "featured": None,
    "highlights": re.compile(r"highlight|wicket|sixes|\bv(?:s)?\b", re.I),
    "news": re.compile(r"news|press|interview|squad|announce|preview|update|reaction", re.I),
    "stadium": re.compile(r"stadium|ground|venue|trophy|tour|final|world cup|fans?\b|crowd", re.I),
}
# Teaching content is mostly made by independent coaches, so these use search (100 units each).
SEARCH_QUERIES = {
    "analysis": "cricket match tactical analysis",
    "batting": "cricket batting coaching technique",
    "bowling": "cricket bowling coaching technique",
    "tutorials": "cricket coaching drills for beginners",
}

# Each handle was opened and confirmed to describe itself as the official channel (Dec 2026).
# Check before adding more: plausible handles such as @BCCI belong to unrelated people.
OFFICIAL_CHANNELS = [
    {"name": name, "handle": f"@{handle}", "url": f"https://www.youtube.com/@{handle}"}
    for name, handle in (
        ("ICC", "ICC"),
        ("Indian Premier League", "IPL"),
        ("cricket.com.au", "cricketcomau"),
        ("Windies Cricket", "windiescricket"),
        ("Sri Lanka Cricket", "SriLankaCricket"),
        ("Lord's Cricket Ground", "lordscricketground"),
        ("Mumbai Indians", "mumbaiindians"),
    )
]

# The default daily quota is 10,000 units. Long caching keeps a full day well under that.
_TTL_OK = 6 * 3600.0
_TTL_ERROR = 300.0
_CACHE: dict[str, tuple[float, object]] = {}
_locks: dict[str, asyncio.Lock] = {}


def extract_video_id(raw: str) -> str | None:
    m = YOUTUBE_ID_RE.search((raw or "").strip())
    return (m.group(1) or m.group(2)) if m else None


def _video(vid: str, title: str, channel: str, category: str, *, published=None, official=False) -> dict:
    return {
        "id": vid,
        "title": title,
        "channel": channel,
        "category": category,
        "published_at": published,
        "official": official,
        "embed_url": f"https://www.youtube-nocookie.com/embed/{vid}?rel=0",
        "watch_url": f"https://www.youtube.com/watch?v={vid}",
        "thumbnail": f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg",
    }


async def _cached(key: str, load):
    """Memoise `load()`, collapsing concurrent misses into one upstream call."""
    async with _locks.setdefault(key, asyncio.Lock()):
        hit = _CACHE.get(key)
        if hit and hit[0] > time.monotonic():
            if isinstance(hit[1], Exception):
                raise hit[1]
            return hit[1]
        try:
            value, ttl = await load(), _TTL_OK
        except (httpx.HTTPError, ValueError, KeyError) as exc:
            _CACHE[key] = (time.monotonic() + _TTL_ERROR, exc)
            raise
        _CACHE[key] = (time.monotonic() + ttl, value)
        return value


def _parse_manual() -> list[tuple[str, str]]:
    """YOUTUBE_VIDEO_URLS: comma-separated links, each optionally prefixed `category|`."""
    out, seen = [], set()
    for entry in os.getenv("YOUTUBE_VIDEO_URLS", "").split(","):
        cat, _, link = entry.strip().rpartition("|")
        vid = extract_video_id(link)
        if vid and vid not in seen:
            seen.add(vid)
            out.append((cat.strip().lower() if cat.strip().lower() in CATEGORIES else "featured", vid))
    return out


async def manual_videos() -> list[dict]:
    entries = _parse_manual()
    if not entries:
        return []

    async with httpx.AsyncClient(timeout=6) as c:

        async def describe(cat: str, vid: str) -> dict:
            async def load():
                r = await c.get(
                    "https://www.youtube.com/oembed",
                    params={"url": f"https://www.youtube.com/watch?v={vid}", "format": "json"},
                )
                r.raise_for_status()
                return r.json()

            try:
                meta = await _cached(f"oembed:{vid}", load)
                return _video(vid, meta["title"], meta["author_name"], cat)
            except (httpx.HTTPError, ValueError, KeyError):
                # Private, removed or offline: keep the link, the player shows why it will not play.
                return _video(vid, "Cricket video", "YouTube", cat)

        return list(await asyncio.gather(*(describe(cat, vid) for cat, vid in entries)))


async def _get(c: httpx.AsyncClient, path: str, **params) -> list[dict]:
    r = await c.get(f"{API}/{path}", params=params, headers={"x-goog-api-key": os.environ["YOUTUBE_API_KEY"].strip()})
    r.raise_for_status()
    return r.json().get("items", [])


async def _playable(c, ids: list[str]) -> list[dict]:
    """Details for public, embeddable videos only."""
    items = await _get(c, "videos", part="snippet,status", id=",".join(ids[:50])) if ids else []
    return [
        i for i in items
        if i.get("status", {}).get("embeddable") and i["status"].get("privacyStatus") == "public"
    ]


async def _official_uploads() -> list[dict]:
    async with httpx.AsyncClient(timeout=10) as c:

        async def one(ch):
            found = await _get(c, "channels", part="contentDetails", forHandle=ch["handle"])
            if not found:
                return []
            uploads = found[0]["contentDetails"]["relatedPlaylists"]["uploads"]
            items = await _get(c, "playlistItems", part="contentDetails", playlistId=uploads, maxResults=50)
            return await _playable(c, [i["contentDetails"]["videoId"] for i in items])

        results = await asyncio.gather(*(one(ch) for ch in OFFICIAL_CHANNELS), return_exceptions=True)
    ok = [r for r in results if not isinstance(r, BaseException)]
    if not ok:
        raise next(r for r in results if isinstance(r, BaseException))
    return sorted((v for r in ok for v in r), key=lambda v: v["snippet"].get("publishedAt", ""), reverse=True)


async def _search(category: str) -> list[dict]:
    async with httpx.AsyncClient(timeout=10) as c:
        items = await _get(
            c, "search", part="snippet", type="video", videoEmbeddable="true",
            safeSearch="strict", maxResults=24, q=SEARCH_QUERIES[category],
        )
        return await _playable(c, [i["id"]["videoId"] for i in items if i.get("id", {}).get("videoId")])


async def _api_videos(category: str) -> list[dict]:
    if category in SEARCH_QUERIES:
        items, official = await _cached(f"search:{category}", lambda: _search(category)), False
    else:
        items, official = await _cached("official", _official_uploads), True
        pattern = OFFICIAL_KEYWORDS[category]
        if pattern:
            items = [i for i in items if pattern.search(i["snippet"].get("title", ""))]
    return [
        _video(
            i["id"], i["snippet"].get("title", "Cricket video"), i["snippet"].get("channelTitle", "YouTube"),
            category, published=i["snippet"].get("publishedAt"), official=official,
        )
        for i in items
    ]


async def fetch_videos(category: str = "featured", max_results: int = 12) -> dict:
    cat = category if category in CATEGORIES else "featured"
    has_key = bool(os.getenv("YOUTUBE_API_KEY", "").strip())
    manual = await manual_videos()
    # Curated links come first; "featured" shows every curated link.
    chosen = [v for v in manual if cat == "featured" or v["category"] == cat]
    out = {
        "configured": has_key or bool(manual),
        "mode": "manual" if manual else "unconfigured",
        "category": cat,
        "videos": chosen[:max_results],
        "official_channels": OFFICIAL_CHANNELS,
    }
    if not has_key:
        return out
    try:
        found = await _api_videos(cat)
    except (httpx.HTTPError, ValueError, KeyError) as exc:
        status = exc.response.status_code if isinstance(exc, httpx.HTTPStatusError) else type(exc).__name__
        logger.warning("YouTube Data API unavailable (%s)", status)  # never log the request itself
        out["mode"] = "manual_fallback" if chosen else "error"
        out["error"] = "YouTube is not responding right now. Curated videos and channel links still work."
        return out
    ids = {v["id"] for v in chosen}
    out["mode"] = "api"
    out["videos"] = (chosen + [v for v in found if v["id"] not in ids])[:max_results]
    return out
