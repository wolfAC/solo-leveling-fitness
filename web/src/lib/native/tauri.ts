"use client";

// Tauri side of the native bridge (docs/TAURI.md). bridge.ts keeps the event
// names and request/result shapes the Flutter shell used, and routes them here
// instead of to flutter_inappwebview. Handlers talk to Tauri plugins through
// dynamic imports, so a normal browser build never loads them.

import { haversineM } from "../geo/route";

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

/** Plugin modules are loaded on first use, so a browser build never pulls them in. Tests swap them. */
const defaultPlugins = {
  haptics: () => import("@tauri-apps/plugin-haptics"),
  notification: () => import("@tauri-apps/plugin-notification"),
  geolocation: () => import("@tauri-apps/plugin-geolocation"),
  events: () => import("@tauri-apps/api/event"),
  core: () => import("@tauri-apps/api/core"),
};
let plugins: typeof defaultPlugins = { ...defaultPlugins };

const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
let sleep = realSleep;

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

  // --- Haptics (the Android and iOS WebViews do not all honour navigator.vibrate) ---

  HAPTIC: async ({ pattern }) => {
    const h = await plugins.haptics();
    const impact = (style: "light" | "medium" | "heavy") => h.impactFeedback(style);
    switch (pattern) {
      case "light":
      case "medium":
      case "heavy":
        await impact(pattern);
        break;
      case "success":
        await impact("medium");
        await sleep(80);
        await impact("light");
        break;
      case "warning":
        await impact("heavy");
        await sleep(140);
        await impact("heavy");
        break;
      case "penalty":
        for (let i = 0; i < 3; i++) {
          await impact("heavy");
          await sleep(160);
        }
        break;
    }
  },

  // --- Local notifications ---

  SCHEDULE_NOTIFICATION: async (p) => {
    const at = new Date(String(p.at));
    if (Number.isNaN(at.getTime()) || at.getTime() <= Date.now()) return;
    const n = await plugins.notification();
    if (!(await ensureNotifications(n))) return;
    n.sendNotification({
      id: notificationId(String(p.id)),
      channelId: QUEST_CHANNEL,
      title: String(p.title ?? ""),
      body: String(p.body ?? ""),
      schedule: n.Schedule.at(at, false, true),
    });
  },

  CANCEL_NOTIFICATION: async (p) => {
    const n = await plugins.notification();
    await n.cancel([notificationId(String(p.id))]);
  },

  // --- One coarse location fix for Nearby ---

  LOCATION_ONCE: async () => {
    const geo = await plugins.geolocation();
    if (!(await ensureLocation(geo))) throw new Error("Location permission is off.");
    // Low accuracy is enough: the server only keeps a ~5 km cell.
    const pos = await geo.getCurrentPosition({ enableHighAccuracy: false, timeout: 20_000, maximumAge: 5 * 60_000 });
    return { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy };
  },

  // --- GPS runs ---
  // The run-tracker plugin (Android foreground service) tracks with the screen
  // locked and counts mocked locations, so its runs are verified ("shell").
  // Where it is missing (iOS for now) the page tracks in the foreground and the
  // run is reported as unverified.

  RUN_TRACK_START: async (_p, reply) => {
    await stopTracking();
    const geo = await plugins.geolocation();
    if (!(await ensureLocation(geo))) return;
    if (await startNativeRun(reply)) {
      track = { native: true, points: [], distanceM: 0, startedAt: Date.now(), watchId: null, ticker: null, wakeLock: null };
      return;
    }
    const run: Run = { native: false, points: [], distanceM: 0, startedAt: Date.now(), watchId: null, ticker: null, wakeLock: null };
    track = run;
    void navigator.wakeLock?.request("screen").then((l) => (run.wakeLock = l)).catch(() => {});
    run.watchId = await geo.watchPosition({ enableHighAccuracy: true, timeout: 10_000, maximumAge: 0 }, (pos) => {
      if (pos) onFix(run, pos);
    });
    run.ticker = setInterval(() => {
      const elapsedSec = (Date.now() - run.startedAt) / 1000;
      reply("RUN_TRACK_TICK", {
        distanceM: run.distanceM,
        elapsedSec,
        paceSecPerKm: run.distanceM >= 100 ? elapsedSec / (run.distanceM / 1000) : null,
      });
    }, 1000);
  },

  RUN_TRACK_STOP: async () => {
    const run = track;
    const startedAt = run?.startedAt;
    let points = run?.points ?? [];
    let mockedCount = 0;
    let verified = false;
    if (run?.native) {
      track = null;
      const r = (await invoke("plugin:run-tracker|stop")) as Payload;
      points = Array.isArray(r?.points) ? (r.points as Run["points"]) : [];
      mockedCount = Number(r?.mockedCount) || 0;
      verified = true;
    } else {
      await stopTracking();
    }
    let steps: number | null = null;
    if (startedAt !== undefined) {
      // Optional: without the health plugin the server skips the steps check.
      try {
        const r = (await invoke("plugin:health|steps_in_interval", { start: startedAt, end: Date.now() })) as Payload;
        if (typeof r?.steps === "number") steps = r.steps;
      } catch {
        steps = null;
      }
    }
    // No `source` for a verified run: the web app then reports "shell", like the Flutter shell.
    return verified ? { points, steps, mockedCount } : { points, steps, mockedCount: 0, source: "browser" };
  },

  // --- Proximity push-ups (needs the proximity plugin) ---

  PROXIMITY_COUNT_START: async (_p, reply) => {
    await stopProximity();
    try {
      const { listen } = await plugins.events();
      unlistenProximity = await listen("proximity-rep", () => reply("PROXIMITY_REP", { at: Date.now() }));
      await invoke("plugin:proximity|start");
    } catch {
      await stopProximity();
    }
  },

  PROXIMITY_COUNT_STOP: async () => {
    await stopProximity();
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

// --- helpers for the handlers above ---

const QUEST_CHANNEL = "quests";
let questChannel: Promise<void> | null = null;

/** Stable 31-bit id per string (FNV-1a), so the same id replaces itself across launches. */
export function notificationId(id: string): number {
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(id)) hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
  return hash & 0x7fffffff;
}

async function ensureNotifications(n: Awaited<ReturnType<typeof plugins.notification>>): Promise<boolean> {
  let granted = await n.isPermissionGranted();
  if (!granted) granted = (await n.requestPermission()) === "granted";
  if (!granted) return false;
  // One shared promise: several warnings are usually scheduled in a row.
  questChannel ??= n
    .createChannel({
      id: QUEST_CHANNEL,
      name: "Quests",
      description: "Daily quest and Penalty Zone warnings",
      importance: n.Importance.High,
    })
    .catch((e: unknown) => {
      questChannel = null;
      throw e;
    });
  await questChannel;
  return true;
}

async function ensureLocation(geo: Awaited<ReturnType<typeof plugins.geolocation>>): Promise<boolean> {
  let status = await geo.checkPermissions();
  if (status.location !== "granted" && status.coarseLocation !== "granted") {
    status = await geo.requestPermissions(["location"]);
  }
  return status.location === "granted" || status.coarseLocation === "granted";
}

interface Run {
  /** True when the run-tracker plugin holds the points; false for foreground tracking. */
  native: boolean;
  points: { lat: number; lng: number; t: number; acc: number }[];
  distanceM: number;
  startedAt: number;
  watchId: number | null;
  ticker: ReturnType<typeof setInterval> | null;
  wakeLock: WakeLockSentinel | null;
}

let track: Run | null = null;
let unlistenProximity: (() => void) | null = null;

/** Fixes worse than this are kept for the server but left out of the live HUD. */
const HUD_ACCURACY_M = 30;

function onFix(run: Run, pos: { timestamp: number; coords: { latitude: number; longitude: number; accuracy: number } }) {
  const p = { lat: pos.coords.latitude, lng: pos.coords.longitude, t: pos.timestamp, acc: pos.coords.accuracy };
  const prev = run.points[run.points.length - 1];
  if (prev && p.acc <= HUD_ACCURACY_M && prev.acc <= HUD_ACCURACY_M) run.distanceM += haversineM(prev, p);
  run.points.push(p);
}

/** Starts the run-tracker plugin; false when it is not available on this device. */
async function startNativeRun(reply: Reply): Promise<boolean> {
  try {
    const { Channel } = await plugins.core();
    const channel = new Channel<Payload>();
    channel.onmessage = (tick) => reply("RUN_TRACK_TICK", tick);
    await invoke("plugin:run-tracker|start", { channel });
    return true;
  } catch {
    return false;
  }
}

async function stopTracking(): Promise<void> {
  const run = track;
  track = null;
  if (!run) return;
  if (run.native) {
    await invoke("plugin:run-tracker|stop").catch(() => {});
    return;
  }
  if (run.ticker) clearInterval(run.ticker);
  void run.wakeLock?.release().catch(() => {});
  if (run.watchId !== null) {
    const geo = await plugins.geolocation();
    await geo.clearWatch(run.watchId).catch(() => {});
  }
}

async function stopProximity(): Promise<void> {
  unlistenProximity?.();
  unlistenProximity = null;
  await invoke("plugin:proximity|stop").catch(() => {});
}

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
  setPlugins(p: Partial<typeof defaultPlugins> | null) {
    // Merges, so a test can fake one module at a time; null restores them all.
    plugins = p ? { ...plugins, ...p } : { ...defaultPlugins };
    questChannel = null;
  },
  setSleep(fn: ((ms: number) => Promise<void>) | null) {
    sleep = fn ?? realSleep;
  },
  setInvoke(fn: Invoke | null) {
    invokeImpl = fn ?? (async (command, args) => (await import("@tauri-apps/api/core")).invoke(command, args));
  },
};
