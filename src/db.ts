import Database from "better-sqlite3";
import { resolve, basename } from "node:path";
import { mkdirSync } from "node:fs";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  project TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'todo',
  priority TEXT NOT NULL DEFAULT 'p2',
  story_points INTEGER DEFAULT 2,
  labels TEXT,
  commit_hash TEXT,
  review_verdict TEXT,
  review_comment TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS decisions (
  id TEXT PRIMARY KEY,
  project TEXT NOT NULL,
  title TEXT NOT NULL,
  context TEXT NOT NULL,
  decision TEXT NOT NULL,
  reason TEXT NOT NULL,
  tags TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_tasks_project_status ON tasks(project, status);
CREATE INDEX IF NOT EXISTS idx_tasks_project_priority ON tasks(project, priority);
CREATE INDEX IF NOT EXISTS idx_decisions_project ON decisions(project);
CREATE INDEX IF NOT EXISTS idx_decisions_tags ON decisions(tags);

CREATE TABLE IF NOT EXISTS research_schedules (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  description TEXT,
  interval_days INTEGER NOT NULL,
  last_run TEXT,
  next_due TEXT,
  output_path TEXT,
  prompt_template TEXT,
  project TEXT,
  enabled INTEGER DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_research_schedules_next_due ON research_schedules(next_due);
CREATE INDEX IF NOT EXISTS idx_research_schedules_project ON research_schedules(project);
`;

export function openDb(dbPath?: string): Database.Database {
  const path = dbPath ?? resolve(process.env.HOME ?? "~", ".toban", "backlog.db");
  mkdirSync(resolve(path, ".."), { recursive: true });
  const db = new Database(path);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(SCHEMA);

  // Migrate: add columns if missing (safe to run multiple times)
  const cols = db.prepare("PRAGMA table_info(tasks)").all() as { name: string }[];
  const colNames = cols.map((c) => c.name);
  if (!colNames.includes("labels")) {
    db.exec("ALTER TABLE tasks ADD COLUMN labels TEXT");
  }
  if (!colNames.includes("commit_hash")) {
    db.exec("ALTER TABLE tasks ADD COLUMN commit_hash TEXT");
  }

  return db;
}

/** Resolve project name from env or cwd */
export function resolveProject(): string {
  return process.env.TOBAN_PROJECT ?? basename(process.cwd());
}
