import { expect } from "chai";

import { __test, describe as describeError, isTauri, tauriPost } from "../../src/lib/native/tauri";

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
});
