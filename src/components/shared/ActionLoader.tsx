"use client";

import { Loader2 } from "lucide-react";

export function ActionLoader({
  label,
  compact = false,
}: {
  label: string;
  compact?: boolean;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`inline-flex items-center gap-2 rounded-md border border-[#047857]/30 bg-[#ECFDF5] text-[#065F46] ${
        compact ? "px-2.5 py-1 text-xs" : "px-3.5 py-1.5 text-sm"
      }`}
    >
      <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" strokeWidth={1.75} />
      <span className="whitespace-nowrap font-medium">{label}</span>
    </div>
  );
}
