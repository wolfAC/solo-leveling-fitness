import { expect } from "chai";

import { describe as describeError, isTauri, tauriPost } from "../../src/lib/native/tauri";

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
});
