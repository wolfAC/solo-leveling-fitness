import { expect } from "chai";

import { buildFromBmi, heightScale, muscleFor, publicBody } from "../src/lib/avatar";
import { bodyCheckDue, type Hunter } from "../src/lib/game";

const DAY = 86_400_000;

describe("avatar helpers (phase 10)", () => {
  it("matches the server's build bands", () => {
    expect([17, 22, 27, 33].map((b) => buildFromBmi(b).build)).to.deep.equal(["lean", "fit", "heavier", "heaviest"]);
  });

  it("scales height against 175 cm, within the onboarding range", () => {
    expect(heightScale(175)).to.equal(1);
    expect(heightScale(140)).to.be.closeTo(0.8, 1e-9);
    expect(heightScale(210)).to.be.closeTo(1.2, 1e-9);
    expect(heightScale(90)).to.equal(heightScale(120));
  });

  it("grows muscle with strength, vitality and rank", () => {
    const fresh = muscleFor({ rank: "E", stats: { strength: 10, vitality: 10 } } as Hunter);
    const trained = muscleFor({ rank: "C", stats: { strength: 60, vitality: 50 } } as Hunter);
    const monarch = muscleFor({ rank: "S", stats: { strength: 120, vitality: 120 } } as Hunter);
    expect(fresh).to.equal(0);
    expect(trained).to.be.greaterThan(fresh);
    expect(monarch).to.equal(1);
  });

  it("hides the real body from others unless shared", () => {
    expect(publicBody(false, 160, 31)).to.deep.equal({ heightCm: 175, bmi: 22 });
    expect(publicBody(true, 160, 31)).to.deep.equal({ heightCm: 160, bmi: 31 });
  });
});

describe("monthly body check due (phase 10)", () => {
  const base = { awakeningStartedOn: "2026-11-01", lastWeighInDate: "2026-11-01" } as Hunter;

  it("is due 30 days after the last check, and not before", () => {
    const h = { ...base, lastBodyCheckAt: Date.UTC(2026, 10, 1) } as Hunter;
    expect(bodyCheckDue(h, Date.UTC(2026, 10, 30))).to.equal(false);
    expect(bodyCheckDue(h, Date.UTC(2026, 11, 1))).to.equal(true);
  });

  it("clears once a check is logged", () => {
    const h = { ...base, lastBodyCheckAt: Date.UTC(2026, 11, 1) } as Hunter;
    expect(bodyCheckDue(h, Date.UTC(2026, 11, 1) + DAY)).to.equal(false);
  });

  it("counts from the last weigh-in for hunters from before phase 10", () => {
    expect(bodyCheckDue({ ...base, lastWeighInDate: "2026-10-01" } as Hunter, Date.UTC(2026, 10, 1))).to.equal(true);
    expect(bodyCheckDue(base, Date.UTC(2026, 10, 15))).to.equal(false);
  });
});
