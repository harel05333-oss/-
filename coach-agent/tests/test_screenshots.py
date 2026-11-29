import json
from datetime import date, datetime
from types import SimpleNamespace

from coach_agent.dispatch import Store, handle_inbound, load_config
from coach_agent.io_json import load_athlete_file
from coach_agent.screenshots import SCHEMA, merge_into_athlete, read_screenshots
from coach_agent.whatsapp import WhatsAppClient, parse_webhook

# What Claude returns for a TrainingPeaks week view: two done, one planned.
WEEK = {
    "activities": [
        {"date": "2026-11-23", "start_time": "06:30", "sport": "run", "title": "ריצה קלה", "planned": False,
         "duration_s": 3120, "distance_km": 10.0, "avg_hr": 146, "elevation_gain_m": None, "tss": 55,
         "rpe": 3, "comment": None, "laps": []},
        {"date": "2026-11-24", "start_time": None, "sport": "run", "title": "אינטרוולים", "planned": False,
         "duration_s": 3600, "distance_km": 12.4, "avg_hr": 160, "elevation_gain_m": None, "tss": 80,
         "rpe": 9, "comment": "כאב בשוק בסוף", "laps": []},
        {"date": "2026-11-27", "start_time": None, "sport": "run", "title": "ארוכה 18", "planned": True,
         "duration_s": 5400, "distance_km": 18.0, "avg_hr": None, "elevation_gain_m": None, "tss": None,
         "rpe": None, "comment": None, "laps": []},
    ],
    "fitness": {"date": "2026-11-24", "ctl": 52, "atl": 61, "tsb": -9},
    "notes": [],
}
# Then the Garmin laps screen of the intervals session.
LAPS = {
    "activities": [
        {"date": "2026-11-24", "start_time": "06:00", "sport": "run", "title": "Running", "planned": False,
         "duration_s": 3590, "distance_km": 12.4, "avg_hr": 160, "elevation_gain_m": 40, "tss": None,
         "rpe": None, "comment": None,
         "laps": [{"duration_s": 600, "distance_km": 2.0, "avg_hr": 140, "cadence_spm": 168}]
                 + [{"duration_s": 238, "distance_km": 1.0, "avg_hr": 178, "cadence_spm": 182},
                    {"duration_s": 150, "distance_km": 0.4, "avg_hr": 150, "cadence_spm": 160}] * 6
                 + [{"duration_s": 662, "distance_km": 2.0, "avg_hr": 145, "cadence_spm": 166}]},
    ],
    "fitness": None,
    "notes": ["הלאפ האחרון חתוך בתמונה"],
}


def test_merge_keeps_one_workout_and_takes_the_richer_one():
    data = {"athlete": {"id": "a", "name": "A"}, "activities": []}
    added, planned = merge_into_athlete(data, WEEK)
    assert len(added) == 2 and len(planned) == 1 and planned[0]["distance_km"] == 18
    added, _ = merge_into_athlete(data, LAPS)  # the same intervals session, now with laps
    assert len(data["activities"]) == 2 and len(added) == 1
    intervals = data["activities"][1]
    assert len(intervals["laps"]) == 14
    assert intervals["comment"] == "כאב בשוק בסוף" and intervals["rpe"] == 9 and intervals["tss"] == 80
    assert intervals["laps"][1]["cadence"] == 182
    merge_into_athlete(data, WEEK)  # sending the week again adds nothing
    assert len(data["activities"]) == 2 and len(data["planned"]) == 1


def test_request_shape_and_parsing():
    seen = {}

    class FakeMessages:
        def create(self, **kw):
            seen.update(kw)
            return SimpleNamespace(stop_reason="end_turn",
                                   content=[SimpleNamespace(type="text", text=json.dumps(WEEK))])

    fake = SimpleNamespace(beta=SimpleNamespace(messages=FakeMessages()))
    out = read_screenshots([(b"\x89PNG", "image/png")], "דני", date(2026, 11, 22), date(2026, 11, 25), client=fake)
    assert out["activities"][0]["distance_km"] == 10.0
    assert seen["model"] == "claude-opus-5-5"
    assert seen["output_config"]["format"]["schema"] is SCHEMA
    assert seen["messages"][0]["content"][0]["type"] == "image"
    assert "2026-11-22" in seen["messages"][0]["content"][-1]["text"]


class Client(WhatsAppClient):
    def __init__(self):
        super().__init__(token="", phone_number_id="")

    def download_media(self, media_id):
        return b"\x89PNG"


def _setup(tmp_path):
    f = tmp_path / "dani.json"
    f.write_text(json.dumps({"athlete": {"id": "dani", "name": "דני כהן",
                                         "races": [{"date": "2026-10-01", "distance_km": 10, "time": "41:40"}],
                                         "profile": {"injuries": ["שוק"]}},
                             "activities": []}, ensure_ascii=False), encoding="utf-8")
    g = tmp_path / "michal.json"
    g.write_text(json.dumps({"athlete": {"id": "michal", "name": "מיכל לוי"}, "activities": []},
                            ensure_ascii=False), encoding="utf-8")
    cfg = tmp_path / "coaches.json"
    cfg.write_text(json.dumps({"coaches": [{"id": "c", "name": "c", "whatsapp": "972500000000",
                                            "athletes": [{"file": str(f)}, {"file": str(g)}]}]}), encoding="utf-8")
    return load_config(cfg), Store(tmp_path / "s.json"), f


def _image_msg(caption=None):
    img = {"id": "m1", "mime_type": "image/jpeg"}
    if caption:
        img["caption"] = caption
    body = {"entry": [{"changes": [{"value": {"messages": [
        {"from": "972500000000", "id": "x", "type": "image", "image": img}]}}]}]}
    return parse_webhook(body)[0]


def test_screenshot_over_whatsapp(tmp_path):
    config, store, f = _setup(tmp_path)
    client = Client()
    now = datetime(2026, 11, 25, 9)
    msg = _image_msg("דני")
    assert msg["image"]["id"] == "m1" and msg["text"] == "דני"
    handle_inbound(config, store, client, msg["from"], msg["text"], now=now, image=msg["image"],
                   reader=lambda *a: WEEK)
    texts = [m["text"]["body"] for m in client.sent]
    assert "נקלט מצילום המסך של דני כהן" in texts[0] and "מתוכנן" in texts[0]
    assert any("אזור פציעה מוכר" in t for t in texts)  # the pain note became an alert right away
    assert len(load_athlete_file(f)[1]) == 2

    # the next screenshot comes without a caption: same athlete
    client.sent.clear()
    msg = _image_msg()
    handle_inbound(config, store, client, msg["from"], msg["text"], now=now, image=msg["image"],
                   reader=lambda *a: LAPS)
    assert "דני כהן" in client.sent[0]["text"]["body"] and "14 לאפים" in client.sent[0]["text"]["body"]
    assert "לא בטוח לגבי" in client.sent[0]["text"]["body"]


def test_screenshot_without_a_name_asks_whose(tmp_path):
    config, store, _ = _setup(tmp_path)
    client = Client()
    msg = _image_msg()
    handle_inbound(config, store, client, msg["from"], "", now=datetime(2026, 11, 25, 9), image=msg["image"],
                   reader=lambda *a: WEEK)
    assert "של מי צילום המסך" in client.sent[-1]["text"]["body"]
