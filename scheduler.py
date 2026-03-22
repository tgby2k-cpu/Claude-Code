"""1日のタスク時間割生成モジュール"""
from datetime import datetime, timezone, timedelta

JST = timezone(timedelta(hours=9))


def assign_tasks_to_slots(free_slots: list[dict], tasks: list[dict]) -> list[dict]:
    """
    空き時間スロットにタスクを割り当てる

    Args:
        free_slots: get_free_slots() の結果
        tasks: [{"title": str, "duration_min": int, "priority": int(1-3)}]
                priority: 1=高, 2=中, 3=低

    Returns:
        list of {start, end, title, type: "task"|"buffer"}
    """
    # 優先度順にソート
    sorted_tasks = sorted(tasks, key=lambda t: t.get("priority", 2))

    assignments = []
    remaining_tasks = list(sorted_tasks)

    for slot in free_slots:
        cursor = slot["start"]
        slot_end = slot["end"]

        while remaining_tasks and cursor < slot_end:
            task = remaining_tasks[0]
            needed = timedelta(minutes=task["duration_min"])
            available = slot_end - cursor

            if available >= needed:
                assignments.append({
                    "start": cursor,
                    "end": cursor + needed,
                    "title": task["title"],
                    "type": "task",
                    "priority": task.get("priority", 2),
                })
                cursor += needed
                remaining_tasks.pop(0)

                # タスク間に5分バッファ
                if remaining_tasks and cursor < slot_end:
                    buf_end = min(cursor + timedelta(minutes=5), slot_end)
                    assignments.append({
                        "start": cursor,
                        "end": buf_end,
                        "title": "バッファ",
                        "type": "buffer",
                    })
                    cursor = buf_end
            else:
                # スロットに収まらない場合は次のスロットへ
                break

    return assignments


def format_timetable(
    date: datetime,
    events: list[dict],
    assignments: list[dict],
    unassigned_tasks: list[dict],
) -> str:
    """
    時間割をMarkdown形式で出力する

    Args:
        date: 対象日
        events: カレンダー予定
        assignments: assign_tasks_to_slots() の結果
        unassigned_tasks: 割り当てできなかったタスク

    Returns:
        Markdown文字列
    """
    date_str = date.strftime("%Y年%m月%d日 (%a)")
    lines = [
        f"# 📅 {date_str} の時間割",
        "",
        "---",
        "",
    ]

    # 全イベントをまとめてソート（予定 + タスク割り当て）
    timeline = []

    for e in events:
        if e["is_allday"]:
            continue
        timeline.append({
            "start": e["start"],
            "end": e["end"],
            "label": f"🗓 {e['title']}" + (f"  📍{e['location']}" if e["location"] else ""),
            "type": "event",
        })

    for a in assignments:
        if a["type"] == "task":
            priority_icon = {1: "🔴", 2: "🟡", 3: "🟢"}.get(a.get("priority", 2), "🟡")
            timeline.append({
                "start": a["start"],
                "end": a["end"],
                "label": f"{priority_icon} {a['title']}",
                "type": "task",
            })
        else:
            timeline.append({
                "start": a["start"],
                "end": a["end"],
                "label": "⏸ バッファ",
                "type": "buffer",
            })

    timeline.sort(key=lambda x: x["start"])

    # 終日予定
    allday = [e for e in events if e["is_allday"]]
    if allday:
        lines.append("## 終日の予定")
        for e in allday:
            lines.append(f"- 📌 {e['title']}")
        lines.append("")

    # タイムライン
    lines.append("## タイムライン")
    lines.append("")
    lines.append("| 時間 | 内容 |")
    lines.append("|------|------|")

    for item in timeline:
        start_str = item["start"].strftime("%H:%M")
        end_str = item["end"].strftime("%H:%M")
        lines.append(f"| {start_str}〜{end_str} | {item['label']} |")

    lines.append("")

    # 未割り当てタスク
    if unassigned_tasks:
        lines.append("## ⚠️ 本日中に未割り当てのタスク")
        lines.append("")
        for t in unassigned_tasks:
            priority_icon = {1: "🔴", 2: "🟡", 3: "🟢"}.get(t.get("priority", 2), "🟡")
            lines.append(f"- {priority_icon} {t['title']} ({t['duration_min']}分)")
        lines.append("")
        lines.append("> 明日以降への繰り越しをご検討ください。")
        lines.append("")

    lines.append("---")
    lines.append(f"*生成: {datetime.now(JST).strftime('%H:%M')}*")

    return "\n".join(lines)
