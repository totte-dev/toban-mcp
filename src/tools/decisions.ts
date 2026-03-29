import type Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { resolveProject } from "../db.js";

export function registerDecisionTools(db: Database.Database) {
  return {
    record_decision: {
      description: "Record a design decision (ADR-lite). Use when you make a non-obvious choice that future agents should know about.",
      schema: {
        title: z.string().describe("Short title (e.g. 'Use SQLite over Postgres')"),
        context: z.string().describe("What situation or problem led to this decision"),
        decision: z.string().describe("What was decided"),
        reason: z.string().describe("Why this option was chosen over alternatives"),
        tags: z.string().optional().describe("Comma-separated tags (e.g. 'database,architecture')"),
        project: z.string().optional().describe("Project name (default: current directory name)"),
      },
      handler(args: { title: string; context: string; decision: string; reason: string; tags?: string; project?: string }) {
        const id = randomUUID().slice(0, 8);
        const project = args.project ?? resolveProject();
        db.prepare(
          "INSERT INTO decisions (id, project, title, context, decision, reason, tags) VALUES (?, ?, ?, ?, ?, ?, ?)"
        ).run(id, project, args.title, args.context, args.decision, args.reason, args.tags ?? null);
        return { id, project, title: args.title };
      },
    },

    list_decisions: {
      description: "List recent decisions, optionally filtered by project. Use to review past architectural choices.",
      schema: {
        project: z.string().optional().describe("Filter by project"),
        all_projects: z.boolean().optional().describe("Show decisions from all projects"),
        limit: z.number().optional().describe("Max results (default 20)"),
      },
      handler(args: { project?: string; all_projects?: boolean; limit?: number }) {
        let sql = "SELECT * FROM decisions WHERE 1=1";
        const params: unknown[] = [];

        if (!args.all_projects) {
          sql += " AND project = ?";
          params.push(args.project ?? resolveProject());
        }
        sql += " ORDER BY created_at DESC LIMIT ?";
        params.push(args.limit ?? 20);
        return db.prepare(sql).all(...params);
      },
    },

    search_decisions: {
      description: "Search past design decisions by keyword or tag. Use before making architectural choices to check for prior decisions.",
      schema: {
        query: z.string().optional().describe("Search keyword (searches title, context, decision, reason)"),
        tag: z.string().optional().describe("Filter by tag"),
        all_projects: z.boolean().optional().describe("Search across all projects"),
      },
      handler(args: { query?: string; tag?: string; all_projects?: boolean }) {
        let sql = "SELECT * FROM decisions WHERE 1=1";
        const params: unknown[] = [];

        if (!args.all_projects) {
          sql += " AND project = ?";
          params.push(resolveProject());
        }

        if (args.query) {
          const q = `%${args.query}%`;
          sql += " AND (title LIKE ? OR context LIKE ? OR decision LIKE ? OR reason LIKE ?)";
          params.push(q, q, q, q);
        }
        if (args.tag) {
          sql += " AND tags LIKE ?";
          params.push(`%${args.tag}%`);
        }
        sql += " ORDER BY created_at DESC LIMIT 20";
        return db.prepare(sql).all(...params);
      },
    },
  };
}
