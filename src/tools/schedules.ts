import type Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import { z } from "zod";

export function registerScheduleTools(db: Database.Database) {
  return {
    list_schedules: {
      description:
        "List research schedules. Use due_only=true to see only schedules that are due for execution.",
      schema: {
        due_only: z
          .boolean()
          .optional()
          .describe("If true, only return schedules where next_due <= now"),
        project: z
          .string()
          .optional()
          .describe("Filter by project name"),
      },
      handler(args: { due_only?: boolean; project?: string }) {
        let sql = "SELECT * FROM research_schedules WHERE 1=1";
        const params: unknown[] = [];

        if (args.due_only) {
          sql += " AND enabled = 1 AND next_due <= datetime('now')";
        }
        if (args.project) {
          sql += " AND project = ?";
          params.push(args.project);
        }
        sql += " ORDER BY next_due ASC";
        return db.prepare(sql).all(...params);
      },
    },

    create_schedule: {
      description:
        "Create a new research schedule for periodic automated research.",
      schema: {
        name: z.string().describe("Unique schedule name"),
        description: z
          .string()
          .optional()
          .describe("What this schedule researches"),
        interval_days: z
          .number()
          .describe("How often to run (in days)"),
        output_path: z
          .string()
          .optional()
          .describe("File path where research output should be saved"),
        prompt_template: z
          .string()
          .optional()
          .describe("Prompt template for the research agent"),
        project: z
          .string()
          .optional()
          .describe("Associated project name"),
      },
      handler(args: {
        name: string;
        description?: string;
        interval_days: number;
        output_path?: string;
        prompt_template?: string;
        project?: string;
      }) {
        const id = randomUUID().slice(0, 8);
        const nextDue = `datetime('now', '+${args.interval_days} days')`;

        db.prepare(
          `INSERT INTO research_schedules (id, name, description, interval_days, last_run, next_due, output_path, prompt_template, project)
           VALUES (?, ?, ?, ?, NULL, ${nextDue}, ?, ?, ?)`
        ).run(
          id,
          args.name,
          args.description ?? null,
          args.interval_days,
          args.output_path ?? null,
          args.prompt_template ?? null,
          args.project ?? null
        );

        const created = db
          .prepare("SELECT * FROM research_schedules WHERE id = ?")
          .get(id);
        return created;
      },
    },

    update_schedule: {
      description:
        "Update a research schedule. When last_run is updated, next_due is automatically recalculated.",
      schema: {
        id: z.string().describe("Schedule ID"),
        last_run: z
          .string()
          .optional()
          .describe(
            "ISO datetime of last execution (triggers next_due recalculation)"
          ),
        interval_days: z
          .number()
          .optional()
          .describe("Updated interval in days"),
        enabled: z
          .boolean()
          .optional()
          .describe("Enable or disable the schedule"),
        description: z.string().optional(),
        output_path: z.string().optional(),
        prompt_template: z.string().optional(),
      },
      handler(args: Record<string, unknown>) {
        const { id, ...fields } = args;
        const allowed = [
          "last_run",
          "interval_days",
          "enabled",
          "description",
          "output_path",
          "prompt_template",
        ];
        const sets: string[] = [];
        const values: unknown[] = [];

        for (const [key, value] of Object.entries(fields)) {
          if (allowed.includes(key) && value !== undefined) {
            if (key === "enabled") {
              sets.push(`${key} = ?`);
              values.push(value ? 1 : 0);
            } else {
              sets.push(`${key} = ?`);
              values.push(value);
            }
          }
        }
        if (sets.length === 0) return { error: "No valid fields to update" };

        const existing = db
          .prepare("SELECT * FROM research_schedules WHERE id = ?")
          .get(id) as Record<string, unknown> | undefined;
        if (!existing) return { error: `Schedule not found: ${id}` };

        // Recalculate next_due when last_run is updated
        const newLastRun = fields.last_run as string | undefined;
        const newIntervalDays = fields.interval_days as number | undefined;

        if (newLastRun !== undefined) {
          const interval =
            newIntervalDays ?? (existing.interval_days as number);
          sets.push("next_due = datetime(?, ?)");
          values.push(newLastRun, `+${interval} days`);
        } else if (
          newIntervalDays !== undefined &&
          existing.last_run !== null
        ) {
          // interval_days changed but last_run not provided: recalculate from existing last_run
          sets.push("next_due = datetime(?, ?)");
          values.push(existing.last_run, `+${newIntervalDays} days`);
        }

        sets.push("updated_at = datetime('now')");
        values.push(id);
        db.prepare(
          `UPDATE research_schedules SET ${sets.join(", ")} WHERE id = ?`
        ).run(...values);
        return db
          .prepare("SELECT * FROM research_schedules WHERE id = ?")
          .get(id);
      },
    },

    delete_schedule: {
      description: "Delete a research schedule.",
      schema: {
        id: z.string().describe("Schedule ID to delete"),
      },
      handler(args: { id: string }) {
        const existing = db
          .prepare("SELECT id FROM research_schedules WHERE id = ?")
          .get(args.id);
        if (!existing) return { error: `Schedule not found: ${args.id}` };

        db.prepare("DELETE FROM research_schedules WHERE id = ?").run(args.id);
        return { deleted: args.id };
      },
    },
  };
}
