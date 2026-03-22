// ============================================================
//  秘書アシスタント - Google Apps Script版
//  使い方: script.google.com に貼り付けて実行するだけ
// ============================================================

// ★ ここを自分用に編集してください ★
var CONFIG = {
  workStart: "09:00",   // 勤務開始時刻
  workEnd:   "18:00",   // 勤務終了時刻
  lunchStart: "12:00",  // 昼休み開始（""にすると無効）
  lunchEnd:   "13:00",  // 昼休み終了
};

// ★ 今日やりたいタスクをここに書いてください ★
//   title       : タスク名
//   duration    : 所要時間（分）
//   priority    : 1=高 / 2=中 / 3=低
var TASKS = [
  { title: "メール確認・返信",   duration: 30, priority: 1 },
  { title: "週次レポート作成",   duration: 60, priority: 1 },
  { title: "資料レビュー",       duration: 45, priority: 2 },
  { title: "企画書作成",         duration: 90, priority: 2 },
  { title: "勉強・情報収集",     duration: 30, priority: 3 },
];

// ============================================================
//  メイン関数 - これを実行してください
// ============================================================
function createDailySchedule() {
  var today = new Date();
  var events = getTodayEvents(today);
  var freeSlots = getFreeSlots(today, events);
  var result = assignTasks(freeSlots, TASKS);

  // カレンダーにタスクイベントとして登録
  var created = saveToCalendar(result.assignments);

  // ログに結果を表示
  var tz = Session.getScriptTimeZone();
  Logger.log("✅ " + created + " 件のタスクをカレンダーに登録しました");
  if (result.unassigned.length) {
    Logger.log("⚠️ 割り当てできなかったタスク:");
    result.unassigned.forEach(function(t) {
      Logger.log("  - " + t.title + " (" + t.duration + "分)");
    });
  }
}

// ============================================================
//  カレンダーから今日の予定を取得
// ============================================================
function getTodayEvents(date) {
  var start = new Date(date);
  start.setHours(0, 0, 0, 0);
  var end = new Date(date);
  end.setHours(23, 59, 59, 0);

  var calendar = CalendarApp.getDefaultCalendar();
  var items = calendar.getEvents(start, end);

  var events = items.map(function(e) {
    return {
      title:    e.getTitle(),
      start:    e.getStartTime(),
      end:      e.getEndTime(),
      isAllDay: e.isAllDayEvent(),
      location: e.getLocation() || "",
    };
  });

  // 時刻順にソート
  events.sort(function(a, b) { return a.start - b.start; });
  return events;
}

// ============================================================
//  空き時間スロットを計算
// ============================================================
function getFreeSlots(date, events) {
  var ws = parseTime(date, CONFIG.workStart);
  var we = parseTime(date, CONFIG.workEnd);

  // 時間指定の予定のみ（昼休みも追加）
  var busy = events
    .filter(function(e) { return !e.isAllDay; })
    .map(function(e) { return [e.start, e.end]; });

  if (CONFIG.lunchStart && CONFIG.lunchEnd) {
    busy.push([
      parseTime(date, CONFIG.lunchStart),
      parseTime(date, CONFIG.lunchEnd),
    ]);
  }

  // 勤務時間内にクリップ & ソート
  busy = busy
    .map(function(b) {
      return [
        new Date(Math.max(b[0], ws)),
        new Date(Math.min(b[1], we)),
      ];
    })
    .filter(function(b) { return b[0] < b[1]; });

  busy.sort(function(a, b) { return a[0] - b[0]; });

  // 重複をマージ
  var merged = [];
  busy.forEach(function(b) {
    if (merged.length && b[0] <= merged[merged.length-1][1]) {
      merged[merged.length-1][1] = new Date(Math.max(merged[merged.length-1][1], b[1]));
    } else {
      merged.push([new Date(b[0]), new Date(b[1])]);
    }
  });

  // 空き時間を抽出（15分以上）
  var free = [];
  var cursor = new Date(ws);
  merged.forEach(function(b) {
    if (cursor < b[0]) {
      var mins = (b[0] - cursor) / 60000;
      if (mins >= 15) free.push({ start: new Date(cursor), end: new Date(b[0]), mins: mins });
    }
    if (cursor < b[1]) cursor = new Date(b[1]);
  });
  if (cursor < we) {
    var mins = (we - cursor) / 60000;
    if (mins >= 15) free.push({ start: new Date(cursor), end: new Date(we), mins: mins });
  }

  return free;
}

// ============================================================
//  タスクを空きスロットに割り当て
// ============================================================
function assignTasks(freeSlots, tasks) {
  var sorted = tasks.slice().sort(function(a, b) { return a.priority - b.priority; });
  var remaining = sorted.slice();
  var assignments = [];

  freeSlots.forEach(function(slot) {
    var cursor = new Date(slot.start);
    while (remaining.length && cursor < slot.end) {
      var task = remaining[0];
      var needed = task.duration * 60000;
      var available = slot.end - cursor;

      if (available >= needed) {
        var taskEnd = new Date(cursor.getTime() + needed);
        assignments.push({
          start:    new Date(cursor),
          end:      taskEnd,
          title:    task.title,
          priority: task.priority,
          type:     "task",
        });
        cursor = taskEnd;
        remaining.shift();

        // タスク間5分バッファ
        if (remaining.length && cursor < slot.end) {
          var bufEnd = new Date(Math.min(cursor.getTime() + 5*60000, slot.end));
          assignments.push({ start: new Date(cursor), end: bufEnd, title: "バッファ", type: "buffer" });
          cursor = bufEnd;
        }
      } else {
        break;
      }
    }
  });

  return { assignments: assignments, unassigned: remaining };
}

// ============================================================
//  タスクをGoogleカレンダーのイベントとして登録
// ============================================================
function saveToCalendar(assignments) {
  var calendar = CalendarApp.getDefaultCalendar();
  var priorityLabel = ["【優先度:高】", "【優先度:中】", "【優先度:低】"];
  var count = 0;

  assignments.forEach(function(a) {
    // バッファ枠はカレンダーに登録しない
    if (a.type === "buffer") return;

    var label = (priorityLabel[a.priority - 1] || "") + " " + a.title;
    var options = {
      description: "秘書アシスタントが自動スケジュールしたタスクです。\n優先度: " + a.priority,
    };

    calendar.createEvent(label, a.start, a.end, options);
    count++;
  });

  return count;
}

// ============================================================
//  ユーティリティ
// ============================================================
function parseTime(date, timeStr) {
  var parts = timeStr.split(":");
  var d = new Date(date);
  d.setHours(parseInt(parts[0]), parseInt(parts[1]), 0, 0);
  return d;
}
