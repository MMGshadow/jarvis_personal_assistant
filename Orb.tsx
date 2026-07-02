"use client";

export type OrbState = "idle" | "thinking" | "awaiting" | "speaking";

const LABELS: Record<OrbState, string> = {
  idle: "STANDBY",
  thinking: "PROCESSING",
  awaiting: "AWAITING APPROVAL",
  speaking: "RESPONDING",
};

const COLORS: Record<OrbState, { from: string; to: string; glow: string }> = {
  idle: { from: "#22d3ee", to: "#3b82f6", glow: "rgba(34,211,238,0.55)" },
  thinking: { from: "#8b5cf6", to: "#22d3ee", glow: "rgba(139,92,246,0.65)" },
  awaiting: { from: "#f59e0b", to: "#ef4444", glow: "rgba(245,158,11,0.65)" },
  speaking: { from: "#34d399", to: "#22d3ee", glow: "rgba(52,211,153,0.6)" },
};

export default function Orb({ state }: { state: OrbState }) {
  const c = COLORS[state];
  const active = state !== "idle";

  return (
    <div className="relative flex flex-col items-center justify-center select-none">
      <div className="relative h-44 w-44">
        {/* outer rotating rings */}
        <div
          className="orb-ring absolute inset-0 rounded-full border border-cyan-400/20"
          style={{ boxShadow: `0 0 40px ${c.glow}` }}
        />
        <div className="orb-ring reverse absolute inset-3 rounded-full border border-dashed border-violet-400/25" />
        <div className="absolute inset-6 rounded-full border border-white/5" />

        {/* core */}
        <div
          className={`orb-core absolute inset-8 rounded-full ${active ? "is-active" : ""}`}
          style={{
            background: `radial-gradient(circle at 35% 30%, #ffffff 0%, ${c.from} 35%, ${c.to} 100%)`,
            boxShadow: `0 0 60px ${c.glow}, inset 0 0 30px rgba(255,255,255,0.35)`,
          }}
        >
          <div className="absolute left-6 top-5 h-6 w-10 rounded-full bg-white/40 blur-md" />
        </div>
      </div>

      <div className="mt-6 flex items-center gap-2 text-[11px] font-semibold tracking-[0.35em] text-slate-300">
        {state === "thinking" && (
          <span className="flex gap-1">
            <span className="dot h-1.5 w-1.5 rounded-full bg-violet-400" />
            <span className="dot h-1.5 w-1.5 rounded-full bg-cyan-400" />
            <span className="dot h-1.5 w-1.5 rounded-full bg-violet-400" />
          </span>
        )}
        <span>{LABELS[state]}</span>
      </div>
    </div>
  );
}
