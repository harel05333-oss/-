"""Workouts from screenshots, with no integration at all.

The coach (or the athlete) sends the bot a screenshot: a TrainingPeaks week,
a Garmin Connect / Strava / Coros activity, its laps table. Claude reads the
image and returns the workouts as structured data; the engine does the rest.

Needs ANTHROPIC_API_KEY (or another Anthropic credential) on the server.
"""
from __future__ import annotations

import base64
import json
from datetime import date, datetime
from pathlib import Path

MODEL = "claude-opus-5-5"

SYSTEM = """You read screenshots of running and training apps for a running coach and return the workouts in them as data.

The screenshots come from TrainingPeaks (calendar week, workout details, Performance Management Chart), Garmin Connect, Strava, Coros, Polar or Suunto, in Hebrew or English, on a phone or a computer.

Rules:
- Return only what is visible. Never guess a number that is not on the screen: use null.
- Times: convert to seconds (1:05:30 -> 3930, 42:10 -> 2530).
- Distances in kilometers. Convert miles (x 1.609) and meters.
- Dates: give YYYY-MM-DD. Screens often show only a weekday or a day and month; resolve them with the reference date and week the user gives you. A week view shows each day's column.
- A laps / splits / intervals table becomes `laps`, one entry per row, in order. Leave `laps` empty when no such table is visible. Do not split a workout into laps yourself.
- Cadence: steps per minute. If the app shows strides per minute (values around 80-95 for running), double it.
- TrainingPeaks shows planned workouts that were not done yet (no completed values, often greyed or outlined): set `planned` true and fill the planned duration / distance.
- TSS, RPE (1-10), and the athlete's comments: copy them when shown. Keep comments in their original language, word for word.
- If the TrainingPeaks Fitness / Fatigue / Form (CTL / ATL / TSB) values are visible, fill `fitness`.
- Use `notes` for anything you were unsure about (a cut-off row, an unreadable number, an unclear date)."""

_NUM = {"type": ["number", "null"]}
_STR = {"type": ["string", "null"]}

SCHEMA = {
    "type": "object",
    "properties": {
        "activities": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "date": {"type": "string", "description": "YYYY-MM-DD"},
                    "start_time": {**_STR, "description": "HH:MM, local, if shown"},
                    "sport": {"type": "string", "enum": ["run", "walk", "bike", "swim", "strength", "other"]},
                    "title": _STR,
                    "planned": {"type": "boolean"},
                    "duration_s": _NUM,
                    "distance_km": _NUM,
                    "avg_hr": _NUM,
                    "elevation_gain_m": _NUM,
                    "tss": _NUM,
                    "rpe": _NUM,
                    "comment": _STR,
                    "laps": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "duration_s": {"type": "number"},
                                "distance_km": _NUM,
                                "avg_hr": _NUM,
                                "cadence_spm": _NUM,
                            },
                            "required": ["duration_s", "distance_km", "avg_hr", "cadence_spm"],
                            "additionalProperties": False,
                        },
                    },
                },
                "required": ["date", "start_time", "sport", "title", "planned", "duration_s", "distance_km",
                             "avg_hr", "elevation_gain_m", "tss", "rpe", "comment", "laps"],
                "additionalProperties": False,
            },
        },
        "fitness": {
            "type": ["object", "null"],
            "properties": {"date": _STR, "ctl": _NUM, "atl": _NUM, "tsb": _NUM},
            "required": ["date", "ctl", "atl", "tsb"],
            "additionalProperties": False,
        },
        "notes": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["activities", "fitness", "notes"],
    "additionalProperties": False,
}

MEDIA_TYPES = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif"}


class ScreenshotError(RuntimeError):
    pass


def read_screenshots(images: list[tuple[bytes, str]], athlete_name: str, week_start: date,
                     today: date | None = None, client=None) -> dict:
    """images: [(bytes, media_type)]. Returns {"activities": [...], "fitness": ..., "notes": [...]}."""
    import anthropic

    client = client or anthropic.Anthropic()
    today = today or date.today()
    content: list[dict] = [
        {"type": "image", "source": {"type": "base64", "media_type": mt, "data": base64.standard_b64encode(b).decode()}}
        for b, mt in images
    ]
    content.append({"type": "text", "text": (
        f"Athlete: {athlete_name}. Today is {today.isoformat()} ({today.strftime('%A')}). "
        f"The athlete's week starts on {week_start.isoformat()} ({week_start.strftime('%A')}); "
        "when a screen shows weekdays without dates, they belong to the most recent such week up to today. "
        "Return every workout you can see."
    )})
    try:
        response = client.beta.messages.create(
            model=MODEL,
            max_tokens=16000,
            system=SYSTEM,
            messages=[{"role": "user", "content": content}],
            output_config={"effort": "high", "format": {"type": "json_schema", "schema": SCHEMA}},
            # if the model declines, the API retries on a fallback model in the same call
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
        )
    except anthropic.RateLimitError as e:
        raise ScreenshotError("יותר מדי בקשות כרגע, נסו שוב בעוד דקה") from e
    except anthropic.APIConnectionError as e:
        raise ScreenshotError("אין חיבור לשירות קריאת התמונות") from e
    except anthropic.APIStatusError as e:
        raise ScreenshotError(f"שגיאה בקריאת התמונה ({e.status_code})") from e
    if response.stop_reason == "refusal":
        raise ScreenshotError("לא הצלחתי לקרוא את התמונה")
    if response.stop_reason == "max_tokens":
        raise ScreenshotError("התמונה ארוכה מדי, שלחו אותה בחלקים")
    text = next((b.text for b in response.content if b.type == "text"), None)
    if not text:
        raise ScreenshotError("לא התקבלה תשובה מקריאת התמונה")
    return json.loads(text)


# ---- turning what was read into the athlete's data ----------------------------------

SPORT = {"run": "run", "walk": "other", "bike": "bike", "swim": "swim", "strength": "strength", "other": "other"}


def _activity(a: dict, n: int) -> dict:
    start = f"{a['date']}T{a['start_time'] or '07:00'}"
    out = {
        "id": f"shot-{a['date']}-{n}",
        "start": start,
        "sport": SPORT[a["sport"]],
        "title": a.get("title") or "",
        "source": "screenshot",
    }
    if a.get("duration_s"):
        out["duration"] = a["duration_s"]
    if a.get("distance_km") is not None:
        out["distance_km"] = a["distance_km"]
    for k in ("avg_hr", "elevation_gain_m", "tss", "rpe"):
        if a.get(k) is not None:
            out[k] = a[k]
    if a.get("comment"):
        out["comment"] = a["comment"]
    laps = [
        {k: v for k, v in (("duration", l["duration_s"]), ("distance_km", l["distance_km"]),
                           ("avg_hr", l["avg_hr"]), ("cadence", l["cadence_spm"])) if v is not None}
        for l in a.get("laps") or [] if l.get("duration_s")
    ]
    if laps:
        out["laps"] = laps
    return out


def _same(a: dict, b: dict) -> bool:
    """The same workout seen twice (e.g. in the week view and again in its laps screen)."""
    if a["start"][:10] != b["start"][:10] or a.get("sport") != b.get("sport"):
        return False
    da, db = a.get("distance_km"), b.get("distance_km")
    if da and db:
        return abs(da - db) / max(da, db) <= 0.05
    ta, tb = a.get("duration"), b.get("duration")
    if isinstance(ta, (int, float)) and isinstance(tb, (int, float)) and ta and tb:
        return abs(ta - tb) / max(ta, tb) <= 0.05
    return False


def _richness(a: dict) -> int:
    return len(a.get("laps", [])) * 10 + len(a)


def merge_into_athlete(data: dict, extracted: dict) -> tuple[list[dict], list[dict]]:
    """Add what was read to the athlete's JSON (in place). Returns (new or improved activities, new planned)."""
    acts = data.setdefault("activities", [])
    planned = data.setdefault("planned", [])
    added, added_plan = [], []
    for i, a in enumerate(extracted.get("activities", [])):
        if a.get("planned"):
            p = {"date": a["date"], "title": a.get("title") or "אימון מתוכנן", "sport": SPORT[a["sport"]]}
            if a.get("distance_km"):
                p["distance_km"] = a["distance_km"]
            if a.get("duration_s"):
                p["duration"] = a["duration_s"]
            if not any(q["date"] == p["date"] and q.get("title") == p["title"] for q in planned):
                planned.append(p)
                added_plan.append(p)
            continue
        new = _activity(a, len(acts) + i)
        old = next((x for x in acts if _same(x, new)), None)
        if old is None:
            acts.append(new)
            added.append(new)
        elif _richness(new) > _richness(old):
            # keep what the old one had that the new screenshot did not show (comment, RPE, TSS)
            merged = {**old, **{k: v for k, v in new.items() if k != "id"}}
            acts[acts.index(old)] = merged
            added.append(merged)
    return added, added_plan


def media_type_for(path: str | Path) -> str:
    return MEDIA_TYPES.get(Path(path).suffix.lower(), "image/jpeg")
