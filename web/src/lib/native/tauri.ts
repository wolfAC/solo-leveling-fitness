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

/** Result event for each request the Flutter shell named explicitly; the rest swap `_REQUEST` for `_RESULT`. */
const RESULT_TYPE: Record<string, string> = {
  LOCATION_ONCE: "LOCATION_RESULT",
  RUN_TRACK_STOP: "RUN_TRACK_RESULT",
};

const resultType = (eventType: string) => RESULT_TYPE[eventType] ?? eventType.replace(/_REQUEST$/, "_RESULT");

type Invoke = (command: string, args?: Payload) => Promise<unknown>;

let invokeImpl: Invoke = async (command, args) => (await import("@tauri-apps/api/core")).invoke(command, args);

const invoke: Invoke = (command, args) => invokeImpl(command, args);

/** The Android app's public Firebase ids, from shell/lib/core/config/firebase_values.dart. Not secrets. */
const FIREBASE_ANDROID: Record<string, Payload> = {
  "sl-arise-dev": {
    apiKey: "AIzaSyAA78Mqoh_eLwzJTWzycreOozMHSW_EkPM",
    appId: "1:834830131758:android:663eb0d1fa06b4078f35bf",
    projectId: "sl-arise-dev",
    messagingSenderId: "834830131758",
  },
  "sl-arise-prod": {
    apiKey: "AIzaSyDuCL7P2Aash0Npdby2QGmQt2IHa4vzbe4",
    appId: "1:241367230542:android:872ac92f47d8e95860fb1f",
    projectId: "sl-arise-prod",
    messagingSenderId: "241367230542",
  },
};

/** Events a Tauri build answers. Anything else with a `requestId` gets an error reply. */
const handlers: Record<string, Handler> = {
  // Google blocks its sign-in page inside WebViews, so the plugin signs in natively.
  AUTH_GOOGLE_REQUEST: async () => {
    const webClientId = process.env.NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? "";
    if (!webClientId) throw new Error("Google sign-in is not configured for this build.");
    const result = (await invoke("plugin:native-auth|google_sign_in", { webClientId })) as Payload;
    if (typeof result?.idToken !== "string") throw new Error("Google returned no ID token.");
    return { idToken: result.idToken };
  },

  // Needs the iOS plugin (ASAuthorizationController), which is not written yet.
  AUTH_APPLE_REQUEST: async () => {
    throw new Error("Sign in with Apple is not available on this device.");
  },

  AUTH_SIGN_OUT: async () => {
    await invoke("plugin:native-auth|sign_out").catch(() => {});
  },

  APP_CHECK_TOKEN_REQUEST: async () => {
    const options = FIREBASE_ANDROID[process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? ""];
    if (!options) throw new Error("App Check is not set up for this build.");
    const result = (await invoke("plugin:native-auth|app_check_token", { options })) as Payload;
    if (typeof result?.token !== "string" || typeof result?.expireTimeMillis !== "number") {
      throw new Error("App Check returned no token.");
    }
    return { token: result.token, expireTimeMillis: result.expireTimeMillis };
  },
};

/** Runs the handler for `eventType`; requests the shell cannot serve fail cleanly. */
export function tauriPost(eventType: string, payload: Payload = {}, reply: Reply): void {
  const handler = handlers[eventType];
  const requestId = payload.requestId;
  if (!handler) {
    if (typeof requestId === "string") {
      reply(resultType(eventType), { requestId, error: "This is not available in the app yet." });
    }
    return;
  }
  void handler(payload, reply)
    .then((result) => {
      if (result && typeof requestId === "string") reply(resultType(eventType), { ...result, requestId });
    })
    .catch((e: unknown) => {
      if (typeof requestId === "string") reply(resultType(eventType), { requestId, error: describe(e) });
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

export const __test = {
  handlers,
  setInvoke(fn: Invoke | null) {
    invokeImpl = fn ?? (async (command, args) => (await import("@tauri-apps/api/core")).invoke(command, args));
  },
};
