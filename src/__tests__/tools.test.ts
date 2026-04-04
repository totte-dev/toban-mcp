import { describe, it, expect, beforeEach } from "vitest";
import { openDb } from "../db.js";
import { registerTaskTools } from "../tools/tasks.js";
import { registerDecisionTools } from "../tools/decisions.js";
import { registerScheduleTools } from "../tools/schedules.js";
import type Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { tmpdir } from "node:os";

let db: Database.Database;
let tasks: ReturnType<typeof registerTaskTools>;
let decisions: ReturnType<typeof registerDecisionTools>;
let schedules: ReturnType<typeof registerScheduleTools>;

beforeEach(() => {
  const dir = resolve(tmpdir(), "toban-test-" + Date.now());
  mkdirSync(dir, { recursive: true });
  db = openDb(resolve(dir, "test.db"));
  tasks = registerTaskTools(db);
  decisions = registerDecisionTools(db);
  schedules = registerScheduleTools(db);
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

describe("schedules", () => {
  it("create_schedule returns a schedule with next_due set", () => {
    const result = schedules.create_schedule.handler({
      name: "weekly-competitor-check",
      description: "Check competitor updates",
      interval_days: 7,
      project: "toban-mcp",
    }) as Record<string, unknown>;

    expect(result.id).toBeTruthy();
    expect(result.name).toBe("weekly-competitor-check");
    expect(result.interval_days).toBe(7);
    expect(result.last_run).toBeNull();
    expect(result.next_due).toBeTruthy();
    expect(result.enabled).toBe(1);
    expect(result.project).toBe("toban-mcp");
  });

  it("create_schedule enforces unique name", () => {
    schedules.create_schedule.handler({
      name: "unique-name",
      interval_days: 7,
    });
    expect(() =>
      schedules.create_schedule.handler({
        name: "unique-name",
        interval_days: 14,
      })
    ).toThrow();
  });

  it("list_schedules returns all schedules", () => {
    schedules.create_schedule.handler({
      name: "schedule-a",
      interval_days: 7,
      project: "proj-a",
    });
    schedules.create_schedule.handler({
      name: "schedule-b",
      interval_days: 14,
      project: "proj-b",
    });

    const all = schedules.list_schedules.handler({}) as Record<string, unknown>[];
    expect(all).toHaveLength(2);
  });

  it("list_schedules filters by project", () => {
    schedules.create_schedule.handler({
      name: "proj-a-schedule",
      interval_days: 7,
      project: "proj-a",
    });
    schedules.create_schedule.handler({
      name: "proj-b-schedule",
      interval_days: 14,
      project: "proj-b",
    });

    const filtered = schedules.list_schedules.handler({ project: "proj-a" }) as Record<string, unknown>[];
    expect(filtered).toHaveLength(1);
    expect(filtered[0].name).toBe("proj-a-schedule");
  });

  it("list_schedules with due_only filters by next_due", () => {
    // Create a schedule with interval_days=0 so next_due is approximately now
    schedules.create_schedule.handler({
      name: "due-now",
      interval_days: 0,
    });
    schedules.create_schedule.handler({
      name: "due-later",
      interval_days: 365,
    });

    const dueOnly = schedules.list_schedules.handler({ due_only: true }) as Record<string, unknown>[];
    expect(dueOnly).toHaveLength(1);
    expect(dueOnly[0].name).toBe("due-now");
  });

  it("update_schedule updates fields", () => {
    const created = schedules.create_schedule.handler({
      name: "updatable",
      interval_days: 7,
      description: "original",
    }) as Record<string, unknown>;

    const updated = schedules.update_schedule.handler({
      id: created.id,
      description: "updated description",
      enabled: false,
    }) as Record<string, unknown>;

    expect(updated.description).toBe("updated description");
    expect(updated.enabled).toBe(0);
  });

  it("update_schedule recalculates next_due when last_run is set", () => {
    const created = schedules.create_schedule.handler({
      name: "recalc-test",
      interval_days: 7,
    }) as Record<string, unknown>;

    const lastRun = "2026-04-01T00:00:00";
    const updated = schedules.update_schedule.handler({
      id: created.id,
      last_run: lastRun,
    }) as Record<string, unknown>;

    expect(updated.last_run).toBe(lastRun);
    expect(updated.next_due).toBe("2026-04-08 00:00:00");
  });

  it("update_schedule recalculates next_due when interval_days changes with existing last_run", () => {
    const created = schedules.create_schedule.handler({
      name: "interval-change-test",
      interval_days: 7,
    }) as Record<string, unknown>;

    // First set last_run
    schedules.update_schedule.handler({
      id: created.id,
      last_run: "2026-04-01T00:00:00",
    });

    // Then change interval_days
    const updated = schedules.update_schedule.handler({
      id: created.id,
      interval_days: 14,
    }) as Record<string, unknown>;

    expect(updated.interval_days).toBe(14);
    expect(updated.next_due).toBe("2026-04-15 00:00:00");
  });

  it("update_schedule returns error for non-existent id", () => {
    const result = schedules.update_schedule.handler({
      id: "nonexistent",
      description: "test",
    }) as Record<string, unknown>;

    expect(result.error).toMatch(/not found/i);
  });

  it("update_schedule returns error when no valid fields provided", () => {
    const result = schedules.update_schedule.handler({
      id: "any-id",
    }) as Record<string, unknown>;

    expect(result.error).toMatch(/no valid fields/i);
  });

  it("delete_schedule removes the schedule", () => {
    const created = schedules.create_schedule.handler({
      name: "to-delete",
      interval_days: 7,
    }) as Record<string, unknown>;

    const deleteResult = schedules.delete_schedule.handler({
      id: created.id as string,
    }) as Record<string, unknown>;
    expect(deleteResult.deleted).toBe(created.id);

    const all = schedules.list_schedules.handler({}) as Record<string, unknown>[];
    expect(all).toHaveLength(0);
  });

  it("delete_schedule returns error for non-existent id", () => {
    const result = schedules.delete_schedule.handler({
      id: "nonexistent",
    }) as Record<string, unknown>;

    expect(result.error).toMatch(/not found/i);
  });
});
