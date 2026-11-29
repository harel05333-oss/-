"""What to send to each coach, and when.

Run `dispatch()` every hour (the server does this by itself). For every athlete it:
  * checks each new workout and, if it stands out, sends the coach an alert;
  * when the athlete's own week has ended (each athlete can start the week on a
    different day), sends the weekly summary the next morning.

Config (coaches.json):
  {"coaches": [{"id": "harel", "name": "הראל", "whatsapp": "972501234567",
                "send_hour": 8,
                "athletes": [{"file": "athletes/dani.json", "fit_dir": "fits/dani"}]}]}

State (state.json) remembers what was already sent, so nothing is sent twice.
"""
from __future__ import annotations

import json
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from .alerts import check_workout, planned_for, render_alert
from .io_json import load_athlete_file
from .questionnaire import render_questionnaire
from .report import render_athlete, render_overview
from .week import analyze_week, last_complete_week
from .whatsapp import WhatsAppClient

TZ = ZoneInfo("Asia/Jerusalem")
WINDOW = timedelta(hours=23, minutes=30)  # WhatsApp allows free text 24h after the coach's last message
ALERT_MAX_AGE = timedelta(days=3)  # do not alert on old workouts that arrive late
TEMPLATE_WEEKLY = "coach_weekly_summary"  # "הסיכום השבועי מוכן: {{1}}. השב/י כדי לקבל אותו."
TEMPLATE_ALERT = "coach_workout_alert"  # "אימון חריג: {{1}}. השב/י כאן לפירוט."


class Store:
    def __init__(self, path: str | Path):
        self.path = Path(path)
        self.data = json.loads(self.path.read_text(encoding="utf-8")) if self.path.exists() else {}
        self.data.setdefault("coaches", {})
        self.data.setdefault("checked", {})
        self.data.setdefault("sent_weeks", {})

    def coach(self, coach_id: str) -> dict:
        return self.data["coaches"].setdefault(coach_id, {"last_inbound": None, "pending": []})

    def save(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.path.write_text(json.dumps(self.data, ensure_ascii=False, indent=1), encoding="utf-8")


def load_config(path: str | Path) -> dict:
    path = Path(path)
    cfg = json.loads(path.read_text(encoding="utf-8"))
    for c in cfg["coaches"]:
        for a in c["athletes"]:
            a["file"] = str((path.parent / a["file"]).resolve())
            if a.get("fit_dir"):
                a["fit_dir"] = str((path.parent / a["fit_dir"]).resolve())
    return cfg


def _load(entry: dict):
    athlete, acts, planned = load_athlete_file(entry["file"])
    if entry.get("fit_dir") and Path(entry["fit_dir"]).is_dir():
        from .io_fit import read_fit_folder

        known = {a.id for a in acts}
        acts += [a for a in read_fit_folder(entry["fit_dir"], athlete.timezone) if a.id not in known]
    return athlete, acts, planned


def _in_window(coach_state: dict, now: datetime) -> bool:
    last = coach_state.get("last_inbound")
    return bool(last) and now - datetime.fromisoformat(last) < WINDOW


def deliver(client: WhatsAppClient, coach: dict, cstate: dict, messages: list[str], template: tuple[str, list[str]], now):
    """Send now if the 24h window is open, otherwise send the template and keep the texts for the reply."""
    if not messages:
        return
    if _in_window(cstate, now):
        for m in messages:
            client.send_text(coach["whatsapp"], m)
    else:
        cstate["pending"].extend(messages)
        try:
            client.send_template(coach["whatsapp"], *template)
        except Exception as e:
            # e.g. the template is not approved yet: the texts wait until the coach writes
            print(f"template not sent, {len(messages)} messages wait for the coach: {e}")


def dispatch(config: dict, store: Store, client: WhatsAppClient, now: datetime | None = None) -> None:
    now = now or datetime.now(TZ).replace(tzinfo=None)
    for coach in config["coaches"]:
        cstate = store.coach(coach["id"])
        alerts, summaries = [], []
        for entry in coach["athletes"]:
            athlete, acts, planned = _load(entry)

            # ---- alerts on new workouts ----------------------------------
            checked = store.data["checked"].get(athlete.id)
            if checked is None:  # first time we see this athlete: no alerts on the past
                store.data["checked"][athlete.id] = [a.id for a in acts]
            else:
                seen = set(checked)
                for a in sorted(acts, key=lambda a: a.start):
                    if a.id in seen:
                        continue
                    checked.append(a.id)
                    if now - a.start > ALERT_MAX_AGE:
                        continue
                    p = planned_for(a, planned)
                    found = check_workout(athlete, a, p, acts)
                    if found:
                        alerts.append((athlete, render_alert(athlete, a, found, p), found[0]["text"]))

            # ---- weekly summary ---------------------------------------------
            week_start, _ = last_complete_week(now.date(), athlete.profile.week_start)
            sent = store.data["sent_weeks"].setdefault(athlete.id, [])
            if week_start.isoformat() not in sent and now.hour >= coach.get("send_hour", 8):
                sent.append(week_start.isoformat())
                summaries.append(analyze_week(athlete, acts, week_start, planned))

        if alerts:
            first = alerts[0]
            more = f" (+{len(alerts) - 1} נוספות)" if len(alerts) > 1 else ""
            deliver(client, coach, cstate, [a[1] for a in alerts],
                    (TEMPLATE_ALERT, [f"{first[0].name}: {first[2]}{more}"]), now)
        if summaries:
            texts = ([render_overview(summaries)] if len(summaries) > 1 else []) + [render_athlete(s) for s in summaries]
            attention = sum(1 for s in summaries if any(f["level"] in ("alert", "warn") for f in s["flags"]))
            names = ", ".join(s["athlete"]["name"] for s in summaries)
            deliver(client, coach, cstate, texts,
                    (TEMPLATE_WEEKLY, [f"{names} ({attention} מתוך {len(summaries)} דורשים תשומת לב)"]), now)
    store.save()


HELP = (
    "אני הסוכן של המתאמנים שלך.\n"
    "- *סיכום*: הסיכום של השבוע האחרון לכל המתאמנים\n"
    "- *סיכום* ושם: רק למתאמן אחד, למשל: סיכום דני\n"
    "- *סיכום* ותאריך: שבוע אחר, למשל: סיכום דני 15.11\n"
    "- *שאלון*: השאלון למתאמן חדש\n"
    "- צילום מסך של שבוע או אימון (TrainingPeaks, גארמין, סטרבה...) עם שם המתאמן בכיתוב\n"
    "- קובץ אקסל של תכנון עונתי, עם שם המתאמן ותאריך תחילת העונה בכיתוב, למשל: תכנון דני 26.7.2026\n"
    "התראות על אימונים חריגים ישלחו אליך אוטומטית, והסיכום השבועי בסוף כל שבוע של מתאמן."
)


def _match_athletes(coach: dict, caption: str) -> list:
    out = []
    for entry in coach["athletes"]:
        athlete, _, _ = load_athlete_file(entry["file"])
        if athlete.name in caption or athlete.name.split()[0] in caption.split():
            out.append((entry, athlete))
    return out


SCREENSHOT_SESSION = timedelta(minutes=15)  # more screenshots without a caption go to the same athlete


def _screenshot_upload(coach: dict, cstate: dict, client: WhatsAppClient, sender: str, caption: str,
                       media: dict, now: datetime, reader=None, checked: dict | None = None) -> None:
    """A screenshot of an athlete's week or workout. Caption: the athlete's name."""
    from .alerts import check_workout, planned_for, render_alert
    from .screenshots import ScreenshotError, merge_into_athlete, read_screenshots
    from .week import _day_he, week_bounds

    matches = _match_athletes(coach, caption)
    if not matches and len(coach["athletes"]) == 1:
        matches = _match_athletes(coach, load_athlete_file(coach["athletes"][0]["file"])[0].name)
    if not matches and cstate.get("last_athlete") and cstate.get("last_athlete_at") \
            and now - datetime.fromisoformat(cstate["last_athlete_at"]) < SCREENSHOT_SESSION:
        matches = [(e, a) for e, a in _match_athletes(coach, cstate["last_athlete"])]
    if len(matches) != 1:
        names = ", ".join(load_athlete_file(e["file"])[0].name for e in coach["athletes"])
        client.send_text(sender, "של מי צילום המסך? כתבו את שם המתאמן בכיתוב של התמונה, למשל: דני\n"
                                 f"המתאמנים שלך: {names}")
        return
    entry, athlete = matches[0]
    cstate["last_athlete"], cstate["last_athlete_at"] = athlete.name, now.isoformat()
    try:
        image = client.download_media(media["id"])
        week_start, _ = week_bounds(now.date(), athlete.profile.week_start)
        extracted = (reader or read_screenshots)([(image, media.get("mime_type") or "image/jpeg")],
                                                 athlete.name, week_start, now.date())
    except ScreenshotError as e:
        client.send_text(sender, str(e))
        return
    except Exception as e:
        client.send_text(sender, f"לא הצלחתי לקרוא את צילום המסך: {e}")
        return

    path = Path(entry["file"])
    data = json.loads(path.read_text(encoding="utf-8"))
    added, added_plan = merge_into_athlete(data, extracted)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")

    if not added and not added_plan:
        client.send_text(sender, f"לא מצאתי אימונים חדשים של {athlete.name} בצילום הזה"
                         + ("\n" + "\n".join(extracted.get("notes", [])) if extracted.get("notes") else ""))
        return
    lines = [f"נקלט מצילום המסך של {athlete.name}:"]
    for a in added:
        d = date.fromisoformat(a["start"][:10])
        size = f"{a['distance_km']:g} ק\"מ" if a.get("distance_km") else ""
        laps = f", {len(a['laps'])} לאפים" if a.get("laps") else ""
        lines.append(f"- {_day_he(d.isoformat())} {a.get('title') or a['sport']} {size}{laps}".rstrip())
    for p in added_plan:
        lines.append(f"- מתוכנן {_day_he(p['date'])}: {p['title']}")
    if extracted.get("notes"):
        lines.append("לא בטוח לגבי: " + "; ".join(extracted["notes"]))
    lines.append(f"לסיכום השבוע: סיכום {athlete.name.split()[0]}")
    client.send_text(sender, "\n".join(lines))

    # anything unusual in what just arrived: the same alert as for a synced workout
    athlete, acts, planned = load_athlete_file(entry["file"])
    new_ids = {a["id"] for a in added}
    if checked is not None and athlete.id in checked:  # the hourly run should not alert on them again
        checked[athlete.id].extend(i for i in new_ids if i not in checked[athlete.id])
    for a in acts:
        if a.id in new_ids:
            p = planned_for(a, planned)
            found = check_workout(athlete, a, p, acts)
            if found:
                client.send_text(sender, render_alert(athlete, a, found, p))


def _plan_upload(coach: dict, client: WhatsAppClient, sender: str, caption: str, document: dict) -> None:
    """The coach sent the season plan Excel. Caption: 'תכנון <name> [start date] [goal date]'."""
    import re
    import tempfile

    from .questionnaire import _date
    from .season import describe_plan, import_plan

    if not document.get("filename", "").lower().endswith((".xlsx", ".xlsm")):
        client.send_text(sender, "אפשר לשלוח תכנון עונתי רק כקובץ אקסל (xlsx)")
        return
    matches = []
    for entry in coach["athletes"]:
        athlete, _, _ = load_athlete_file(entry["file"])
        if athlete.name in caption or athlete.name.split()[0] in caption.split():
            matches.append((entry, athlete))
    if len(matches) != 1:
        names = ", ".join(load_athlete_file(e["file"])[0].name for e in coach["athletes"])
        client.send_text(sender, "כתבו בכיתוב של הקובץ למי התכנון ומתי העונה מתחילה, למשל: תכנון דני 26.7.2026\n"
                                 f"המתאמנים שלך: {names}")
        return
    entry, athlete = matches[0]
    dates = [_date(d) for d in re.findall(r"\d{1,2}[./]\d{1,2}[./]\d{2,4}", caption)]
    start = dates[0] if dates else None
    goal = dates[1] if len(dates) > 1 else None
    try:
        with tempfile.NamedTemporaryFile(suffix=".xlsx") as f:
            f.write(client.download_media(document["id"]))
            f.flush()
            plan, warnings = import_plan(entry["file"], f.name, start, goal)
    except Exception as e:  # tell the coach instead of failing silently
        client.send_text(sender, f"לא הצלחתי לטעון את התכנון: {e}")
        return
    client.send_text(sender, describe_plan(athlete.name, plan, warnings))


def handle_inbound(config: dict, store: Store, client: WhatsAppClient, sender: str, text: str,
                   now: datetime | None = None, document: dict | None = None, image: dict | None = None,
                   reader=None) -> None:
    """A message from a coach: open the window, send what is waiting, answer simple commands."""
    now = now or datetime.now(TZ).replace(tzinfo=None)
    coach = next((c for c in config["coaches"] if c["whatsapp"] == sender), None)
    if coach is None:
        return  # not one of our coaches: ignore
    cstate = store.coach(coach["id"])
    cstate["last_inbound"] = now.isoformat()

    pending, cstate["pending"] = cstate["pending"], []
    for m in pending:
        client.send_text(sender, m)

    t = (text or "").strip()
    if document and (document.get("mime_type", "").startswith("image/")
                     or document.get("filename", "").lower().endswith((".png", ".jpg", ".jpeg", ".webp"))):
        image = document  # a screenshot sent as a file
        document = None
    if image:
        _screenshot_upload(coach, cstate, client, sender, t, image, now, reader, store.data["checked"])
    elif document:
        _plan_upload(coach, client, sender, t, document)
    elif t.startswith("סיכום"):
        import re

        from .questionnaire import _date

        rest = t[len("סיכום"):]
        m = re.search(r"\d{1,2}[./]\d{1,2}(?:[./]\d{2,4})?", rest)
        day = None
        if m:
            raw = m.group()
            day = _date(raw if raw.count(".") + raw.count("/") == 2 else f"{raw}.{now.year}")
            rest = rest.replace(raw, "")
        name = rest.strip()
        summaries = []
        for entry in coach["athletes"]:
            athlete, acts, planned = _load(entry)
            if name and name not in athlete.name:
                continue
            week_start = day or last_complete_week(now.date(), athlete.profile.week_start)[0]
            summaries.append(analyze_week(athlete, acts, week_start, planned))
        if not summaries:
            client.send_text(sender, f"לא מצאתי מתאמן בשם \"{name}\"")
        for s in ([render_overview(summaries)] if len(summaries) > 1 else []) + [render_athlete(s) for s in summaries]:
            client.send_text(sender, s)
    elif t.startswith("שאלון"):
        client.send_text(sender, "*שאלון מתאמן חדש*\nאפשר לענות כאן בהודעה אחת לפי המספרים.\n\n" + render_questionnaire())
    elif not pending:
        client.send_text(sender, HELP)
    store.save()
