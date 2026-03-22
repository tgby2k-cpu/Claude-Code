# 秘書アシスタント - Googleカレンダー時間割生成ツール

Googleカレンダーの予定を読み取り、タスクを空き時間に自動配置した **1日の時間割** をMarkdownで生成します。

---

## セットアップ手順

### 1. 依存パッケージのインストール

```bash
pip install -r requirements.txt
```

### 2. Google Cloud Console で認証情報を作成

1. [Google Cloud Console](https://console.cloud.google.com/) を開く
2. プロジェクトを作成（または既存を選択）
3. **APIとサービス** → **ライブラリ** → `Google Calendar API` を有効化
4. **APIとサービス** → **認証情報** → **認証情報を作成** → **OAuthクライアントID**
5. アプリケーションの種類: `デスクトップアプリ`
6. ダウンロードした JSON を `credentials.json` としてこのフォルダに保存

### 3. 初回認証

```bash
python main.py
```

ブラウザが開き、Googleアカウントでの認証を求められます。
承認後、`token.json` が生成されます（次回以降は不要）。

---

## 使い方

### 今日の予定だけ表示

```bash
python main.py
```

### タスクを空き時間に割り当てた時間割を生成

```bash
python main.py --tasks tasks_example.json
```

### 特定の日を指定

```bash
python main.py --date 2026-03-23 --tasks tasks_example.json
```

### ファイルに保存

```bash
python main.py --tasks tasks_example.json --output schedule.md
```

### 勤務時間をカスタマイズ

```bash
python main.py --tasks tasks_example.json --work-start 10:00 --work-end 19:00
```

---

## タスクファイルの書き方（tasks.json）

```json
{
  "tasks": [
    {"title": "メール確認・返信", "duration_min": 30, "priority": 1},
    {"title": "週次レポート作成", "duration_min": 60, "priority": 1},
    {"title": "資料レビュー",     "duration_min": 45, "priority": 2},
    {"title": "コード実装",       "duration_min": 90, "priority": 2},
    {"title": "勉強・学習",       "duration_min": 30, "priority": 3}
  ]
}
```

| フィールド | 説明 |
|-----------|------|
| `title` | タスク名 |
| `duration_min` | 所要時間（分） |
| `priority` | 優先度: `1`=高(🔴) / `2`=中(🟡) / `3`=低(🟢) |

---

## 出力例

```
# 📅 2026年03月22日 (Sun) の時間割

---

## タイムライン

| 時間 | 内容 |
|------|------|
| 09:00〜09:30 | 🔴 メール確認・返信 |
| 09:30〜09:35 | ⏸ バッファ |
| 09:35〜10:35 | 🔴 週次レポート作成 |
| 10:35〜12:00 | 🗓 チームミーティング |
| 12:00〜13:00 | 🗓 ランチ |
| 13:00〜13:45 | 🟡 資料レビュー |
| 13:45〜13:50 | ⏸ バッファ |
| 13:50〜15:20 | 🟡 コード実装 |
| 15:20〜15:50 | 🟢 勉強・学習 |
```

---

## ファイル構成

```
Claude-Code/
├── main.py              # CLIエントリーポイント
├── auth.py              # Google OAuth2 認証
├── calendar_reader.py   # カレンダー予定取得 + 空き時間計算
├── scheduler.py         # タスク割り当て + Markdown生成
├── tasks_example.json   # タスクリストのサンプル
├── requirements.txt     # 依存パッケージ
├── credentials.json     # ★ 自分で用意（Gitに含めないこと）
└── token.json           # 自動生成（Gitに含めないこと）
```

> ⚠️ `credentials.json` と `token.json` は `.gitignore` に追加してください。
