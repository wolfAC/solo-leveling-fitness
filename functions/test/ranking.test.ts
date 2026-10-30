import { expect } from "chai";

import { DEFAULT_APPEARANCE } from "../src/program/avatar.js";
import { addRankedXp, buildBoard, emptyRankState, power, RANKED_XP_DAILY_CAP, weekIdFor } from "../src/program/ranking.js";

describe("rankings", () => {
  it("names ISO weeks in UTC, including the year boundary", () => {
    expect(weekIdFor(Date.UTC(2026, 9, 29))).to.equal("2026-W44"); // Thu 29 Oct 2026
    expect(weekIdFor(Date.UTC(2026, 10, 1, 23, 59))).to.equal("2026-W44"); // Sun night
    expect(weekIdFor(Date.UTC(2026, 10, 2))).to.equal("2026-W45"); // Mon 00:00 UTC
    expect(weekIdFor(Date.UTC(2027, 0, 1))).to.equal("2026-W53"); // Fri 1 Jan 2027
    expect(weekIdFor(Date.UTC(2025, 11, 29))).to.equal("2026-W01"); // Mon 29 Dec 2025
  });

  it("caps ranked XP per day and resets the day and the week", () => {
    const now = Date.UTC(2026, 10, 3, 6);
    let { state, counted } = addRankedXp(emptyRankState(), 500, "2026-11-03", now);
    expect(counted).to.equal(500);
    ({ state, counted } = addRankedXp(state, 500, "2026-11-03", now));
    expect(counted).to.equal(RANKED_XP_DAILY_CAP - 500);
    expect(state.day.xp).to.equal(RANKED_XP_DAILY_CAP);
    ({ state, counted } = addRankedXp(state, 50, "2026-11-04", now + 86_400_000));
    expect(counted).to.equal(50);
    expect(state.week).to.deep.equal({ id: "2026-W45", xp: 650 });
    ({ state } = addRankedXp(state, 10, "2026-11-09", Date.UTC(2026, 10, 9, 6)));
    expect(state.week).to.deep.equal({ id: "2026-W46", xp: 10 });
    expect(state.xp).to.equal(660);
  });

  it("computes power from ranked XP and the shadow army", () => {
    expect(power(1234, 45)).to.equal(123 + 45);
  });

  it("shows movement since last week", () => {
    const row = (uid: string) => ({ uid, displayName: uid, title: null, rank: "E", level: 1, power: 1, weeklyXp: 0, shadowCount: 0, country: null, stats: {}, appearance: DEFAULT_APPEARANCE, build: null });
    const board = buildBoard([row("a"), row("b"), row("c")], { a: 2, b: 2, z: 1 });
    expect(board.map((e) => e.change)).to.deep.equal([1, 0, null]);
  });
});
