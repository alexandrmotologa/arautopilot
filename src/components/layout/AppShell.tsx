"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Landmark,
  Menu,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useWorkspace } from "@/lib/storage/store";
import { ActionLoader } from "../shared/ActionLoader";
import { SettingsModal } from "./SettingsModal";

const NAV_ITEMS = [
  { href: "/", label: "Runway & Holds" },
  { href: "/collections", label: "Collections Ledger" },
  { href: "/forecast", label: "Installment Planner" },
  { href: "/policies", label: "Policies & Export" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { busyLabel, persistenceMode, toasts, dismissToast } = useWorkspace();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-[#FCFBF7] text-[#1C1917]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-[#047857] focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-[#FFFFFF] focus:shadow-lg"
      >
        Skip to main content
      </a>
      <header className="no-print sticky top-0 z-30 border-b border-[#E7E5E4] bg-[#FCFBF7]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-[1400px] items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-6 min-w-0">
            <Link
              href="/"
              className="flex items-center gap-2.5 shrink-0 focus-visible:outline-2 focus-visible:outline-[#047857] rounded-md"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#047857] text-[#FCFBF7]">
                <Landmark className="h-4 w-4" strokeWidth={1.75} />
              </span>
              <span className="font-display text-base font-bold tracking-tight text-[#1C1917] whitespace-nowrap">
                ARAutopilot
              </span>
            </Link>

            <nav
              aria-label="Primary navigation"
              className="hidden md:flex items-center gap-1"
            >
              {NAV_ITEMS.map((item) => {
                const active =
                  item.href === "/"
                    ? pathname === "/"
                    : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? "bg-[#047857] text-[#FFFFFF]"
                        : "text-[#57534E] hover:bg-[#F5F2EA] hover:text-[#1C1917]"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {busyLabel && <ActionLoader label={busyLabel} compact />}

            <span className="hidden sm:inline-flex items-center rounded-md border border-[#E7E5E4] bg-[#FFFFFF] px-2.5 py-1 text-xs font-mono-tabular text-[#57534E] whitespace-nowrap shrink-0">
              {persistenceMode === "supabase" ? "Supabase Sync" : "Local Ledger"}
            </span>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#D6D3D1] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#1C1917] hover:bg-[#F5F2EA] focus-visible:outline-2 focus-visible:outline-[#047857] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#047857]" strokeWidth={1.75} />
              <span>Settings</span>
            </button>

            <button
              type="button"
              aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="inline-flex md:hidden items-center justify-center rounded-md border border-[#D6D3D1] bg-[#FFFFFF] p-2 text-[#1C1917] hover:bg-[#F5F2EA] cursor-pointer"
            >
              {mobileMenuOpen ? (
                <X className="h-4 w-4" strokeWidth={1.75} />
              ) : (
                <Menu className="h-4 w-4" strokeWidth={1.75} />
              )}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav
            aria-label="Mobile navigation"
            className="md:hidden border-t border-[#E7E5E4] bg-[#FFFFFF] px-4 py-3 flex flex-col gap-1.5"
          >
            {NAV_ITEMS.map((item) => {
              const active =
                item.href === "/"
                  ? pathname === "/"
                  : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`rounded-md px-3 py-2 text-sm font-medium whitespace-nowrap ${
                    active
                      ? "bg-[#047857] text-[#FFFFFF]"
                      : "text-[#1C1917] hover:bg-[#F5F2EA]"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        )}
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="flex-1 mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 focus:outline-none"
      >
        {children}
      </main>

      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="no-print fixed bottom-4 right-4 z-40 flex max-w-sm flex-col gap-2"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`flex items-start justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-xs shadow-md ${
                t.tone === "error"
                  ? "border-[#FCA5A5] bg-[#FEE2E2] text-[#7F1D1D]"
                  : t.tone === "warning"
                    ? "border-[#CA8A04]/40 bg-[#FEF3C7] text-[#854D0E]"
                    : "border-[#047857]/35 bg-[#ECFDF5] text-[#065F46]"
              }`}
            >
              <span className="leading-relaxed font-medium">{t.message}</span>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismissToast(t.id)}
                className="shrink-0 rounded p-0.5 hover:bg-black/5 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            </div>
          ))}
        </div>
      )}

      {settingsOpen && (
        <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      )}
    </div>
  );
}
