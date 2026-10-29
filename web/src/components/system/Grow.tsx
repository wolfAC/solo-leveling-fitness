"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

const GROW_MS = 280;

/**
 * Animates its own height whenever the content inside changes size, so a
 * window or card grows into its new height instead of jumping to it. A
 * change during a running animation continues from the current height. It
 * runs even with the system's reduce-motion setting on.
 */
export function Grow({ children, className = "" }: { children: ReactNode; className?: string }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const box = outer.current!;
    const content = inner.current!;
    let last = content.offsetHeight;

    const observer = new ResizeObserver(() => {
      const next = content.offsetHeight;
      if (next === last) return;
      // While animating, the box's offsetHeight is the height on screen right now.
      const running = box.getAnimations();
      const from = running.length > 0 ? box.offsetHeight : last;
      running.forEach((a) => a.cancel());
      last = next;
      // Clip only top and bottom: content that sits wider than the box (the
      // quest rows) must keep its width while the height animates.
      box.animate(
        [
          { height: `${from}px`, overflowX: "visible", overflowY: "clip" },
          { height: `${next}px`, overflowX: "visible", overflowY: "clip" },
        ],
        { duration: GROW_MS, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
      );
    });
    observer.observe(content);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={outer} className={className}>
      {/* flow-root keeps child margins inside, so they count toward the height. */}
      <div ref={inner} className="flow-root">
        {children}
      </div>
    </div>
  );
}
