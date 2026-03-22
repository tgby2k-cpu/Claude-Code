#!/usr/bin/env python3
"""
秘書アシスタント CLI
Googleカレンダーを読み取り、1日のタスク時間割を生成します。

使い方:
  python main.py                        # 今日の予定表示
  python main.py --tasks tasks.json     # タスクを割り当てた時間割を生成
  python main.py --date 2026-03-23      # 特定の日を指定
  python main.py --output schedule.md  # ファイルに保存
"""
import argparse
import json
import sys
from datetime import datetime, timezone, timedelta

from rich.console import Console
from rich.markdown import Markdown

from calendar_reader import get_today_events, get_free_slots
from scheduler import assign_tasks_to_slots, format_timetable

JST = timezone(timedelta(hours=9))
console = Console()


def load_tasks(path: str) -> list[dict]:
    """タスクJSONファイルを読み込む"""
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    return data.get("tasks", data) if isinstance(data, dict) else data


def main():
    parser = argparse.ArgumentParser(
        description="秘書アシスタント: Googleカレンダーから1日の時間割を生成"
    )
    parser.add_argument(
        "--date", "-d",
        default=None,
        help="対象日 (YYYY-MM-DD形式, デフォルト: 今日)",
    )
    parser.add_argument(
        "--tasks", "-t",
        default=None,
        help="タスクリストのJSONファイルパス",
    )
    parser.add_argument(
        "--work-start",
        default="09:00",
        help="勤務開始時刻 HH:MM (デフォルト: 09:00)",
    )
    parser.add_argument(
        "--work-end",
        default="18:00",
        help="勤務終了時刻 HH:MM (デフォルト: 18:00)",
    )
    parser.add_argument(
        "--output", "-o",
        default=None,
        help="出力ファイルパス (.md)。未指定の場合は標準出力",
    )
    args = parser.parse_args()

    # 対象日の決定
    if args.date:
        target = datetime.strptime(args.date, "%Y-%m-%d").replace(tzinfo=JST)
    else:
        target = datetime.now(JST)

    console.print(f"[bold cyan]📅 {target.strftime('%Y年%m月%d日')} の予定を取得中...[/bold cyan]")

    try:
        events = get_today_events(target)
    except FileNotFoundError as e:
        console.print(f"[bold red]エラー:[/bold red] {e}")
        sys.exit(1)

    console.print(f"  → {len(events)} 件の予定を取得しました")

    # タスクの読み込みと割り当て
    tasks = []
    assignments = []
    unassigned = []

    if args.tasks:
        tasks = load_tasks(args.tasks)
        console.print(f"[bold cyan]タスクを空き時間に割り当て中...[/bold cyan]")
        free_slots = get_free_slots(events, args.work_start, args.work_end)
        console.print(f"  → 空きスロット: {len(free_slots)} 件")
        assignments = assign_tasks_to_slots(free_slots, tasks)

        assigned_titles = {a["title"] for a in assignments if a["type"] == "task"}
        unassigned = [t for t in tasks if t["title"] not in assigned_titles]

    # 時間割生成
    markdown_text = format_timetable(target, events, assignments, unassigned)

    # 出力
    if args.output:
        with open(args.output, "w", encoding="utf-8") as f:
            f.write(markdown_text)
        console.print(f"[bold green]✅ 保存しました: {args.output}[/bold green]")
    else:
        console.print("")
        console.print(Markdown(markdown_text))


if __name__ == "__main__":
    main()
