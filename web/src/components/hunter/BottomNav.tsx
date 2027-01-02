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
  store: "M4 9h16l-1.5 11h-13zM8 9V7a4 4 0 0 1 8 0v2M9.5 13.5l2.5 2.5 2.5-2.5",
  settings: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2v3m0 14v3M2 12h3m14 0h3M4.9 4.9l2.1 2.1m10 10 2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1",
};

function Glyph({ name, className = "size-6" }: { name: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

/** Waiting-something marker: a small glowing diamond that pings. */
function Badge({ className = "" }: { className?: string }) {
  return (
    <span aria-hidden="true" className={`absolute grid size-2 place-items-center ${className}`}>
      <span className="absolute size-1.5 rotate-45 animate-ping bg-sys-green/50" />
      <span className="size-1.5 rotate-45 bg-sys-green shadow-[0_0_5px_var(--sys-green)]" />
    </span>
  );
}

/** Cut corners for the floating panel (the System's chamfered frames). */
const CHAMFER = "polygon(14px 0, calc(100% - 14px) 0, 100% 14px, 100% 100%, 0 100%, 0 14px)";

/**
 * Fixed tab bar on every game screen: a floating System panel with chamfered
 * corners. Quest sits in the middle as a raised rank-stone diamond; a beam of
 * light slides to the current side tab. "More" opens a System menu with the
 * other screens. A pulsing green diamond marks a screen with something waiting.
 */
export function BottomNav({ hunter }: { hunter: Hunter }) {
  const path = usePathname().replace(/\/$/, "") || "/";
  const [open, setOpen] = useState(false);
  const bossWaiting = availableBosses(hunter).length > 0;
  const more = [
    { href: "/hunter/", label: "Hunter", icon: "hunter" },
    { href: "/store/", label: "Store", icon: "store" },
    { href: "/inventory/", label: "Inventory", icon: "inventory", badge: (hunter.boxes?.random ?? 0) + (hunter.boxes?.blessed ?? 0) > 0 },
    { href: "/quests/", label: "Quests", icon: "quests" },
    { href: "/castle/", label: "Castle", icon: "castle" },
    { href: "/nearby/", label: "Nearby", icon: "nearby" },
    { href: "/party/", label: "Party", icon: "party" },
    { href: "/gear/", label: "Gear", icon: "gear" },
    { href: "/settings/", label: "Settings", icon: "settings" },
  ];
  const isCurrent = (href: string) => (href.replace(/\/$/, "") || "/") === path;
  const inMore = more.some((m) => isCurrent(m.href));
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // Slots left to right; Quest (slot 2) is the raised diamond.
  const sides = [
    { slot: 0, href: "/status/", label: "Stats", icon: "stats", badge: hunter.freePoints > 0 },
    { slot: 1, href: "/army/", label: "Shadows", icon: "shadows", badge: bossWaiting },
    { slot: 3, href: "/rankings/", label: "Rankings", icon: "rankings", badge: false },
  ];
  const questActive = isCurrent("/") && !open;
  const beamSlot = open || inMore ? 4 : (sides.find((t) => isCurrent(t.href))?.slot ?? null);

  const tab = "group relative z-10 flex h-[4.25rem] flex-1 cursor-pointer flex-col items-center justify-end gap-1 pb-2.5 text-[0.62rem] font-medium tracking-[0.14em] uppercase transition-colors duration-300";
  const glyph = (on: boolean) =>
    `size-[1.6rem] transition-[transform,filter,color] duration-300 ${on ? "-translate-y-0.5 text-[var(--sys-line-peak)] drop-shadow-[0_0_6px_var(--sys-line-peak)]" : "text-white/60 group-hover:text-white"}`;

  return (
    <>
      {open && (
        <button
          type="button"
          aria-label="Close menu"
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-30 animate-[sys-fade_200ms_ease-out] bg-black/60 backdrop-blur-[2px]"
        />
      )}
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40">
        {/* Docked panel in the System window's fill: it runs under the gesture area so no page content shows around it. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background: "linear-gradient(180deg, rgb(13 37 71 / 0.97) 0%, #07142b 55%, #050b18 100%)",
            boxShadow: "0 -8px 24px rgb(0 0 0 / 0.55), 0 -1px 14px var(--win-halo)",
          }}
        >
          {/* Top rule: bright in the middle, fading to both ends, like the window rules. */}
          <div className="absolute inset-x-0 top-0 h-[2px]" style={{ background: "linear-gradient(90deg, transparent, var(--win-rule-peak) 50%, transparent)" }} />
          <div className="absolute inset-x-0 top-[2px] h-6 bg-gradient-to-b from-[var(--sys-line-peak)]/10 to-transparent" />
          {/* Scan lines, as on the other panels. */}
          <div className="absolute inset-0 opacity-60" style={{ background: "repeating-linear-gradient(0deg, rgb(255 255 255 / 0.02) 0 1px, transparent 1px 3px)" }} />
        </div>

        <div className="relative mx-auto max-w-[30rem] pb-[env(safe-area-inset-bottom)]">
          {open && (
            <div
              id="more-menu"
              className="absolute inset-x-3 bottom-[calc(100%+0.75rem)] origin-bottom animate-[sys-open_220ms_ease-out]"
              style={{ filter: "drop-shadow(0 0 10px var(--win-halo))" }}
            >
              <div className="bg-[var(--sys-border)]/70 p-px" style={{ clipPath: CHAMFER }}>
                <div className="bg-[linear-gradient(180deg,#0d2547,#050c1a)] px-4 pb-4 pt-3" style={{ clipPath: CHAMFER }}>
                  <p className="mb-3 flex items-center justify-center gap-2 text-[0.65rem] tracking-[0.3em] text-[var(--sys-line-peak)] uppercase">
                    <span className="h-px w-8 bg-gradient-to-r from-transparent to-[var(--sys-line-peak)]" />
                    Menu
                    <span className="h-px w-8 bg-gradient-to-l from-transparent to-[var(--sys-line-peak)]" />
                  </p>
                  <ul className="grid grid-cols-4 gap-2">
                    {more.map((item, i) => {
                      const current = isCurrent(item.href);
                      return (
                        <li key={item.href} className="animate-[sys-fade_300ms_ease-out_both]" style={{ animationDelay: `${i * 30}ms` }}>
                          <Link
                            href={item.href}
                            aria-current={current ? "page" : undefined}
                            onClick={() => setOpen(false)}
                            className={`group relative flex min-h-16 flex-col items-center justify-center gap-1.5 border text-[0.58rem] tracking-[0.12em] uppercase transition-[background-color,border-color,box-shadow] duration-200 hover:border-[var(--sys-line-peak)] hover:shadow-[0_0_10px_var(--win-halo)] ${
                              current ? "border-[#9fe6ff] bg-[var(--bar-selected)] shadow-[0_0_10px_var(--win-halo)]" : "border-[var(--bar-rim)] bg-white/[0.03]"
                            }`}
                          >
                            <Glyph name={item.icon} className="size-5 transition-transform duration-200 group-hover:-translate-y-0.5" />
                            {item.label}
                            {item.badge && <Badge className="right-1.5 top-1.5" />}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>
            </div>
          )}

          {/* Beam: slides under the current side tab. */}
          {beamSlot !== null && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-0 top-0 z-0 h-[4.25rem] w-1/5 transition-transform duration-[400ms] ease-[cubic-bezier(0.2,0.8,0.2,1)]"
              style={{ transform: `translateX(${beamSlot * 100}%)` }}
            >
              <span className="absolute inset-x-4 top-0 h-[3px] bg-[var(--sys-line-peak)] shadow-[0_0_12px_2px_var(--sys-line-peak)]" />
              <span className="absolute inset-x-1 top-0 h-full bg-[radial-gradient(ellipse_at_top,rgb(94_203_250/0.34),transparent_75%)]" />
            </span>
          )}

          <div className="relative flex">
            {sides.slice(0, 2).map((t) => (
              <SideTab key={t.href} {...t} current={isCurrent(t.href) && !open} tab={tab} glyph={glyph} />
            ))}

            {/* Quest: the raised rank-stone diamond in the middle. */}
            <Link href="/" aria-current={isCurrent("/") ? "page" : undefined} aria-label="Quest" className={`${tab} group`}>
              <span className="absolute -top-7 left-1/2 grid size-16 -translate-x-1/2 place-items-center">
                {/* Opaque stone: the top rule passes behind it. */}
                <span aria-hidden="true" className="absolute inset-[9px] rotate-45 bg-[#050b18]" />
                <span
                  aria-hidden="true"
                  className={`absolute inset-[9px] rotate-45 border transition-[box-shadow,border-color] duration-300 ${
                    questActive
                      ? "animate-[nav-pulse_2.4s_ease-in-out_infinite] border-[var(--sys-line-peak)] bg-[linear-gradient(135deg,#1d5a97,#0a1d3a)]"
                      : "border-[var(--sys-border)]/70 bg-[linear-gradient(135deg,#123461,#081428)] group-hover:border-[var(--sys-line-peak)]"
                  }`}
                />
                <span aria-hidden="true" className="absolute inset-[16px] rotate-45 border border-[var(--sys-line-peak)]/35" />
                <Glyph name="quest" className={`relative size-6 ${questActive ? "text-white drop-shadow-[0_0_6px_var(--sys-line-peak)]" : "text-white/80 group-hover:text-white"}`} />
              </span>
              <span className={questActive ? "text-[var(--sys-line-peak)]" : "text-white/60 group-hover:text-white"}>Quest</span>
            </Link>

            <SideTab {...sides[2]} current={isCurrent(sides[2].href) && !open} tab={tab} glyph={glyph} />

            <button
              type="button"
              aria-expanded={open}
              aria-controls="more-menu"
              onClick={() => setOpen((o) => !o)}
              className={`${tab} ${open || inMore ? "text-[var(--sys-line-peak)]" : "text-white/60 hover:text-white"}`}
            >
              <svg viewBox="0 0 24 24" className={glyph(open || inMore)} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" aria-hidden="true">
                {/* Three bars that fold into an X while the menu is open. */}
                <path d={open ? "M6 6l12 12" : "M4 6h16"} className="transition-all duration-300" />
                <path d="M4 12h16" className={`transition-opacity duration-200 ${open ? "opacity-0" : ""}`} />
                <path d={open ? "M6 18L18 6" : "M4 18h16"} className="transition-all duration-300" />
              </svg>
              {open ? "Close" : "More"}
              {more.some((m) => m.badge) && !open && <Badge className="left-1/2 top-3 translate-x-3" />}
            </button>
          </div>
        </div>
      </nav>
    </>
  );
}

function SideTab({
  href,
  label,
  icon,
  badge,
  current,
  tab,
  glyph,
}: {
  href: string;
  label: string;
  icon: string;
  badge: boolean;
  current: boolean;
  tab: string;
  glyph: (on: boolean) => string;
}) {
  return (
    <Link href={href} aria-current={current ? "page" : undefined} className={`${tab} ${current ? "text-[var(--sys-line-peak)]" : "text-white/60 hover:text-white"}`}>
      <Glyph name={icon} className={glyph(current)} />
      {label}
      {badge && <Badge className="left-1/2 top-3 translate-x-3" />}
    </Link>
  );
}
