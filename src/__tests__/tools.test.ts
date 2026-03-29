import { describe, it, expect, beforeEach } from "vitest";
import { openDb } from "../db.js";
import { registerTaskTools } from "../tools/tasks.js";
import { registerDecisionTools } from "../tools/decisions.js";
import type Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { tmpdir } from "node:os";

let db: Database.Database;
let tasks: ReturnType<typeof registerTaskTools>;
let decisions: ReturnType<typeof registerDecisionTools>;

beforeEach(() => {
  const dir = resolve(tmpdir(), "toban-test-" + Date.now());
  mkdirSync(dir, { recursive: true });
  db = openDb(resolve(dir, "test.db"));
  tasks = registerTaskTools(db);
  decisions = registerDecisionTools(db);
  process.env.TOBAN_PROJECT = "test-project";
});

describe("tasks", () => {
  it("create_task with labels", () => {
    const result = tasks.create_task.handler({
      title: "Add auth",
      labels: "feature,security",
    });
    expect(result.id).toBeTruthy();
    expect(result.status).toBe("todo");

    const all = tasks.list_tasks.handler({}) as Record<string, unknown>[];
    expect(all).toHaveLength(1);
    expect(all[0].labels).toBe("feature,security");
  });

  it("update_task with commit_hash and labels", () => {
    const created = tasks.create_task.handler({ title: "Fix bug" });

    const updated = tasks.update_task.handler({
      id: created.id,
      status: "done",
      commit_hash: "abc1234def",
      labels: "bug",
    }) as Record<string, unknown>;

    expect(updated.status).toBe("done");
    expect(updated.commit_hash).toBe("abc1234def");
    expect(updated.labels).toBe("bug");
  });

  it("list_tasks filters by label", () => {
    tasks.create_task.handler({ title: "Task A", labels: "feature,api" });
    tasks.create_task.handler({ title: "Task B", labels: "bug" });
    tasks.create_task.handler({ title: "Task C" });

    const features = tasks.list_tasks.handler({ label: "feature" }) as Record<string, unknown>[];
    expect(features).toHaveLength(1);
    expect(features[0].title).toBe("Task A");

    const bugs = tasks.list_tasks.handler({ label: "bug" }) as Record<string, unknown>[];
    expect(bugs).toHaveLength(1);
    expect(bugs[0].title).toBe("Task B");
  });
});

describe("decisions", () => {
  it("list_decisions returns recent decisions", () => {
    decisions.record_decision.handler({
      title: "Use SQLite",
      context: "Need a database",
      decision: "SQLite",
      reason: "Local-first",
    });
    decisions.record_decision.handler({
      title: "Use Hono",
      context: "Need a framework",
      decision: "Hono",
      reason: "Lightweight",
    });

    const list = decisions.list_decisions.handler({}) as Record<string, unknown>[];
    expect(list).toHaveLength(2);
    const titles = list.map((d) => d.title);
    expect(titles).toContain("Use SQLite");
    expect(titles).toContain("Use Hono");
  });

  it("list_decisions filters by project", () => {
    decisions.record_decision.handler({
      title: "Decision A",
      context: "c", decision: "d", reason: "r",
      project: "toban",
    });
    decisions.record_decision.handler({
      title: "Decision B",
      context: "c", decision: "d", reason: "r",
      project: "qhook",
    });

    const tobanOnly = decisions.list_decisions.handler({ project: "toban" }) as Record<string, unknown>[];
    expect(tobanOnly).toHaveLength(1);
    expect(tobanOnly[0].title).toBe("Decision A");

    const all = decisions.list_decisions.handler({ all_projects: true }) as Record<string, unknown>[];
    expect(all).toHaveLength(2);
  });
});
