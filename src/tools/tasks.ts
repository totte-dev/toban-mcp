import type Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { resolveProject } from "../db.js";

const VALID_STATUSES = ["todo", "in_progress", "review", "done", "cancelled"] as const;
const VALID_PRIORITIES = ["p0", "p1", "p2", "p3"] as const;

export function registerTaskTools(db: Database.Database) {
  return {
    create_task: {
      description: "Create a new task in the backlog",
      schema: {
        title: z.string().describe("Task title"),
        description: z.string().optional().describe("Detailed description of what needs to be done"),
        priority: z.enum(VALID_PRIORITIES).optional().describe("Priority (p0=critical, p1=high, p2=medium, p3=low)"),
        story_points: z.number().optional().describe("Estimated effort (1=trivial, 2=small, 3=medium, 5=large, 8=very large)"),
        labels: z.string().optional().describe("Comma-separated labels (e.g. 'feature,api')"),
        project: z.string().optional().describe("Project name (default: current directory name)"),
      },
      handler(args: { title: string; description?: string; priority?: string; story_points?: number; labels?: string; project?: string }) {
        const id = randomUUID().slice(0, 8);
        const project = args.project ?? resolveProject();
        db.prepare(
          "INSERT INTO tasks (id, project, title, description, priority, story_points, labels) VALUES (?, ?, ?, ?, ?, ?, ?)"
        ).run(id, project, args.title, args.description ?? null, args.priority ?? "p2", args.story_points ?? 2, args.labels ?? null);
        return { id, project, title: args.title, status: "todo" };
      },
    },

    list_tasks: {
      description: "List tasks filtered by status and/or priority",
      schema: {
        status: z.enum(VALID_STATUSES).optional().describe("Filter by status"),
        priority: z.enum(VALID_PRIORITIES).optional().describe("Filter by priority"),
        project: z.string().optional().describe("Project name (default: current directory name)"),
        all_projects: z.boolean().optional().describe("Show tasks from all projects"),
        label: z.string().optional().describe("Filter by label"),
        limit: z.number().optional().describe("Max results (default 20)"),
      },
      handler(args: { status?: string; priority?: string; project?: string; all_projects?: boolean; label?: string; limit?: number }) {
        let sql = "SELECT * FROM tasks WHERE 1=1";
        const params: unknown[] = [];

        if (!args.all_projects) {
          sql += " AND project = ?";
          params.push(args.project ?? resolveProject());
        }
        if (args.status) { sql += " AND status = ?"; params.push(args.status); }
        if (args.priority) { sql += " AND priority = ?"; params.push(args.priority); }
        if (args.label) { sql += " AND labels LIKE ?"; params.push(`%${args.label}%`); }
        sql += " ORDER BY CASE priority WHEN 'p0' THEN 0 WHEN 'p1' THEN 1 WHEN 'p2' THEN 2 WHEN 'p3' THEN 3 END, created_at DESC";
        sql += " LIMIT ?";
        params.push(args.limit ?? 20);

        return db.prepare(sql).all(...params);
      },
    },

    update_task: {
      description: "Update a task's status, priority, or other fields",
      schema: {
        id: z.string().describe("Task ID"),
        status: z.enum(VALID_STATUSES).optional(),
        priority: z.enum(VALID_PRIORITIES).optional(),
        title: z.string().optional(),
        description: z.string().optional(),
        commit_hash: z.string().optional().describe("Commit hash of completed work"),
        labels: z.string().optional().describe("Comma-separated labels (e.g. 'feature,api')"),
        review_verdict: z.enum(["APPROVE", "NEEDS_CHANGES"]).optional(),
        review_comment: z.string().optional(),
      },
      handler(args: Record<string, unknown>) {
        const { id, ...fields } = args;
        const allowed = ["status", "priority", "title", "description", "commit_hash", "labels", "review_verdict", "review_comment"];
        const sets: string[] = [];
        const values: unknown[] = [];

        for (const [key, value] of Object.entries(fields)) {
          if (allowed.includes(key) && value !== undefined) {
            sets.push(`${key} = ?`);
            values.push(value);
          }
        }
        if (sets.length === 0) return { error: "No valid fields to update" };

        const existing = db.prepare("SELECT id FROM tasks WHERE id = ?").get(id);
        if (!existing) return { error: `Task not found: ${id}` };

        sets.push("updated_at = datetime('now')");
        values.push(id);
        db.prepare(`UPDATE tasks SET ${sets.join(", ")} WHERE id = ?`).run(...values);
        return db.prepare("SELECT * FROM tasks WHERE id = ?").get(id);
      },
    },

    search_tasks: {
      description: "Search tasks by keyword in title or description",
      schema: {
        query: z.string().describe("Search keyword"),
        project: z.string().optional().describe("Project name (default: current directory name)"),
        include_done: z.boolean().optional().describe("Include done/cancelled tasks (default false)"),
        all_projects: z.boolean().optional().describe("Search across all projects"),
      },
      handler(args: { query: string; project?: string; include_done?: boolean; all_projects?: boolean }) {
        const q = `%${args.query}%`;
        let sql = "SELECT * FROM tasks WHERE (title LIKE ? OR description LIKE ?)";
        const params: unknown[] = [q, q];

        if (!args.all_projects) {
          sql += " AND project = ?";
          params.push(args.project ?? resolveProject());
        }
        if (!args.include_done) {
          sql += " AND status NOT IN ('done', 'cancelled')";
        }
        sql += " ORDER BY created_at DESC LIMIT 20";
        return db.prepare(sql).all(...params);
      },
    },
  };
}
