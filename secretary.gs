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
  var output = formatSchedule(today, events, result.assignments, result.unassigned);

  // 結果をポップアップで表示
  var ui = SpreadsheetApp.getUi ? SpreadsheetApp.getUi() : null;
  Logger.log(output);

  // Googleドキュメントに保存
  saveToDoc(today, output);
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
//  テキスト形式で時間割を整形
// ============================================================
function formatSchedule(date, events, assignments, unassigned) {
  var dateStr = Utilities.formatDate(date, Session.getScriptTimeZone(), "yyyy年MM月dd日 (EEE)");
  var lines = [];

  lines.push("========================================");
  lines.push("📅 " + dateStr + " の時間割");
  lines.push("========================================");
  lines.push("");

  // 終日予定
  var allday = events.filter(function(e) { return e.isAllDay; });
  if (allday.length) {
    lines.push("【終日の予定】");
    allday.forEach(function(e) { lines.push("  📌 " + e.title); });
    lines.push("");
  }

  // タイムライン（予定 + タスク割り当てを統合・ソート）
  var timeline = [];
  events.filter(function(e) { return !e.isAllDay; }).forEach(function(e) {
    timeline.push({ start: e.start, end: e.end, label: "🗓  " + e.title + (e.location ? "  📍" + e.location : ""), type: "event" });
  });
  assignments.forEach(function(a) {
    var icon = a.type === "buffer" ? "⏸  " : (["🔴 ","🟡 ","🟢 "][a.priority-1] || "🟡 ");
    timeline.push({ start: a.start, end: a.end, label: icon + a.title, type: a.type });
  });
  // 昼休み表示
  if (CONFIG.lunchStart && CONFIG.lunchEnd) {
    var d = date;
    timeline.push({
      start: parseTime(d, CONFIG.lunchStart),
      end:   parseTime(d, CONFIG.lunchEnd),
      label: "🍱  昼休み",
      type:  "lunch",
    });
  }
  timeline.sort(function(a, b) { return a.start - b.start; });

  lines.push("【タイムライン】");
  var tz = Session.getScriptTimeZone();
  timeline.forEach(function(item) {
    var s = Utilities.formatDate(item.start, tz, "HH:mm");
    var e = Utilities.formatDate(item.end,   tz, "HH:mm");
    lines.push("  " + s + "〜" + e + "  " + item.label);
  });
  lines.push("");

  // 未割り当てタスク
  if (unassigned.length) {
    lines.push("【⚠️ 本日中に割り当てできなかったタスク】");
    unassigned.forEach(function(t) {
      var icon = ["🔴 ","🟡 ","🟢 "][t.priority-1] || "🟡 ";
      lines.push("  " + icon + t.title + " (" + t.duration + "分)");
    });
    lines.push("  → 明日以降への繰り越しをご検討ください");
    lines.push("");
  }

  lines.push("生成: " + Utilities.formatDate(new Date(), tz, "HH:mm"));
  return lines.join("\n");
}

// ============================================================
//  Googleドキュメントに保存
// ============================================================
function saveToDoc(date, content) {
  var title = Utilities.formatDate(date, Session.getScriptTimeZone(), "yyyy-MM-dd") + " 時間割";
  var doc = DocumentApp.create(title);
  doc.getBody().setText(content);
  doc.saveAndClose();

  var url = doc.getUrl();
  Logger.log("✅ Googleドキュメントに保存しました: " + url);
  Logger.log("URL: " + url);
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
