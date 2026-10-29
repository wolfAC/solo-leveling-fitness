import { expect } from "chai";

import { cellOf, distanceBand, geohash, searchCells } from "../src/program/geo.js";
import { ranTogether } from "../src/program/party.js";
import { track } from "./fixtures/tracks.js";

describe("coarse location", () => {
  it("encodes geohashes like the reference implementation", () => {
    expect(geohash(57.64911, 10.40744, 11)).to.equal("u4pruydqqvj");
    expect(geohash(12.9716, 77.5946)).to.equal("tdr1v");
  });

  it("decodes a cell to a centre about 5 km across", () => {
    const c = cellOf("tdr1v");
    expect(c.latErr * 2 * 111_320).to.be.within(4_500, 5_000);
    expect(geohash(c.lat, c.lng)).to.equal("tdr1v");
  });

  it("searches the cell and its eight neighbours", () => {
    const cells = searchCells("tdr1v");
    expect(cells).to.have.length(9);
    expect(cells).to.include("tdr1v");
    for (const c of cells) expect(distanceBand("tdr1v", c)).to.not.equal("< 15 km");
  });

  it("bands distances between cells", () => {
    expect(distanceBand("tdr1v", "tdr1v")).to.equal("< 5 km");
    const far = geohash(12.9716 + 0.125, 77.5946); // ~14 km north
    expect(distanceBand("tdr1v", far)).to.equal("< 15 km");
  });
});

describe("party run overlap", () => {
  const legs = [{ speed: 2.5, seconds: 1200 }];

  it("accepts two runners side by side (one 4 s behind)", () => {
    const r = ranTogether(track(legs, { seed: 1 }), track(legs, { seed: 2, t0: Date.UTC(2026, 9, 29, 0, 30, 4) }));
    expect(r.together).to.equal(true);
    expect(r.medianGapM).to.be.below(50);
  });

  it("rejects runners who started too far apart in time", () => {
    const later = track(legs, { seed: 2, t0: Date.UTC(2026, 9, 29, 0, 45) });
    expect(ranTogether(track(legs), later)).to.include({ together: false });
  });

  it("rejects runners on different routes at the same time", () => {
    const other = track(legs, { seed: 2 }).map((p) => ({ ...p, lat: p.lat + 0.01 })); // ~1.1 km north
    const r = ranTogether(track(legs), other);
    expect(r.together).to.equal(false);
    expect(r.medianGapM).to.be.above(1000);
  });

  it("rejects a short tag-along", () => {
    const short = track([{ speed: 2.5, seconds: 300 }], { seed: 2 });
    expect(ranTogether(track(legs), short).overlap).to.be.below(0.7);
  });
});
