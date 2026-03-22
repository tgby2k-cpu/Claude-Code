"""Google カレンダー予定読み取りモジュール"""
from datetime import datetime, timezone, timedelta
from dateutil import parser as dateparser
from auth import get_calendar_service


JST = timezone(timedelta(hours=9))


def get_today_events(target_date: datetime = None) -> list[dict]:
    """
    指定日（デフォルト: 今日）の予定一覧を取得する

    Returns:
        list of {title, start, end, is_allday, location, description}
    """
    service = get_calendar_service()

    if target_date is None:
        target_date = datetime.now(JST)

    day_start = target_date.replace(hour=0, minute=0, second=0, microsecond=0)
    day_end = target_date.replace(hour=23, minute=59, second=59, microsecond=0)

    result = service.events().list(
        calendarId="primary",
        timeMin=day_start.isoformat(),
        timeMax=day_end.isoformat(),
        singleEvents=True,
        orderBy="startTime",
    ).execute()

    events = []
    for item in result.get("items", []):
        start_raw = item["start"].get("dateTime") or item["start"].get("date")
        end_raw = item["end"].get("dateTime") or item["end"].get("date")
        is_allday = "date" in item["start"] and "dateTime" not in item["start"]

        if is_allday:
            start_dt = dateparser.parse(start_raw).replace(tzinfo=JST)
            end_dt = dateparser.parse(end_raw).replace(tzinfo=JST)
        else:
            start_dt = dateparser.parse(start_raw).astimezone(JST)
            end_dt = dateparser.parse(end_raw).astimezone(JST)

        events.append({
            "title": item.get("summary", "(タイトルなし)"),
            "start": start_dt,
            "end": end_dt,
            "is_allday": is_allday,
            "location": item.get("location", ""),
            "description": item.get("description", ""),
        })

    return events


def get_free_slots(events: list[dict], work_start: str = "09:00", work_end: str = "18:00") -> list[dict]:
    """
    勤務時間内の空き時間スロットを取得する

    Args:
        events: get_today_events() の結果
        work_start: 勤務開始時刻 "HH:MM"
        work_end: 勤務終了時刻 "HH:MM"

    Returns:
        list of {start, end, duration_min}
    """
    today = datetime.now(JST).date()
    ws_h, ws_m = map(int, work_start.split(":"))
    we_h, we_m = map(int, work_end.split(":"))

    work_start_dt = datetime(today.year, today.month, today.day, ws_h, ws_m, tzinfo=JST)
    work_end_dt = datetime(today.year, today.month, today.day, we_h, we_m, tzinfo=JST)

    # 終日予定を除いた時間指定の予定のみ対象
    timed_events = [e for e in events if not e["is_allday"]]

    # 勤務時間内にかかる予定のみ
    busy = []
    for e in timed_events:
        s = max(e["start"], work_start_dt)
        en = min(e["end"], work_end_dt)
        if s < en:
            busy.append((s, en))

    # 重複を統合してソート
    busy.sort(key=lambda x: x[0])
    merged = []
    for s, e in busy:
        if merged and s <= merged[-1][1]:
            merged[-1] = (merged[-1][0], max(merged[-1][1], e))
        else:
            merged.append([s, e])

    # 空き時間を計算
    free_slots = []
    cursor = work_start_dt
    for s, e in merged:
        if cursor < s:
            duration = int((s - cursor).total_seconds() / 60)
            if duration >= 15:  # 15分未満の隙間は除外
                free_slots.append({"start": cursor, "end": s, "duration_min": duration})
        cursor = max(cursor, e)

    if cursor < work_end_dt:
        duration = int((work_end_dt - cursor).total_seconds() / 60)
        if duration >= 15:
            free_slots.append({"start": cursor, "end": work_end_dt, "duration_min": duration})

    return free_slots
