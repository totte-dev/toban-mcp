# toban-mcp

Cross-project task management MCP server for AI coding agents.

One SQLite database gives all your Claude Code sessions a shared backlog — plus structured decision records for the choices that don't belong in Git.

## Install

Add to your Claude Code MCP config (`~/.claude/.mcp.json` or `.mcp.json`):

```json
{
  "mcpServers": {
    "toban": {
      "command": "node",
      "args": ["/path/to/toban-mcp/dist/index.js"]
    }
  }
}
```

Data is stored at `~/.toban/backlog.db` (override with `TOBAN_DB_PATH`).

## Tools

### Tasks

| Tool | Description |
|---|---|
| `create_task` | Create a task with title, priority, project, labels |
| `list_tasks` | List tasks with filters (status, priority, project, label, all_projects) |
| `update_task` | Update status, priority, commit_hash, labels, etc. |
| `search_tasks` | Search tasks by keyword |

### Decisions

| Tool | Description |
|---|---|
| `record_decision` | Record a design decision (title, context, decision, reason, tags) |
| `list_decisions` | List recent decisions by project |
| `search_decisions` | Search decisions by keyword or tag |

## Usage

### Session Start (CLAUDE.md に記載推奨)

```markdown
## Task Management (Toban)
- Session start: `list_tasks(all_projects=true, status="todo")` と `list_tasks(all_projects=true, status="in_progress")` で現状確認
- 作業開始: `update_task(id, status="in_progress")`
- 作業完了: `update_task(id, status="done", commit_hash="<hash>")`
- 新規タスク: `create_task(title, project, priority, labels)`
- 設計判断: `record_decision(title, context, decision, reason, project, tags)`
```

### Hooks (推奨)

セッション開始時に自動でタスク確認するフック (`~/.claude/settings.json`):

```json
{
  "hooks": {
    "SessionStart": [
      {
        "hooks": [{
          "type": "command",
          "command": "echo '[タスク確認] セッション開始。toban-mcp の list_tasks (all_projects=true, status=todo と in_progress) で未完了タスクを確認し、ユーザーに共有してください。作業はタスクに紐付けて実施し、着手時に in_progress、完了時に done に更新してください。タスクが存在しない作業を依頼された場合は create_task で作成してから着手してください。'"
        }]
      }
    ]
  }
}
```

### Manager Agent での利用

CMUX でマネージャーセッションを運用する場合、マネージャーは読み取り中心で利用:

```markdown
## マネージャー用 CLAUDE.md
- `list_tasks(all_projects=true, status="in_progress")` で全プロジェクトの進行状況を把握
- `list_decisions(all_projects=true)` で最近の設計判断を横断確認
- `search_decisions(query="キーワード")` で過去の判断を検索
- タスクのステータス変更や作成は原則ワーカーエージェントが行う
```

### Labels

タスクにラベルを付けて分類:

```
create_task(title="Add auth", labels="feature,security")
list_tasks(label="bug")
```

### Commit Hash

タスク完了時に成果物をトレース:

```
update_task(id="abc123", status="done", commit_hash="a1b2c3d4")
```

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `TOBAN_DB_PATH` | `~/.toban/backlog.db` | SQLite database path |
| `TOBAN_PROJECT` | Current directory name | Default project name |

## Architecture

```
Claude Code Session A (toban/)     ──┐
Claude Code Session B (qhook/)     ──┼── toban-mcp ── ~/.toban/backlog.db
Claude Code Session C (hammerhead/) ──┤
Manager Session (~/vscode/)        ──┘
```

- 各セッションが独立して toban-mcp を利用
- 共有 SQLite (WAL mode) で全セッションのデータが一元化
- エージェント間の直接通信なし（意図的設計）
- 人間が CMUX でオーケストレーション

## Development

```bash
npm install
npm run build    # TypeScript compile
npm test         # Run tests
npm run dev      # Run with tsx (dev mode)
```
