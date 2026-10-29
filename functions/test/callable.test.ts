import { expect } from "chai";

import { RateLimiter } from "../src/lib/callable.js";

describe("RateLimiter", () => {
  it("allows up to the limit per uid within a minute", () => {
    const limiter = new RateLimiter(3);
    const results = [0, 1, 2, 3].map((i) => limiter.take("a", 1_000 + i));
    expect(results).to.deep.equal([true, true, true, false]);
  });

  it("counts each uid separately", () => {
    const limiter = new RateLimiter(1);
    expect(limiter.take("a", 0)).to.equal(true);
    expect(limiter.take("b", 0)).to.equal(true);
    expect(limiter.take("a", 1)).to.equal(false);
  });

  it("opens a new window after a minute", () => {
    const limiter = new RateLimiter(1);
    limiter.take("a", 0);
    expect(limiter.take("a", 59_999)).to.equal(false);
    expect(limiter.take("a", 60_000)).to.equal(true);
  });
});
