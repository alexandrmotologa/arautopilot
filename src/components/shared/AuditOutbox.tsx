"use client";

import { Send, ShieldCheck, Terminal } from "lucide-react";
import { useWorkspace } from "@/lib/storage/store";

export function AuditOutbox() {
  const { workspace, dispatchOutboxItem, busyLabel } = useWorkspace();

  return (
    <section
      aria-label="Audit trail and notification outbox"
      className="grid grid-cols-1 gap-5 lg:grid-cols-2"
    >
      <div className="rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-5 min-w-0">
        <div className="flex items-center justify-between gap-2 border-b border-[#E7E5E4] pb-3">
          <div className="flex items-center gap-2 min-w-0">
            <Terminal className="h-4 w-4 text-[#047857] shrink-0" strokeWidth={1.75} />
            <h2 className="font-display text-base font-bold text-[#1C1917] truncate">
              Collections Audit Log
            </h2>
          </div>
          <span className="font-mono-tabular text-xs text-[#57534E] whitespace-nowrap shrink-0">
            {workspace.auditLog.length} events
          </span>
        </div>

        <ul
          tabIndex={0}
          aria-label="Collections audit log entries"
          className="mt-3 space-y-2 max-h-64 overflow-y-auto pr-1 focus-visible:outline-2 focus-visible:outline-[#047857] rounded-md"
        >
          {workspace.auditLog.slice(0, 12).map((evt) => (
            <li
              key={evt.id}
              className="rounded-lg border border-[#E7E5E4] bg-[#FCFBF7] px-3 py-2.5 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono-tabular font-semibold text-[#047857]">
                  {evt.action}
                </span>
                <span className="font-mono-tabular text-[#57534E]">
                  {evt.timestamp.replace("T", " ").slice(0, 19)} UTC
                </span>
              </div>
              <p className="mt-1 text-[#1C1917] leading-relaxed">{evt.summary}</p>
              <p className="mt-1 text-[11px] text-[#57534E]">Actor: {evt.actorName}</p>
            </li>
          ))}
        </ul>
      </div>

      <div className="rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-5 min-w-0">
        <div className="flex items-center justify-between gap-2 border-b border-[#E7E5E4] pb-3">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="h-4 w-4 text-[#047857] shrink-0" strokeWidth={1.75} />
            <h2 className="font-display text-base font-bold text-[#1C1917] truncate">
              Finance &amp; Customer Outbox
            </h2>
          </div>
          <span className="font-mono-tabular text-xs text-[#57534E] whitespace-nowrap shrink-0">
            {workspace.outbox.filter((m) => m.deliveryStatus === "queued").length} queued
          </span>
        </div>

        <ul
          tabIndex={0}
          aria-label="Finance and customer outbox entries"
          className="mt-3 space-y-2 max-h-64 overflow-y-auto pr-1 focus-visible:outline-2 focus-visible:outline-[#047857] rounded-md"
        >
          {workspace.outbox.slice(0, 10).map((msg) => (
            <li
              key={msg.id}
              className="rounded-lg border border-[#E7E5E4] bg-[#FCFBF7] px-3 py-2.5 text-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-tabular text-[11px] font-semibold uppercase text-[#047857]">
                      {msg.channel}
                    </span>
                    <span className="text-[#57534E] truncate">{msg.recipient}</span>
                  </div>
                  <p className="mt-1 font-semibold text-[#1C1917]">{msg.subject}</p>
                </div>

                {msg.deliveryStatus === "queued" ? (
                  <button
                    type="button"
                    disabled={Boolean(busyLabel)}
                    onClick={() => void dispatchOutboxItem(msg.id)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#047857] px-2.5 py-1 text-xs font-semibold text-[#FFFFFF] hover:bg-[#065F46] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Send className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                    <span>
                      Dispatch<span className="sr-only"> {msg.subject}</span>
                    </span>
                  </button>
                ) : (
                  <span
                    className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-mono-tabular whitespace-nowrap shrink-0 ${
                      msg.deliveryStatus === "sent"
                        ? "border-[#047857]/35 bg-[#ECFDF5] text-[#065F46]"
                        : "border-[#991B1B]/35 bg-[#FEE2E2] text-[#991B1B]"
                    }`}
                  >
                    {msg.deliveryStatus === "sent" ? "Sent" : "Failed"}
                  </span>
                )}
              </div>
              <p className="mt-1.5 text-[#57534E] leading-relaxed">{msg.bodyPreview}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
