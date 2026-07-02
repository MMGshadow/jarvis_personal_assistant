"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Orb, { type OrbState } from "@/components/Orb";
import Markdown from "@/components/Markdown";
import PermissionModal, {
  type PendingCommand,
} from "@/components/PermissionModal";

type ChatMessage = {
  id: number;
  role: string;
  content: string;
};

type Conversation = {
  id: number;
  title: string;
  updatedAt: string;
};

type Activity = { tool: string; input: string; output: string };

type AgentResponse = {
  conversationId: number;
  type: "final" | "permission";
  text?: string;
  command?: string;
  rationale?: string;
  provider?: string;
  activity?: Activity[];
};

const TOOL_META: Record<string, { icon: string; label: string }> = {
  web_search: { icon: "🌐", label: "Web search" },
  read_file: { icon: "📄", label: "Read file" },
  list_directory: { icon: "📁", label: "List directory" },
  run_shell: { icon: "⌨️", label: "Shell" },
};

const SUGGESTIONS = [
  "List the files in the current directory",
  "Search the web for the latest on the James Webb telescope",
  "Read package.json and summarize the dependencies",
  "Show me system uptime (you'll need to run a command)",
];

export default function Dashboard() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationId, setConversationId] = useState<number | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [orb, setOrb] = useState<OrbState>("idle");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<PendingCommand | null>(null);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [status, setStatus] = useState<{ online: boolean; provider: string; model: string } | null>(
    null
  );
  const scrollRef = useRef<HTMLDivElement>(null);

  const loadConversations = useCallback(async () => {
    const res = await fetch("/api/conversations");
    const data = await res.json();
    setConversations(data.conversations ?? []);
  }, []);

  const loadMessages = useCallback(async (id: number) => {
    const res = await fetch(`/api/conversations/${id}/messages`);
    const data = await res.json();
    setMessages(data.messages ?? []);
  }, []);

  useEffect(() => {
    loadConversations();
    fetch("/api/status")
      .then((r) => r.json())
      .then(setStatus)
      .catch(() => setStatus({ online: false, provider: "offline", model: "" }));
  }, [loadConversations]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, orb]);

  function newSession() {
    setConversationId(null);
    setMessages([]);
    setActivity([]);
    setPending(null);
    setOrb("idle");
  }

  async function selectSession(id: number) {
    setConversationId(id);
    setActivity([]);
    setPending(null);
    await loadMessages(id);
  }

  function handleResult(data: AgentResponse) {
    setConversationId(data.conversationId);
    if (data.activity?.length) {
      setActivity((prev) => [...prev, ...data.activity!]);
    }
    if (data.type === "permission" && data.command) {
      setPending({ command: data.command, rationale: data.rationale ?? "" });
      setOrb("awaiting");
      return true; // still pending
    }
    return false;
  }

  async function afterFinal(id: number) {
    await loadMessages(id);
    await loadConversations();
    setOrb("speaking");
    setTimeout(() => setOrb("idle"), 1200);
  }

  async function send(text: string) {
    const content = text.trim();
    if (!content || busy) return;
    setInput("");
    setBusy(true);
    setOrb("thinking");

    // optimistic user bubble
    setMessages((prev) => [
      ...prev,
      { id: Date.now(), role: "user", content },
    ]);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId, message: content }),
      });
      const data: AgentResponse = await res.json();
      const stillPending = handleResult(data);
      if (!stillPending) await afterFinal(data.conversationId);
    } catch {
      setOrb("idle");
    } finally {
      setBusy(false);
    }
  }

  async function resolvePermission(approved: boolean) {
    if (!pending || conversationId == null) return;
    setBusy(true);
    setOrb("thinking");
    const command = pending.command;
    setPending(null);
    try {
      const res = await fetch("/api/chat/resume", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId, command, approved }),
      });
      const data: AgentResponse = await res.json();
      const stillPending = handleResult(data);
      if (!stillPending) await afterFinal(data.conversationId);
    } catch {
      setOrb("idle");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative flex h-screen overflow-hidden">
      <div className="jarvis-grid pointer-events-none absolute inset-0" />

      {/* Sidebar */}
      <aside className="relative z-10 hidden w-64 flex-col border-r border-slate-800/60 bg-slate-950/40 backdrop-blur md:flex">
        <div className="flex items-center gap-3 px-5 py-5">
          <div className="grid h-9 w-9 place-items-center rounded-lg bg-gradient-to-br from-cyan-400 to-violet-500 text-sm font-black text-black">
            J
          </div>
          <div>
            <p className="text-sm font-bold tracking-[0.3em] text-white">JARVIS</p>
            <p className="text-[10px] tracking-widest text-slate-500">OPS ASSISTANT</p>
          </div>
        </div>

        <div className="px-4">
          <button
            onClick={newSession}
            className="w-full rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-sm font-medium text-cyan-300 transition hover:bg-cyan-500/20"
          >
            + New session
          </button>
        </div>

        <div className="thin-scroll mt-4 flex-1 overflow-y-auto px-3">
          <p className="px-2 pb-2 text-[10px] uppercase tracking-widest text-slate-600">
            Sessions
          </p>
          {conversations.length === 0 && (
            <p className="px-2 text-xs text-slate-600">No sessions yet.</p>
          )}
          {conversations.map((c) => (
            <button
              key={c.id}
              onClick={() => selectSession(c.id)}
              className={`mb-1 w-full truncate rounded-lg px-3 py-2 text-left text-xs transition ${
                c.id === conversationId
                  ? "bg-slate-800 text-white"
                  : "text-slate-400 hover:bg-slate-800/50"
              }`}
            >
              {c.title}
            </button>
          ))}
        </div>

        <div className="border-t border-slate-800/60 px-5 py-4 text-[11px]">
          <div className="flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full ${
                status?.online ? "bg-emerald-400" : "bg-amber-400"
              }`}
            />
            <span className="text-slate-400">
              {status?.online ? "AI online" : "Offline mode"}
            </span>
          </div>
          <p className="mt-1 text-slate-600">
            {status?.provider ?? "…"} · {status?.model || "no model"}
          </p>
        </div>
      </aside>

      {/* Main */}
      <main className="relative z-10 flex flex-1 flex-col">
        {/* Hero orb */}
        <div className="flex flex-col items-center border-b border-slate-800/40 px-6 pb-4 pt-6">
          <Orb state={orb} />
        </div>

        {/* Transcript */}
        <div ref={scrollRef} className="thin-scroll flex-1 overflow-y-auto px-4 py-6">
          <div className="mx-auto max-w-3xl space-y-4">
            {messages.length === 0 && (
              <div className="mx-auto max-w-xl pt-6 text-center">
                <h1 className="bg-gradient-to-r from-cyan-300 to-violet-300 bg-clip-text text-2xl font-bold text-transparent">
                  Good day. I am Jarvis.
                </h1>
                <p className="mt-2 text-sm text-slate-400">
                  I can reason, search the web, read your files, and run shell
                  commands — but only with your on-screen approval.
                </p>
                <div className="mt-6 grid gap-2 sm:grid-cols-2">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      onClick={() => send(s)}
                      className="rounded-xl border border-slate-800 bg-slate-900/40 px-4 py-3 text-left text-xs text-slate-300 transition hover:border-cyan-500/40 hover:bg-slate-900"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 ${
                    m.role === "user"
                      ? "bg-gradient-to-br from-cyan-500/20 to-blue-500/20 text-slate-100 ring-1 ring-cyan-400/20"
                      : "bg-slate-900/70 text-slate-200 ring-1 ring-slate-700/50"
                  }`}
                >
                  {m.role === "assistant" && (
                    <p className="mb-1 text-[10px] font-semibold tracking-widest text-cyan-400">
                      JARVIS
                    </p>
                  )}
                  <Markdown text={m.content} />
                </div>
              </div>
            ))}

            {busy && orb === "thinking" && (
              <div className="flex justify-start">
                <div className="rounded-2xl bg-slate-900/70 px-4 py-3 ring-1 ring-slate-700/50">
                  <span className="flex gap-1">
                    <span className="dot h-2 w-2 rounded-full bg-cyan-400" />
                    <span className="dot h-2 w-2 rounded-full bg-violet-400" />
                    <span className="dot h-2 w-2 rounded-full bg-cyan-400" />
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Input */}
        <div className="border-t border-slate-800/60 bg-slate-950/50 px-4 py-4 backdrop-blur">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
            className="mx-auto flex max-w-3xl items-end gap-3"
          >
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send(input);
                }
              }}
              rows={1}
              placeholder="Give Jarvis a task…"
              className="max-h-40 flex-1 resize-none rounded-xl border border-slate-700/70 bg-slate-900/60 px-4 py-3 text-sm text-slate-100 outline-none placeholder:text-slate-600 focus:border-cyan-500/50"
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              className="rounded-xl bg-gradient-to-r from-cyan-500 to-violet-500 px-5 py-3 text-sm font-semibold text-black shadow-lg transition hover:brightness-110 disabled:opacity-40"
            >
              Send
            </button>
          </form>
        </div>
      </main>

      {/* Right rail: tool activity */}
      <aside className="relative z-10 hidden w-72 flex-col border-l border-slate-800/60 bg-slate-950/40 backdrop-blur lg:flex">
        <p className="px-5 py-5 text-[10px] uppercase tracking-widest text-slate-600">
          Tool activity
        </p>
        <div className="thin-scroll flex-1 space-y-3 overflow-y-auto px-4 pb-6">
          {activity.length === 0 && (
            <p className="px-1 text-xs text-slate-600">
              Tool calls (web, files, shell) will appear here in real time.
            </p>
          )}
          {activity.map((a, i) => {
            const meta = TOOL_META[a.tool] ?? { icon: "🔧", label: a.tool };
            return (
              <div
                key={i}
                className="rounded-xl border border-slate-800 bg-slate-900/50 p-3"
              >
                <p className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                  <span>{meta.icon}</span>
                  {meta.label}
                </p>
                {a.input && (
                  <p className="mt-1 truncate text-[11px] text-cyan-300">{a.input}</p>
                )}
                <p className="mt-1 line-clamp-4 whitespace-pre-wrap text-[11px] text-slate-500">
                  {a.output}
                </p>
              </div>
            );
          })}
        </div>
      </aside>

      {pending && (
        <PermissionModal
          pending={pending}
          busy={busy}
          onApprove={() => resolvePermission(true)}
          onDeny={() => resolvePermission(false)}
        />
      )}
    </div>
  );
}
