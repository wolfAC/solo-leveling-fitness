import { expect } from "chai";

describe("functions package", () => {
  it("loads the entry point", async () => {
    await import("../src/index.js");
    expect(true).to.equal(true);
  });
});
