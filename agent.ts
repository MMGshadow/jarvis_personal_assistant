import { db } from "@/db";
import { messages, conversations } from "@/db/schema";
import { eq, asc } from "drizzle-orm";
import { callLlm, type LlmTurn, activeProvider } from "@/lib/llm";
import { readLocalFile, listDirectory, webSearch } from "@/lib/tools";

const MAX_STEPS = 6;

const SYSTEM_PROMPT = `You are JARVIS, an autonomous AI operations assistant with a calm, precise, slightly witty personality (think of a helpful mission-control AI).

You can use TOOLS. To call a tool, respond with ONLY a single JSON object inside a \`\`\`json code fence and nothing else:

\`\`\`json
{"tool": "TOOL_NAME", "args": { ... }}
\`\`\`

Available tools:
- web_search       args: { "query": string }        -> search the public web for current info
- read_file        args: { "path": string }         -> read a text file in the workspace
- list_directory   args: { "path": string }         -> list files in a workspace directory
- run_shell        args: { "command": string }      -> run a shell command on the user's machine

CRITICAL RULES:
1. run_shell requires the user's on-screen approval. Only request it when truly needed, keep commands minimal and safe, and explain what it does first in a normal message on the turn BEFORE requesting it, OR briefly in the same reasoning.
2. Use at most one tool per response. After a tool result comes back, decide the next step.
3. When you have enough information, reply with a normal, well-formatted final answer (markdown allowed). Do NOT wrap final answers in JSON.
4. Never fabricate tool output. Never claim you ran a command you did not run.
5. Be concise and useful.`;

type ParsedTool = {
  tool: string;
  args: Record<string, unknown>;
};

function parseToolCall(text: string): ParsedTool | null {
  // Try fenced ```json ... ``` first.
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fence ? fence[1] : text;
  // Find the first {...} block.
  const braceMatch = candidate.match(/\{[\s\S]*\}/);
  if (!braceMatch) return null;
  try {
    const obj = JSON.parse(braceMatch[0]);
    if (obj && typeof obj.tool === "string") {
      return { tool: obj.tool, args: (obj.args ?? {}) as Record<string, unknown> };
    }
  } catch {
    return null;
  }
  return null;
}

async function loadHistory(conversationId: number): Promise<LlmTurn[]> {
  const rows = await db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(asc(messages.id));

  const turns: LlmTurn[] = [];
  for (const m of rows) {
    if (m.role === "user") turns.push({ role: "user", text: m.content });
    else if (m.role === "assistant") turns.push({ role: "model", text: m.content });
    else if (m.role === "tool_call") turns.push({ role: "model", text: m.content });
    else if (m.role === "tool_result")
      turns.push({
        role: "user",
        text: `TOOL RESULT (${m.toolName ?? "tool"}):\n${m.content}`,
      });
  }
  return turns;
}

async function saveMessage(
  conversationId: number,
  role: string,
  content: string,
  toolName?: string
) {
  await db.insert(messages).values({ conversationId, role, content, toolName });
  await db
    .update(conversations)
    .set({ updatedAt: new Date() })
    .where(eq(conversations.id, conversationId));
}

export type AgentActivity = {
  tool: string;
  input: string;
  output: string;
};

export type AgentResult =
  | { type: "final"; text: string; provider: string; activity: AgentActivity[] }
  | {
      type: "permission";
      command: string;
      rationale: string;
      provider: string;
      activity: AgentActivity[];
    };

// Runs the reasoning loop for the current conversation state.
// Assumes the latest user (or tool_result) message is already saved.
export async function runAgent(conversationId: number): Promise<AgentResult> {
  const activity: AgentActivity[] = [];

  for (let step = 0; step < MAX_STEPS; step++) {
    const history = await loadHistory(conversationId);
    const { text, provider } = await callLlm(SYSTEM_PROMPT, history);

    const toolCall = parseToolCall(text);

    if (!toolCall) {
      await saveMessage(conversationId, "assistant", text);
      return { type: "final", text, provider, activity };
    }

    // Record the raw tool-call reasoning (hidden from the UI transcript).
    await saveMessage(conversationId, "tool_call", text, toolCall.tool);

    if (toolCall.tool === "run_shell") {
      const command = String(toolCall.args.command ?? "").trim();
      if (!command) {
        await saveMessage(
          conversationId,
          "tool_result",
          "No command was provided.",
          "run_shell"
        );
        continue;
      }
      return {
        type: "permission",
        command,
        rationale: text.replace(/```[\s\S]*```/g, "").trim(),
        provider: activeProvider(),
        activity,
      };
    }

    let result: { ok: boolean; output: string };
    let input = "";

    if (toolCall.tool === "web_search") {
      input = String(toolCall.args.query ?? "");
      result = await webSearch(input);
    } else if (toolCall.tool === "read_file") {
      input = String(toolCall.args.path ?? "");
      result = await readLocalFile(input);
    } else if (toolCall.tool === "list_directory") {
      input = String(toolCall.args.path ?? ".");
      result = await listDirectory(input);
    } else {
      result = { ok: false, output: `Unknown tool: ${toolCall.tool}` };
    }

    activity.push({ tool: toolCall.tool, input, output: result.output });
    await saveMessage(conversationId, "tool_result", result.output, toolCall.tool);
  }

  // Step budget exhausted — ask the model for a final wrap-up.
  const history = await loadHistory(conversationId);
  const { text, provider } = await callLlm(
    SYSTEM_PROMPT +
      "\n\nYou have reached the tool-step limit. Provide your best final answer now WITHOUT calling any more tools.",
    history
  );
  await saveMessage(conversationId, "assistant", text);
  return { type: "final", text, provider, activity };
}
