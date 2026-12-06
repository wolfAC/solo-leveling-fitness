"use client";

// Tauri side of the native bridge (docs/TAURI.md). bridge.ts keeps the event
// names and request/result shapes the Flutter shell used, and routes them here
// instead of to flutter_inappwebview. Handlers talk to Tauri plugins through
// dynamic imports, so a normal browser build never loads them.

export type Reply = (eventType: string, payload: Record<string, unknown>) => void;
type Payload = Record<string, unknown>;
type Handler = (payload: Payload, reply: Reply) => Promise<Payload | void>;

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
  }
}

/** True inside a Tauri webview, false in a browser and during prerender. */
export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/** Events a Tauri build answers. Anything else with a `requestId` gets an error reply. */
const handlers: Record<string, Handler> = {};

/** Runs the handler for `eventType`; requests the shell cannot serve fail cleanly. */
export function tauriPost(eventType: string, payload: Payload = {}, reply: Reply): void {
  const handler = handlers[eventType];
  const requestId = payload.requestId;
  if (!handler) {
    if (typeof requestId === "string") {
      reply(`${eventType}_RESULT`, { requestId, error: "This is not available in the app yet." });
    }
    return;
  }
  void handler(payload, reply)
    .then((result) => {
      if (result && typeof requestId === "string") reply(`${eventType}_RESULT`, { ...result, requestId });
    })
    .catch((e: unknown) => {
      if (typeof requestId === "string") reply(`${eventType}_RESULT`, { requestId, error: describe(e) });
    });
}

/** Turns a rejected plugin call into text for the web UI; never leaks a stack. */
export function describe(e: unknown): string {
  if (typeof e === "string" && e) return e;
  if (e instanceof Error && e.message) return e.message;
  return "The native request failed.";
}

/** Forwards visibility changes as the `APP_LIFECYCLE_CHANGED` states the Flutter shell sent. */
export function startTauriLifecycle(reply: Reply): void {
  const send = (state: "resumed" | "paused") => reply("APP_LIFECYCLE_CHANGED", { state });
  document.addEventListener("visibilitychange", () => send(document.hidden ? "paused" : "resumed"));
  window.addEventListener("pagehide", () => send("paused"));
  window.addEventListener("pageshow", () => send("resumed"));
}

export const __test = { handlers };
