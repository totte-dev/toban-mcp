import { execSync } from "node:child_process";
import { resolve } from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { z } from "zod";

export function registerCodebaseTools() {
  return {
    get_codebase_structure: {
      description: "Get the file structure of the codebase with exported symbols. Use before implementing to understand existing code and avoid re-implementing existing functions.",
      schema: {
        path: z.string().optional().describe("Subdirectory to scan (default: project root)"),
        depth: z.number().optional().describe("Max directory depth (default: 3, max: 10)"),
        include_exports: z.boolean().optional().describe("Include exported symbols from TS/JS files (default: true)"),
      },
      handler(args: { path?: string; depth?: number; include_exports?: boolean }) {
        const basePath = resolve(process.cwd(), args.path || ".");
        const depth = Math.min(Math.max(args.depth || 3, 1), 10);
        const includeExports = args.include_exports !== false;

        if (!existsSync(basePath)) {
          return { error: `Path not found: ${basePath}` };
        }

        let files: string[];
        try {
          const output = execSync("git ls-files --cached --others --exclude-standard", {
            cwd: basePath, encoding: "utf8", timeout: 5000,
          });
          files = output.trim().split("\n").filter(Boolean);
        } catch {
          try {
            const output = execSync(
              `find . -type f -not -path '*/node_modules/*' -not -path '*/.git/*' -not -path '*/dist/*' -maxdepth ${depth}`,
              { cwd: basePath, encoding: "utf8", timeout: 5000 },
            );
            files = output.trim().split("\n").filter(Boolean).map(f => f.replace(/^\.\//, ""));
          } catch {
            return { error: "Could not list files" };
          }
        }

        const filtered = files.filter(f => f.split("/").length <= depth + 1);
        const structure: Array<{ path: string; exports?: string[] }> = [];

        for (const file of filtered) {
          const entry: { path: string; exports?: string[] } = { path: file };

          if (includeExports && /\.(ts|tsx|js|jsx)$/.test(file) && !file.includes("__tests__") && !file.endsWith(".test.ts") && !file.endsWith(".d.ts")) {
            try {
              const fullPath = resolve(basePath, file);
              const raw = readFileSync(fullPath, "utf8");
              const content = raw.split("\n").slice(0, 100).join("\n");
              const exports: string[] = [];
              const patterns = [
                /export\s+(?:async\s+)?function\s+(\w+)/g,
                /export\s+(?:const|let|var)\s+(\w+)/g,
                /export\s+class\s+(\w+)/g,
                /export\s+interface\s+(\w+)/g,
                /export\s+type\s+(\w+)/g,
                /export\s+default\s+(?:function\s+)?(\w+)/g,
              ];
              for (const pattern of patterns) {
                let match;
                while ((match = pattern.exec(content)) !== null) {
                  exports.push(match[1]);
                }
              }
              if (exports.length > 0) entry.exports = exports;
            } catch { /* skip unreadable files */ }
          }
          structure.push(entry);
        }

        return { root: basePath, file_count: structure.length, files: structure };
      },
    },
  };
}
