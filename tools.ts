// Jarvis tool implementations. These run server-side (Node runtime).
import { promises as fs } from "fs";
import path from "path";
import { exec } from "child_process";

const WORKSPACE_ROOT = process.cwd();
const MAX_FILE_BYTES = 60_000;
const MAX_OUTPUT_CHARS = 8_000;

export type ToolResult = {
  ok: boolean;
  output: string;
};

// Prevent path traversal outside the workspace for read operations.
function safeResolve(target: string): string | null {
  const resolved = path.resolve(WORKSPACE_ROOT, target);
  if (resolved !== WORKSPACE_ROOT && !resolved.startsWith(WORKSPACE_ROOT + path.sep)) {
    return null;
  }
  return resolved;
}

export async function readLocalFile(target: string): Promise<ToolResult> {
  const resolved = safeResolve(target);
  if (!resolved) {
    return { ok: false, output: `Access denied: "${target}" is outside the workspace.` };
  }
  try {
    const stat = await fs.stat(resolved);
    if (stat.isDirectory()) {
      return { ok: false, output: `"${target}" is a directory. Use list_directory instead.` };
    }
    if (stat.size > MAX_FILE_BYTES) {
      return {
        ok: false,
        output: `File is too large (${stat.size} bytes). Limit is ${MAX_FILE_BYTES} bytes.`,
      };
    }
    const content = await fs.readFile(resolved, "utf8");
    return { ok: true, output: content.slice(0, MAX_FILE_BYTES) };
  } catch (err) {
    return { ok: false, output: `Could not read "${target}": ${(err as Error).message}` };
  }
}

export async function listDirectory(target: string): Promise<ToolResult> {
  const resolved = safeResolve(target || ".");
  if (!resolved) {
    return { ok: false, output: `Access denied: "${target}" is outside the workspace.` };
  }
  try {
    const entries = await fs.readdir(resolved, { withFileTypes: true });
    const lines = entries
      .filter((e) => !e.name.startsWith(".git"))
      .map((e) => (e.isDirectory() ? `📁 ${e.name}/` : `📄 ${e.name}`))
      .sort();
    const rel = path.relative(WORKSPACE_ROOT, resolved) || ".";
    return { ok: true, output: `Contents of ${rel}:\n${lines.join("\n") || "(empty)"}` };
  } catch (err) {
    return { ok: false, output: `Could not list "${target}": ${(err as Error).message}` };
  }
}

export async function webSearch(query: string): Promise<ToolResult> {
  try {
    // DuckDuckGo Instant Answer API — free, no key required.
    const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(
      query
    )}&format=json&no_html=1&skip_disambig=1`;
    const res = await fetch(url, {
      headers: { "User-Agent": "JarvisAgent/1.0" },
    });
    if (!res.ok) {
      return { ok: false, output: `Search failed with status ${res.status}.` };
    }
    const data = (await res.json()) as {
      AbstractText?: string;
      AbstractURL?: string;
      Heading?: string;
      RelatedTopics?: { Text?: string; FirstURL?: string }[];
    };

    const parts: string[] = [];
    if (data.AbstractText) {
      parts.push(`${data.Heading ?? query}: ${data.AbstractText}`);
      if (data.AbstractURL) parts.push(`Source: ${data.AbstractURL}`);
    }
    const related = (data.RelatedTopics ?? [])
      .filter((t) => t.Text)
      .slice(0, 6)
      .map((t) => `• ${t.Text}${t.FirstURL ? ` (${t.FirstURL})` : ""}`);
    if (related.length) {
      parts.push("Related:");
      parts.push(...related);
    }

    if (!parts.length) {
      return {
        ok: true,
        output: `No instant answer found for "${query}". Try a more specific query or a proper name.`,
      };
    }
    return { ok: true, output: parts.join("\n").slice(0, MAX_OUTPUT_CHARS) };
  } catch (err) {
    return { ok: false, output: `Web search error: ${(err as Error).message}` };
  }
}

// Executes a shell command. This is ONLY called after explicit on-screen
// user approval in the API route — never automatically by the model.
export function runShell(command: string): Promise<{
  ok: boolean;
  output: string;
  exitCode: number;
}> {
  return new Promise((resolve) => {
    exec(
      command,
      { cwd: WORKSPACE_ROOT, timeout: 20_000, maxBuffer: 4 * 1024 * 1024 },
      (error, stdout, stderr) => {
        const out = [stdout, stderr].filter(Boolean).join("\n").trim();
        const exitCode = error && typeof error.code === "number" ? error.code : error ? 1 : 0;
        resolve({
          ok: !error,
          output: (out || "(no output)").slice(0, MAX_OUTPUT_CHARS),
          exitCode,
        });
      }
    );
  });
}
