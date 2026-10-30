import { expect } from "chai";
import { Validator } from "jsonschema";

import { appearanceSchema } from "../src/hunters/body.js";
import { APPEARANCE_CATALOG, buildFromBmi, DEFAULT_APPEARANCE } from "../src/program/avatar.js";

describe("3D avatar build (phase 10)", () => {
  it("maps BMI band edges to builds", () => {
    const at = (b: number) => buildFromBmi(b).build;
    expect([15, 18.4, 18.5, 24.9, 25, 29.9, 30, 40].map(at)).to.deep.equal([
      "lean",
      "lean",
      "fit",
      "fit",
      "heavier",
      "heavier",
      "heaviest",
      "heaviest",
    ]);
  });

  it("blends the shape keys continuously", () => {
    expect(buildFromBmi(15)).to.include({ lean: 1, heavy: 0 });
    expect(buildFromBmi(22)).to.include({ lean: 0, heavy: 0 });
    expect(buildFromBmi(25)).to.include({ heavy: 0 });
    expect(buildFromBmi(30)).to.include({ heavy: 0.5 });
    expect(buildFromBmi(40)).to.include({ heavy: 1 });
    expect(buildFromBmi(27.5).heavy).to.be.within(0.2, 0.3);
    expect(buildFromBmi(12)).to.include({ lean: 1 });
    expect(buildFromBmi(55)).to.include({ heavy: 1 });
  });
});

describe("appearance schema (phase 10)", () => {
  const v = new Validator();
  const ok = (a: unknown) => v.validate(a, appearanceSchema).valid;

  it("accepts the defaults and every catalogue option", () => {
    expect(ok(DEFAULT_APPEARANCE)).to.equal(true);
    for (const h of APPEARANCE_CATALOG.hairStyles) expect(ok({ ...DEFAULT_APPEARANCE, hairStyle: h.id })).to.equal(true);
    for (const f of APPEARANCE_CATALOG.facialHair) expect(ok({ ...DEFAULT_APPEARANCE, facialHair: f.id })).to.equal(true);
    expect(ok({ ...DEFAULT_APPEARANCE, hairColor: "#a1b2c3" })).to.equal(true);
  });

  it("rejects unknown ids, bad colours and extra fields", () => {
    expect(ok({ ...DEFAULT_APPEARANCE, hairStyle: "mohawk" })).to.equal(false);
    expect(ok({ ...DEFAULT_APPEARANCE, eyeColor: "red" })).to.equal(false);
    expect(ok({ ...DEFAULT_APPEARANCE, skinTone: "#FFF" })).to.equal(false);
    expect(ok({ ...DEFAULT_APPEARANCE, heightCm: 180 })).to.equal(false);
    const { base: _base, ...missing } = DEFAULT_APPEARANCE;
    expect(ok(missing)).to.equal(false);
  });
});
