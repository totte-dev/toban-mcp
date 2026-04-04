#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { openDb } from "./db.js";
import { registerTaskTools } from "./tools/tasks.js";
import { registerDecisionTools } from "./tools/decisions.js";
import { registerCodebaseTools } from "./tools/codebase.js";
import { registerScheduleTools } from "./tools/schedules.js";

const dbPath = process.env.TOBAN_DB_PATH;
const db = openDb(dbPath);

const server = new McpServer({
  name: "toban",
  version: "0.1.0",
});

// Register all tools
const taskTools = registerTaskTools(db);
const decisionTools = registerDecisionTools(db);
const codebaseTools = registerCodebaseTools();
const scheduleTools = registerScheduleTools(db);

const allTools = { ...taskTools, ...decisionTools, ...codebaseTools, ...scheduleTools };

for (const [name, tool] of Object.entries(allTools)) {
  const { description, schema, handler } = tool;
  server.tool(name, description, schema, async (args: Record<string, unknown>) => {
    try {
      const result = handler(args as never);
      return {
        content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }],
      };
    } catch (err) {
      return {
        content: [{ type: "text" as const, text: `Error: ${err instanceof Error ? err.message : String(err)}` }],
        isError: true,
      };
    }
  });
}

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch(console.error);
