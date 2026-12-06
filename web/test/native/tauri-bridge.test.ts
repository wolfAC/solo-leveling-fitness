import { expect } from "chai";

import { __test, describe as describeError, isTauri, notificationId, tauriPost } from "../../src/lib/native/tauri";

// The Tauri side of the native bridge (docs/TAURI.md). Handlers need a webview,
// so these cover the routing and the failure replies that don't.

type Sent = { eventType: string; payload: Record<string, unknown> };

function collect() {
  const sent: Sent[] = [];
  return { sent, reply: (eventType: string, payload: Record<string, unknown>) => void sent.push({ eventType, payload }) };
}

describe("tauri bridge", () => {
  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  it("is not Tauri outside a webview", () => {
    expect(isTauri()).to.equal(false);
  });

  it("is Tauri when the webview injects its internals", () => {
    (globalThis as { window?: unknown }).window = { __TAURI_INTERNALS__: {} };
    expect(isTauri()).to.equal(true);
  });

  it("fails a request nothing handles, with the same requestId", () => {
    const { sent, reply } = collect();
    tauriPost("NO_SUCH_REQUEST", { requestId: "r1" }, reply);
    expect(sent).to.have.length(1);
    expect(sent[0].payload.requestId).to.equal("r1");
    expect(sent[0].payload.error).to.be.a("string");
  });

  it("drops an unhandled fire-and-forget event silently", () => {
    const { sent, reply } = collect();
    tauriPost("NO_SUCH_EVENT", {}, reply);
    expect(sent).to.have.length(0);
  });

  it("describes errors without leaking stacks", () => {
    expect(describeError("Sign-in was cancelled.")).to.equal("Sign-in was cancelled.");
    expect(describeError(new Error("boom"))).to.equal("boom");
    expect(describeError({})).to.equal("The native request failed.");
  });

  describe("sign-in and App Check", () => {
    const calls: { command: string; args?: Record<string, unknown> }[] = [];
    const wait = () => new Promise((r) => setTimeout(r, 0));

    beforeEach(() => {
      calls.length = 0;
      delete process.env.NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID;
      delete process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
    });
    afterEach(() => __test.setInvoke(null));

    it("refuses Google sign-in when the web client id is not configured", async () => {
      __test.setInvoke(async (command, args) => void calls.push({ command, args }));
      const { sent, reply } = collect();
      tauriPost("AUTH_GOOGLE_REQUEST", { requestId: "g1" }, reply);
      await wait();
      expect(calls).to.have.length(0);
      expect(sent[0].eventType).to.equal("AUTH_GOOGLE_RESULT");
      expect(sent[0].payload).to.deep.equal({ requestId: "g1", error: "Google sign-in is not configured for this build." });
    });

    it("returns the ID token from the native plugin", async () => {
      process.env.NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID = "web-client.apps.googleusercontent.com";
      __test.setInvoke(async (command, args) => {
        calls.push({ command, args });
        return { idToken: "id-token" };
      });
      const { sent, reply } = collect();
      tauriPost("AUTH_GOOGLE_REQUEST", { requestId: "g2" }, reply);
      await wait();
      expect(calls[0]).to.deep.equal({
        command: "plugin:native-auth|google_sign_in",
        args: { webClientId: "web-client.apps.googleusercontent.com" },
      });
      expect(sent[0].eventType).to.equal("AUTH_GOOGLE_RESULT");
      expect(sent[0].payload).to.deep.equal({ idToken: "id-token", requestId: "g2" });
    });

    it("passes a cancelled sign-in to the UI as text", async () => {
      process.env.NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID = "web-client";
      __test.setInvoke(async () => {
        throw "Sign-in was cancelled.";
      });
      const { sent, reply } = collect();
      tauriPost("AUTH_GOOGLE_REQUEST", { requestId: "g3" }, reply);
      await wait();
      expect(sent[0].payload.error).to.equal("Sign-in was cancelled.");
    });

    it("says Sign in with Apple is unavailable", async () => {
      const { sent, reply } = collect();
      tauriPost("AUTH_APPLE_REQUEST", { requestId: "a1", nonce: "n" }, reply);
      await wait();
      expect(sent[0].eventType).to.equal("AUTH_APPLE_RESULT");
      expect(sent[0].payload.error).to.equal("Sign in with Apple is not available on this device.");
    });

    it("sends the project's Android ids with the App Check request", async () => {
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = "sl-arise-dev";
      __test.setInvoke(async (command, args) => {
        calls.push({ command, args });
        return { token: "jwt", expireTimeMillis: 1234 };
      });
      const { sent, reply } = collect();
      tauriPost("APP_CHECK_TOKEN_REQUEST", { requestId: "c1" }, reply);
      await wait();
      expect(calls[0].command).to.equal("plugin:native-auth|app_check_token");
      expect((calls[0].args?.options as Record<string, string>).projectId).to.equal("sl-arise-dev");
      expect(sent[0].eventType).to.equal("APP_CHECK_TOKEN_RESULT");
      expect(sent[0].payload).to.deep.equal({ token: "jwt", expireTimeMillis: 1234, requestId: "c1" });
    });

    it("rejects an App Check token that is not a token", async () => {
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = "sl-arise-prod";
      __test.setInvoke(async () => ({ token: 5 }));
      const { sent, reply } = collect();
      tauriPost("APP_CHECK_TOKEN_REQUEST", { requestId: "c2" }, reply);
      await wait();
      expect(sent[0].payload.error).to.equal("App Check returned no token.");
    });

    it("fails App Check for an unknown Firebase project", async () => {
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = "demo-solo-leveling";
      const { sent, reply } = collect();
      tauriPost("APP_CHECK_TOKEN_REQUEST", { requestId: "c3" }, reply);
      await wait();
      expect(sent[0].payload.error).to.equal("App Check is not set up for this build.");
    });

    it("signs out without an error even if the plugin fails", async () => {
      __test.setInvoke(async () => {
        throw new Error("no plugin");
      });
      const { sent, reply } = collect();
      tauriPost("AUTH_SIGN_OUT", {}, reply);
      await wait();
      expect(sent).to.have.length(0);
    });
  });

  describe("native capabilities", () => {
    const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));
    type AnyFn = (...a: never[]) => unknown;
    const fake = <T,>(o: T) => (async () => o) as unknown as AnyFn;

    afterEach(() => {
      __test.setPlugins(null);
      __test.setSleep(null);
      __test.setInvoke(null);
    });

    it("hashes notification ids like the Flutter shell (FNV-1a, 31 bits)", () => {
      const reference = (id: string) => {
        // Independent of the implementation: BigInt arithmetic instead of Math.imul.
        const mask = BigInt(0xffffffff);
        let h = BigInt(0x811c9dc5);
        for (const b of Buffer.from(id)) h = ((h ^ BigInt(b)) * BigInt(0x01000193)) & mask;
        return Number(h & BigInt(0x7fffffff));
      };
      for (const id of ["quest-warning", "penalty-2026-12-07", "a", ""]) expect(notificationId(id)).to.equal(reference(id));
    });

    it("plays the penalty haptic as three heavy impacts", async () => {
      const styles: string[] = [];
      __test.setSleep(async () => {});
      __test.setPlugins({
        haptics: fake({ impactFeedback: async (s: string) => void styles.push(s) }) as never,
      });
      const { reply } = collect();
      tauriPost("HAPTIC", { pattern: "penalty" }, reply);
      await wait();
      expect(styles).to.deep.equal(["heavy", "heavy", "heavy"]);
    });

    it("plays success as medium then light", async () => {
      const styles: string[] = [];
      __test.setSleep(async () => {});
      __test.setPlugins({ haptics: fake({ impactFeedback: async (s: string) => void styles.push(s) }) as never });
      tauriPost("HAPTIC", { pattern: "success" }, collect().reply);
      await wait();
      expect(styles).to.deep.equal(["medium", "light"]);
    });

    function notificationPlugin(granted: boolean) {
      const log = { sent: [] as Record<string, unknown>[], cancelled: [] as number[][], channels: 0, asked: 0 };
      const plugin = {
        isPermissionGranted: async () => granted,
        requestPermission: async () => {
          log.asked++;
          return "denied";
        },
        createChannel: async () => void log.channels++,
        sendNotification: (o: Record<string, unknown>) => void log.sent.push(o),
        cancel: async (ids: number[]) => void log.cancelled.push(ids),
        Importance: { High: 4 },
        Schedule: { at: (date: Date, repeating: boolean, allowWhileIdle: boolean) => ({ at: { date, repeating, allowWhileIdle } }) },
      };
      __test.setPlugins({ notification: fake(plugin) as never });
      return log;
    }

    it("schedules a future notification once on the quests channel", async () => {
      const log = notificationPlugin(true);
      const at = new Date(Date.now() + 3_600_000).toISOString();
      tauriPost("SCHEDULE_NOTIFICATION", { id: "quest-warning", title: "T", body: "B", at }, collect().reply);
      tauriPost("SCHEDULE_NOTIFICATION", { id: "other", title: "T2", body: "B2", at }, collect().reply);
      await wait(5);
      expect(log.channels).to.equal(1);
      expect(log.sent).to.have.length(2);
      expect(log.sent[0]).to.include({ id: notificationId("quest-warning"), channelId: "quests", title: "T", body: "B" });
      expect((log.sent[0].schedule as { at: { allowWhileIdle: boolean } }).at.allowWhileIdle).to.equal(true);
    });

    it("skips notifications in the past or without permission", async () => {
      let log = notificationPlugin(true);
      tauriPost("SCHEDULE_NOTIFICATION", { id: "x", title: "T", body: "B", at: new Date(Date.now() - 1000).toISOString() }, collect().reply);
      await wait(5);
      expect(log.sent).to.have.length(0);

      log = notificationPlugin(false);
      tauriPost("SCHEDULE_NOTIFICATION", { id: "x", title: "T", body: "B", at: new Date(Date.now() + 60_000).toISOString() }, collect().reply);
      await wait(5);
      expect(log.asked).to.equal(1);
      expect(log.sent).to.have.length(0);
    });

    it("cancels by the same hashed id", async () => {
      const log = notificationPlugin(true);
      tauriPost("CANCEL_NOTIFICATION", { id: "quest-warning" }, collect().reply);
      await wait(5);
      expect(log.cancelled).to.deep.equal([[notificationId("quest-warning")]]);
    });

    function geoPlugin(opts: { granted: boolean; onWatch?: (cb: (p: unknown) => void) => void }) {
      const log = { cleared: [] as number[], requested: 0 };
      const status = (g: boolean) => ({ location: g ? "granted" : "denied", coarseLocation: g ? "granted" : "denied" });
      __test.setPlugins({
        geolocation: fake({
          checkPermissions: async () => status(false),
          requestPermissions: async () => {
            log.requested++;
            return status(opts.granted);
          },
          getCurrentPosition: async () => ({ timestamp: 1, coords: { latitude: 12.9, longitude: 77.6, accuracy: 120 } }),
          watchPosition: async (_o: unknown, cb: (p: unknown) => void) => {
            opts.onWatch?.(cb);
            return 7;
          },
          clearWatch: async (id: number) => void log.cleared.push(id),
        }) as never,
      });
      return log;
    }

    it("answers LOCATION_ONCE with lat, lng and accuracy", async () => {
      geoPlugin({ granted: true });
      const { sent, reply } = collect();
      tauriPost("LOCATION_ONCE", { requestId: "l1" }, reply);
      await wait(5);
      expect(sent[0].eventType).to.equal("LOCATION_RESULT");
      expect(sent[0].payload).to.deep.equal({ lat: 12.9, lng: 77.6, acc: 120, requestId: "l1" });
    });

    it("fails LOCATION_ONCE when permission is refused", async () => {
      geoPlugin({ granted: false });
      const { sent, reply } = collect();
      tauriPost("LOCATION_ONCE", { requestId: "l2" }, reply);
      await wait(5);
      expect(sent[0].payload.error).to.equal("Location permission is off.");
    });

    /** invoke() stub: the run-tracker plugin is missing, everything else answers with `answer`. */
    const withoutRunTracker = (answer: unknown) => async (command: string) => {
      if (command.startsWith("plugin:run-tracker")) throw new Error("plugin not found");
      return answer;
    };

    it("records a run and returns it as an unverified (browser) track", async () => {
      let feed: (p: unknown) => void = () => {};
      const log = geoPlugin({ granted: true, onWatch: (cb) => (feed = cb) });
      __test.setInvoke(withoutRunTracker({ steps: 4321 }));
      const { sent, reply } = collect();
      tauriPost("RUN_TRACK_START", {}, reply);
      await wait(5);
      // Two fixes about 111 m apart (0.001 degrees of latitude).
      feed({ timestamp: 1_000, coords: { latitude: 12.0, longitude: 77.0, accuracy: 5 } });
      feed({ timestamp: 31_000, coords: { latitude: 12.001, longitude: 77.0, accuracy: 5 } });
      tauriPost("RUN_TRACK_STOP", { requestId: "r1" }, reply);
      await wait(5);
      const result = sent.find((e) => e.eventType === "RUN_TRACK_RESULT")!;
      expect(result.payload.requestId).to.equal("r1");
      expect(result.payload.source).to.equal("browser");
      expect(result.payload.mockedCount).to.equal(0);
      expect(result.payload.steps).to.equal(4321);
      expect(result.payload.points).to.have.length(2);
      expect(log.cleared).to.deep.equal([7]);
    });

    it("returns no steps when the health plugin is missing", async () => {
      geoPlugin({ granted: true });
      __test.setInvoke(async () => {
        throw new Error("plugin not found");
      });
      const { sent, reply } = collect();
      tauriPost("RUN_TRACK_START", {}, reply);
      await wait(5);
      tauriPost("RUN_TRACK_STOP", { requestId: "r2" }, reply);
      await wait(5);
      const result = sent.find((e) => e.eventType === "RUN_TRACK_RESULT")!;
      expect(result.payload.steps).to.equal(null);
    });

    it("returns an empty track if the run never started", async () => {
      __test.setInvoke(async () => {
        throw new Error("n/a");
      });
      const { sent, reply } = collect();
      tauriPost("RUN_TRACK_STOP", { requestId: "r3" }, reply);
      await wait(5);
      expect(sent[0].payload).to.deep.equal({ points: [], steps: null, mockedCount: 0, source: "browser", requestId: "r3" });
    });

    describe("run-tracker plugin", () => {
      class FakeChannel {
        static last: FakeChannel | null = null;
        onmessage: (m: Record<string, unknown>) => void = () => {};
        constructor() {
          FakeChannel.last = this;
        }
      }
      const fakeCore = () => __test.setPlugins({ core: fake({ Channel: FakeChannel }) as never });

      function nativeInvoke(stopResult: Record<string, unknown>, calls: string[] = []) {
        return async (command: string, args?: Record<string, unknown>) => {
          calls.push(command);
          if (command === "plugin:run-tracker|start") return args?.channel === FakeChannel.last ? null : null;
          if (command === "plugin:run-tracker|stop") return stopResult;
          if (command === "plugin:health|steps_in_interval") return { steps: 900 };
          return null;
        };
      }

      it("starts the plugin, relays its ticks and returns a verified (shell) track", async () => {
        geoPlugin({ granted: true });
        fakeCore();
        const calls: string[] = [];
        const points = [{ lat: 1, lng: 2, t: 3, acc: 4 }];
        __test.setInvoke(nativeInvoke({ points, mockedCount: 0, distanceM: 10 }, calls));
        const { sent, reply } = collect();
        tauriPost("RUN_TRACK_START", {}, reply);
        await wait(5);
        expect(calls).to.include("plugin:run-tracker|start");
        FakeChannel.last!.onmessage({ distanceM: 120, elapsedSec: 40, paceSecPerKm: 333 });
        expect(sent[0]).to.deep.equal({
          eventType: "RUN_TRACK_TICK",
          payload: { distanceM: 120, elapsedSec: 40, paceSecPerKm: 333 },
        });
        tauriPost("RUN_TRACK_STOP", { requestId: "n1" }, reply);
        await wait(5);
        const result = sent.find((e) => e.eventType === "RUN_TRACK_RESULT")!;
        expect(result.payload).to.deep.equal({ points, steps: 900, mockedCount: 0, requestId: "n1" });
        expect(result.payload).to.not.have.property("source");
      });

      it("passes the plugin's mocked-location count to the server", async () => {
        geoPlugin({ granted: true });
        fakeCore();
        __test.setInvoke(nativeInvoke({ points: [], mockedCount: 3, distanceM: 0 }));
        const { sent, reply } = collect();
        tauriPost("RUN_TRACK_START", {}, reply);
        await wait(5);
        tauriPost("RUN_TRACK_STOP", { requestId: "n2" }, reply);
        await wait(5);
        expect(sent.find((e) => e.eventType === "RUN_TRACK_RESULT")!.payload.mockedCount).to.equal(3);
      });

      it("does not start the plugin without location permission", async () => {
        geoPlugin({ granted: false });
        fakeCore();
        const calls: string[] = [];
        __test.setInvoke(nativeInvoke({}, calls));
        tauriPost("RUN_TRACK_START", {}, collect().reply);
        await wait(5);
        expect(calls).to.not.include("plugin:run-tracker|start");
      });

      it("falls back to foreground tracking when the plugin cannot start", async () => {
        let watching = false;
        geoPlugin({ granted: true, onWatch: () => (watching = true) });
        fakeCore();
        __test.setInvoke(async (command) => {
          if (command === "plugin:run-tracker|start") throw "Background run tracking is not available on this device.";
          throw new Error("n/a");
        });
        const { sent, reply } = collect();
        tauriPost("RUN_TRACK_START", {}, reply);
        await wait(5);
        expect(watching).to.equal(true);
        tauriPost("RUN_TRACK_STOP", { requestId: "n3" }, reply);
        await wait(5);
        expect(sent.find((e) => e.eventType === "RUN_TRACK_RESULT")!.payload.source).to.equal("browser");
      });

      it("stops the plugin when a new run replaces an old one", async () => {
        geoPlugin({ granted: true });
        fakeCore();
        const calls: string[] = [];
        __test.setInvoke(nativeInvoke({ points: [], mockedCount: 0 }, calls));
        const { reply } = collect();
        tauriPost("RUN_TRACK_START", {}, reply);
        await wait(5);
        tauriPost("RUN_TRACK_START", {}, reply);
        await wait(5);
        expect(calls.filter((c) => c === "plugin:run-tracker|stop")).to.have.length(1);
        expect(calls.filter((c) => c === "plugin:run-tracker|start")).to.have.length(2);
      });
    });

    it("relays proximity reps from the plugin and stops listening", async () => {
      let emit: () => void = () => {};
      let unlistened = 0;
      const commands: string[] = [];
      __test.setPlugins({
        events: fake({
          listen: async (_n: string, cb: () => void) => {
            emit = cb;
            return () => void unlistened++;
          },
        }) as never,
      });
      __test.setInvoke(async (c) => void commands.push(c));
      const { sent, reply } = collect();
      tauriPost("PROXIMITY_COUNT_START", {}, reply);
      await wait(5);
      emit();
      expect(sent.map((e) => e.eventType)).to.deep.equal(["PROXIMITY_REP"]);
      tauriPost("PROXIMITY_COUNT_STOP", {}, reply);
      await wait(5);
      expect(unlistened).to.be.greaterThan(0);
      expect(commands).to.include("plugin:proximity|start");
      expect(commands).to.include("plugin:proximity|stop");
    });
  });
});
