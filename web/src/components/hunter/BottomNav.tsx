"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { availableBosses, type Hunter } from "@/lib/game";


/** 24px line glyphs, drawn in the System's thin-stroke style. */
const ICONS: Record<string, string> = {
  quest: "M7 3h10v18l-5-3-5 3zM10 8h4M10 12h4",
  stats: "M4 20V10m6 10V4m6 16v-7m4 7H2",
  shadows: "M12 3c-4 0-6 3-6 7 0 2 1 3 1 5l-2 6h14l-2-6c0-2 1-3 1-5 0-4-2-7-6-7zM9.5 10.5h1m3 0h1",
  rankings: "M8 21h8M12 17v4M7 4h10v4a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4",
  more: "M4 6h16M4 12h16M4 18h16",
  hunter: "M12 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM4 21c1-4 4-6 8-6s7 2 8 6",
  inventory: "M4 8h16v12H4zM8 8V5h8v3M4 13h16",
  quests: "M6 3h12v18H6zM9 8h6M9 12h6M9 16h3",
  castle: "M4 21V9l2-2 2 2V5l2-2 2 2 2-2 2 2v4l2-2 2 2v12zM10 21v-5h4v5",
  nearby: "M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11zM12 8v4M10 10h4",
  party: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM17 11a2.5 2.5 0 1 0 0-5M3 20c0-3 3-5 6-5s6 2 6 5M17 14c2 0 4 2 4 5",
  gear: "M6 17l3-11h6l3 11zM5 20h14M10 10h4",
  settings: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2v3m0 14v3M2 12h3m14 0h3M4.9 4.9l2.1 2.1m10 10 2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1",
};

function Glyph({ name, className = "size-6" }: { name: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

const Dot = () => <span className="absolute right-1/2 top-1.5 size-2 translate-x-4 rounded-full bg-sys-green shadow-[0_0_6px_var(--sys-green)]" />;

/**
 * Fixed tab bar on every game screen: four main screens plus "More", which
 * opens a panel with the rest. A green dot marks a screen with something
 * waiting.
 */
export function BottomNav({ hunter }: { hunter: Hunter }) {
  const path = usePathname().replace(/\/$/, "") || "/";
  const [open, setOpen] = useState(false);
  const bossWaiting = availableBosses(hunter).length > 0;
  const more = [
    { href: "/hunter/", label: "Hunter", icon: "hunter" },
    { href: "/inventory/", label: "Inventory", icon: "inventory", badge: (hunter.boxes?.random ?? 0) + (hunter.boxes?.blessed ?? 0) > 0 },
    { href: "/quests/", label: "Quests", icon: "quests" },
    { href: "/castle/", label: "Castle", icon: "castle" },
    { href: "/nearby/", label: "Nearby", icon: "nearby" },
    { href: "/party/", label: "Party", icon: "party" },
    { href: "/gear/", label: "Gear", icon: "gear" },
    { href: "/settings/", label: "Settings", icon: "settings" },
  ];
  const main = [
    { href: "/", label: "Quest", icon: "quest" },
    { href: "/status/", label: "Stats", icon: "stats", badge: hunter.freePoints > 0 },
    { href: "/army/", label: "Shadows", icon: "shadows", badge: bossWaiting },
    { href: "/rankings/", label: "Rankings", icon: "rankings" },
  ];
  const isCurrent = (href: string) => (href.replace(/\/$/, "") || "/") === path;
  const inMore = more.some((m) => isCurrent(m.href));
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const tab = "relative flex min-h-14 flex-1 cursor-pointer flex-col items-center justify-center gap-1 text-[0.6rem] tracking-[0.15em] uppercase transition-colors";
  const idle = "text-white/60 hover:text-white";

  return (
    <>
      {open && (
        <button type="button" aria-label="Close menu" onClick={() => setOpen(false)} className="fixed inset-0 z-30 animate-[sys-fade_200ms_ease-out] bg-black/55" />
      )}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--win-ornament-dim)]/70 bg-[#06101f]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
        style={{ boxShadow: "0 -8px 24px rgb(0 0 0 / 0.5), 0 -1px 10px var(--win-halo)" }}
      >
        {open && (
          <ul id="more-menu" className="mx-auto grid max-w-[30rem] origin-bottom animate-[sys-open_200ms_ease-out] grid-cols-4 gap-2 border-b border-[var(--win-ornament-dim)]/50 p-4">
            {more.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={isCurrent(item.href) ? "page" : undefined}
                  onClick={() => setOpen(false)}
                  className={`relative flex min-h-16 flex-col items-center justify-center gap-1.5 border text-[0.6rem] tracking-[0.12em] uppercase transition-colors hover:bg-[var(--bar-selected)] ${
                    isCurrent(item.href) ? "border-[#9fe6ff] bg-[var(--bar-selected)]" : "border-[var(--bar-rim)] bg-[var(--bar-fill)]"
                  }`}
                >
                  <Glyph name={item.icon} className="size-5" />
                  {item.label}
                  {item.badge && <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-sys-green" aria-label="New" />}
                </Link>
              </li>
            ))}
          </ul>
        )}
        <div className="mx-auto flex max-w-[30rem]">
          {main.map((item) => {
            const current = isCurrent(item.href);
            return (
              <Link key={item.href} href={item.href} aria-current={current ? "page" : undefined} className={`${tab} ${current ? "text-[var(--sys-line-peak)]" : idle}`}>
                {current && <span aria-hidden="true" className="absolute inset-x-5 top-0 h-[2px] bg-[var(--sys-line-peak)] shadow-[0_0_8px_var(--sys-line-peak)]" />}
                <Glyph name={item.icon} />
                {item.label}
                {item.badge && <Dot />}
              </Link>
            );
          })}
          <button
            type="button"
            aria-expanded={open}
            aria-controls="more-menu"
            onClick={() => setOpen((o) => !o)}
            className={`${tab} ${open || inMore ? "text-[var(--sys-line-peak)]" : idle}`}
          >
            {inMore && <span aria-hidden="true" className="absolute inset-x-5 top-0 h-[2px] bg-[var(--sys-line-peak)] shadow-[0_0_8px_var(--sys-line-peak)]" />}
            <Glyph name="more" />
            More
            {more.some((m) => m.badge) && !open && <Dot />}
          </button>
        </div>
      </nav>
    </>
  );
}
