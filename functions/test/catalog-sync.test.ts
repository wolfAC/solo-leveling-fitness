import { expect } from "chai";
import { readFileSync, readdirSync } from "node:fs";

describe("catalog sync", () => {
  it("web/src/data matches functions/src/catalog (run `pnpm sync:catalog`)", () => {
    const from = new URL("../src/catalog/", import.meta.url);
    const to = new URL("../../web/src/data/", import.meta.url);
    for (const file of readdirSync(from).filter((f) => f.endsWith(".json"))) {
      expect(readFileSync(new URL(file, to), "utf8"), file).to.equal(readFileSync(new URL(file, from), "utf8"));
    }
  });
});
