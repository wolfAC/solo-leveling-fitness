import type { ReactNode } from "react";

import { CornerScroll, Crest } from "./ornaments";
import { Rule } from "./SystemWindow";

/**
 * The System window stretched to the whole screen: the same panel, knotwork
 * corners, crest, rule and title, but exactly one screen tall, running behind the
 * status and navigation bars so the system bars blend into it, instead of growing with its content. Children are laid out in a column;
 * give the part that may overflow `min-h-0 flex-1 overflow-y-auto`.
 */
export function ScreenFrame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main
      data-screen-frame
      className="relative mx-auto flex h-dvh w-full max-w-[30rem] flex-col overflow-hidden px-[8%] pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-[env(safe-area-inset-top)] text-center uppercase tracking-[0.02em]"
      style={{ textShadow: "var(--win-text-glow)" }}
    >
      <div
        aria-hidden="true"
        className="absolute inset-0"
        style={{
          background: "radial-gradient(ellipse at center, var(--win-fill) 55%, var(--win-fill-edge) 100%)",
          boxShadow: "0 0 14px 2px var(--win-halo), inset 0 0 40px var(--win-fill-edge)",
        }}
      />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ color: "var(--win-ornament)", filter: "var(--win-ornament-glow)" }}>
        <CornerScroll className="absolute left-0 top-0 w-[19%] max-w-[5.75rem]" />
        <CornerScroll className="absolute right-0 top-0 w-[19%] max-w-[5.75rem] -scale-x-100" />
        <CornerScroll className="absolute bottom-0 left-0 w-[19%] max-w-[5.75rem] -scale-y-100" />
        <CornerScroll className="absolute bottom-0 right-0 w-[19%] max-w-[5.75rem] -scale-100" />
      </div>
      <Crest className="relative mx-auto w-[24%] max-w-[7.5rem] shrink-0" style={{ color: "var(--win-ornament)", filter: "var(--win-ornament-glow)" }} />
      <Rule className="relative -mx-[5%] shrink-0" />
      <h1 className="relative mt-2 mb-3 text-[clamp(1rem,4.2vw,1.3rem)] font-medium tracking-[0.04em]">{title}</h1>
      {children}
    </main>
  );
}
