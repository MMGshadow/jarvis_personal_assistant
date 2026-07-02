"use client";

export type PendingCommand = {
  command: string;
  rationale: string;
};

export default function PermissionModal({
  pending,
  busy,
  onApprove,
  onDeny,
}: {
  pending: PendingCommand;
  busy: boolean;
  onApprove: () => void;
  onDeny: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-amber-400/30 bg-slate-950/95 shadow-[0_0_60px_rgba(245,158,11,0.25)]">
        <div className="flex items-center gap-3 border-b border-amber-400/20 bg-amber-400/5 px-6 py-4">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-amber-400/15 text-lg">
            ⚠️
          </span>
          <div>
            <h3 className="text-sm font-semibold tracking-wide text-amber-300">
              PERMISSION REQUIRED
            </h3>
            <p className="text-xs text-slate-400">
              Jarvis wants to run a shell command on your machine.
            </p>
          </div>
        </div>

        <div className="space-y-4 px-6 py-5">
          {pending.rationale && (
            <p className="text-sm text-slate-300">{pending.rationale}</p>
          )}
          <div>
            <p className="mb-1 text-[11px] uppercase tracking-widest text-slate-500">
              Command
            </p>
            <pre className="overflow-x-auto rounded-lg border border-slate-700/60 bg-black/60 px-4 py-3 text-sm text-cyan-300">
              <code>{pending.command}</code>
            </pre>
          </div>
          <p className="text-xs text-slate-500">
            Only approve commands you understand. This will execute in the app
            workspace and its output will be shared with the assistant.
          </p>
        </div>

        <div className="flex justify-end gap-3 border-t border-slate-800 bg-slate-900/50 px-6 py-4">
          <button
            onClick={onDeny}
            disabled={busy}
            className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 transition hover:bg-slate-800 disabled:opacity-50"
          >
            Deny
          </button>
          <button
            onClick={onApprove}
            disabled={busy}
            className="rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 px-5 py-2 text-sm font-semibold text-black shadow-lg transition hover:brightness-110 disabled:opacity-50"
          >
            {busy ? "Running…" : "Approve & Run"}
          </button>
        </div>
      </div>
    </div>
  );
}
