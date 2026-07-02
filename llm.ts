// Unified LLM client for Jarvis.
// Prefers a FREE Google AI Studio Gemini key, then falls back to OpenRouter
// free models, and finally to an offline heuristic so the UI always responds.

export type LlmTurn = {
  role: "user" | "model";
  text: string;
};

export type LlmResult = {
  text: string;
  provider: "gemini" | "openrouter" | "offline";
};

const GEMINI_KEY = process.env.GEMINI_API_KEY?.trim();
const OPENROUTER_KEY = process.env.OPENROUTER_API_KEY?.trim();
const MODEL = process.env.JARVIS_MODEL?.trim() || "gemini-2.0-flash";

export function llmConfigured(): boolean {
  return Boolean(GEMINI_KEY || OPENROUTER_KEY);
}

export function activeProvider(): string {
  if (GEMINI_KEY) return "gemini";
  if (OPENROUTER_KEY) return "openrouter";
  return "offline";
}

async function callGemini(system: string, history: LlmTurn[]): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${GEMINI_KEY}`;
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: history.map((t) => ({
      role: t.role,
      parts: [{ text: t.text }],
    })),
    generationConfig: {
      temperature: 0.6,
      maxOutputTokens: 2048,
    },
  };

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`Gemini error ${res.status}: ${detail.slice(0, 300)}`);
  }

  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const text = data.candidates?.[0]?.content?.parts
    ?.map((p) => p.text ?? "")
    .join("")
    .trim();
  return text || "(No response generated.)";
}

async function callOpenRouter(
  system: string,
  history: LlmTurn[]
): Promise<string> {
  const model = MODEL.startsWith("gemini")
    ? "google/gemini-2.0-flash-exp:free"
    : MODEL;
  const messages = [
    { role: "system", content: system },
    ...history.map((t) => ({
      role: t.role === "model" ? "assistant" : "user",
      content: t.text,
    })),
  ];

  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${OPENROUTER_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ model, messages, temperature: 0.6 }),
  });

  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`OpenRouter error ${res.status}: ${detail.slice(0, 300)}`);
  }

  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  return data.choices?.[0]?.message?.content?.trim() || "(No response.)";
}

function offlineReply(system: string, history: LlmTurn[]): string {
  const last = [...history].reverse().find((t) => t.role === "user");
  const q = last?.text ?? "";
  return [
    "⚙️ Jarvis is running in **offline mode** because no AI API key is configured.",
    "",
    "To bring me fully online, add a free key to your `.env` file:",
    "",
    "```",
    "GEMINI_API_KEY=your_key_from_https://aistudio.google.com/app/apikey",
    "```",
    "",
    q
      ? `You said: "${q.slice(0, 200)}". Once a key is present I can reason, browse, read files, and (with your on-screen approval) run shell commands.`
      : "Ask me anything once a key is present.",
  ].join("\n");
}

export async function callLlm(
  system: string,
  history: LlmTurn[]
): Promise<LlmResult> {
  if (GEMINI_KEY) {
    try {
      return { text: await callGemini(system, history), provider: "gemini" };
    } catch (err) {
      if (OPENROUTER_KEY) {
        return {
          text: await callOpenRouter(system, history),
          provider: "openrouter",
        };
      }
      return {
        text: `⚠️ Gemini request failed: ${(err as Error).message}`,
        provider: "offline",
      };
    }
  }

  if (OPENROUTER_KEY) {
    try {
      return {
        text: await callOpenRouter(system, history),
        provider: "openrouter",
      };
    } catch (err) {
      return {
        text: `⚠️ OpenRouter request failed: ${(err as Error).message}`,
        provider: "offline",
      };
    }
  }

  return { text: offlineReply(system, history), provider: "offline" };
}
