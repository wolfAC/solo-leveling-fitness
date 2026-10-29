"use client";

// Web side of the Flutter shell bridge (docs/PLAN.md → §2, §3). The protocol
// must match shell/lib/core/bridge/bridge_service.dart:
//   web → app  BRIDGE_READY (no token yet)
//   app → web  SESSION_INIT {sessionToken}
//   then every web → app message echoes that token.
// Requests that expect an answer carry a `requestId`; the shell echoes it on
// the matching *_RESULT event. The shell retries unacknowledged events, so a
// result for a request that has already settled is ignored.

const HANDLER_NAME = "nativeBridgeHandler";
/** Added to the WebView user agent by the shell (web_app_host_page.dart). */
const SHELL_UA_MARKER = "SoloLevelingShell";
const REQUEST_TIMEOUT_MS = 60_000;

interface BridgeEvent {
  eventId: string;
  eventType: string;
  ackRequired?: boolean;
  payload?: Record<string, unknown>;
}

interface InAppWebView {
  callHandler(name: string, ...args: unknown[]): Promise<unknown>;
}

declare global {
  interface Window {
    flutter_inappwebview?: InAppWebView;
    __nativeBridge?: { dispatch(event: BridgeEvent): void };
  }
}

type Listener = (payload: Record<string, unknown>) => void;

const listeners = new Map<string, Set<Listener>>();
const waiting = new Map<string, { resolve: (p: Record<string, unknown>) => void; reject: (e: Error) => void }>();
const pending: [string, Record<string, unknown>, boolean][] = [];
let sessionToken: string | null = null;
let started = false;
let readySent = false;

/** True inside the Flutter shell, false in a normal browser and during prerender. */
export function isNative(): boolean {
  return typeof navigator !== "undefined" && navigator.userAgent.includes(SHELL_UA_MARKER);
}

const newId = () => `EVT-${crypto.randomUUID()}`;

function envelope(eventType: string, payload: Record<string, unknown>, ackRequired: boolean) {
  return {
    eventId: newId(),
    eventType,
    timestamp: new Date().toISOString(),
    source: "web",
    version: 1,
    ackRequired,
    retryCount: 0,
    payload,
    ...(sessionToken ? { sessionToken } : {}),
  };
}

function post(event: ReturnType<typeof envelope>): void {
  void window.flutter_inappwebview?.callHandler(HANDLER_NAME, event).catch(() => {
    // The shell logs rejected messages itself; a lost fire-and-forget event is
    // harmless and requests time out on their own.
  });
}

/** Fire-and-forget message to the shell. Queued until the handshake completes. */
export function send(eventType: string, payload: Record<string, unknown> = {}, ackRequired = false): void {
  if (!isNative()) return;
  start();
  // Anything sent before SESSION_INIT would be rejected as invalidSession.
  if (!sessionToken) {
    pending.push([eventType, payload, ackRequired]);
    return;
  }
  post(envelope(eventType, payload, ackRequired));
}

/** Sends `eventType` and resolves with the payload of the matching result event. */
export function request(eventType: string, payload: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  if (!isNative()) return Promise.reject(new Error("The native shell is not available."));
  const requestId = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      waiting.delete(requestId);
      reject(new Error(`${eventType} timed out.`));
    }, REQUEST_TIMEOUT_MS);
    waiting.set(requestId, {
      resolve: (p) => {
        clearTimeout(timer);
        resolve(p);
      },
      reject: (e) => {
        clearTimeout(timer);
        reject(e);
      },
    });
    send(eventType, { ...payload, requestId });
  });
}

/** Subscribes to a shell event; returns the unsubscribe function. */
export function on(eventType: string, fn: Listener): () => void {
  start();
  const set = listeners.get(eventType) ?? new Set<Listener>();
  set.add(fn);
  listeners.set(eventType, set);
  return () => set.delete(fn);
}

function dispatch(event: BridgeEvent): void {
  if (!event || typeof event !== "object") return;
  const payload = event.payload ?? {};
  if (event.eventType === "SESSION_INIT") {
    sessionToken = typeof payload.sessionToken === "string" ? payload.sessionToken : null;
    for (const args of pending.splice(0)) send(...args);
    return;
  }
  if (event.eventType === "ACK") return;
  if (event.ackRequired) send("ACK", { ackForEventId: event.eventId });

  const requestId = payload.requestId;
  if (typeof requestId === "string") {
    const w = waiting.get(requestId);
    if (!w) return; // already settled, or a retry of a delivered result
    waiting.delete(requestId);
    if (typeof payload.error === "string") w.reject(new Error(payload.error));
    else w.resolve(payload);
    return;
  }
  listeners.get(event.eventType)?.forEach((fn) => fn(payload));
}

function sendReady(): void {
  if (readySent || typeof window.flutter_inappwebview?.callHandler !== "function") return;
  readySent = true;
  post(envelope("BRIDGE_READY", {}, false));
}

/** Installs the dispatch hook and starts the handshake. Safe to call repeatedly. */
export function start(): void {
  if (started || !isNative()) return;
  started = true;
  window.__nativeBridge = { dispatch };
  window.addEventListener("flutterInAppWebViewPlatformReady", sendReady, { once: true });
  sendReady();
}
