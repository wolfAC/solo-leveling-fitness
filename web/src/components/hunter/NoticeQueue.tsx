"use client";

import { useCallback, useState, type ReactNode } from "react";

/**
 * System notices shown one at a time over the screen, like the stacked
 * windows in the manhwa; a tap anywhere dismisses the top one.
 */
export function useNoticeQueue() {
  const [queue, setQueue] = useState<{ id: number; node: ReactNode }[]>([]);

  const push = useCallback((...nodes: ReactNode[]) => {
    setQueue((q) => [...q, ...nodes.map((node, i) => ({ id: Date.now() + i, node }))]);
  }, []);

  const overlay =
    queue.length > 0 ? (
      <button
        type="button"
        aria-label="Dismiss notice"
        onClick={() => setQueue((q) => q.slice(1))}
        className="fixed inset-0 z-50 flex cursor-pointer items-center justify-center bg-black/70 px-4 backdrop-blur-[2px]"
      >
        <div key={queue[0].id} className="w-full" role="status" aria-live="polite">
          {queue[0].node}
          <p className="mt-6 text-center text-xs tracking-[0.3em] uppercase opacity-60">Tap to continue</p>
        </div>
      </button>
    ) : null;

  return { push, overlay };
}
