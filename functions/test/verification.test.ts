import { expect } from "chai";

import { analyzeTrack, encodePolyline, paceClass, type TrackSummary } from "../src/program/gps.js";
import { checkRepTiming } from "../src/program/reps.js";
import { judgeTrial, trialBlock, TRIALS } from "../src/program/trials.js";
import { drive, teleport, track, walk1k } from "./fixtures/tracks.js";

describe("GPS track checks", () => {
  it("measures a real walk and classes its pace", () => {
    const r = analyzeTrack({ points: walk1k(), steps: 1400, mockedCount: 0 });
    expect(r.ok).to.equal(true);
    const s = r as TrackSummary;
    expect(s.distanceKm).to.be.within(0.95, 1.1);
    // 1.4 m/s is about 12 min/km: a walk, not yet a brisk walk.
    expect(s.paceClass).to.equal("walk");
    expect(s.route).to.be.a("string").and.not.equal("");
  });

  it("rejects a drive", () => {
    expect(analyzeTrack({ points: drive(), steps: null, mockedCount: 0 })).to.deep.equal({ ok: false, reason: "vehicle" });
  });

  it("rejects a teleport", () => {
    expect(analyzeTrack({ points: teleport(), steps: 1400, mockedCount: 0 })).to.deep.equal({ ok: false, reason: "teleport" });
  });

  it("rejects mocked locations", () => {
    expect(analyzeTrack({ points: walk1k(), steps: 1400, mockedCount: 3 })).to.deep.equal({ ok: false, reason: "mocked" });
  });

  it("rejects distance with almost no steps", () => {
    expect(analyzeTrack({ points: walk1k(), steps: 40, mockedCount: 0 })).to.deep.equal({ ok: false, reason: "no-steps" });
  });

  it("accepts a walk when no step data is available", () => {
    expect(analyzeTrack({ points: walk1k(), steps: null, mockedCount: 0 }).ok).to.equal(true);
  });

  it("drops inaccurate fixes before measuring", () => {
    const pts = walk1k().map((p, i) => (i % 2 ? { ...p, acc: 80 } : p));
    const r = analyzeTrack({ points: pts, steps: null, mockedCount: 0 }) as TrackSummary;
    expect(r.distanceKm).to.be.within(0.95, 1.1);
  });

  it("does not count standing still as distance, and reports the stop", () => {
    const r = analyzeTrack({
      points: track([{ speed: 1.4, seconds: 300 }, { speed: 0, seconds: 120 }, { speed: 1.4, seconds: 300 }]),
      steps: null,
      mockedCount: 0,
    }) as TrackSummary;
    expect(r.distanceKm).to.be.within(0.8, 0.9);
    expect(r.longestStopSeconds).to.be.within(110, 125);
  });

  it("classes pace bands", () => {
    expect(paceClass(5 * 60)).to.equal("run");
    expect(paceClass(7 * 60)).to.equal("jog");
    expect(paceClass(10 * 60)).to.equal("brisk-walk");
    expect(paceClass(14 * 60)).to.equal("walk");
  });

  it("encodes polylines like Google's reference", () => {
    // From the Google polyline algorithm documentation.
    const pts = [
      { lat: 38.5, lng: -120.2 },
      { lat: 40.7, lng: -120.95 },
      { lat: 43.252, lng: -126.453 },
    ];
    expect(encodePolyline(pts)).to.equal("_p~iF~ps|U_ulLnnqC_mqNvxq`@");
  });
});

describe("rep timing", () => {
  const human = [0, 1900, 3650, 5800, 7400, 9500, 11150, 13300, 15000, 17200];

  it("counts human-paced reps", () => {
    expect(checkRepTiming(human)).to.deep.equal({ ok: true, counted: 10 });
  });

  it("drops reps faster than 0.6 s", () => {
    expect(checkRepTiming([0, 300, 1500, 1700, 3000])).to.deep.equal({ ok: true, counted: 3 });
  });

  it("rejects perfectly even timing", () => {
    expect(checkRepTiming(Array.from({ length: 12 }, (_, i) => i * 1500))).to.deep.equal({ ok: false, reason: "robotic" });
  });

  it("rejects out-of-order times", () => {
    expect(checkRepTiming([0, 2000, 1000])).to.deep.equal({ ok: false, reason: "unordered" });
  });
});

describe("rank-up trials", () => {
  const base = { phase: 1, lowImpact: false, level: 6, trainedDaysInPhase: 10, lastTrialDate: null, today: "2026-10-29" };

  it("opens when level and trained days are both reached", () => {
    expect(trialBlock(base)).to.equal(null);
    expect(trialBlock({ ...base, level: 5 })).to.equal("level");
    expect(trialBlock({ ...base, trainedDaysInPhase: 9 })).to.equal("days");
    expect(trialBlock({ ...base, lastTrialDate: "2026-10-29" })).to.equal("attempted-today");
  });

  it("keeps low-impact hunters on walking phases and stops at phase 7", () => {
    expect(trialBlock({ ...base, phase: 2, level: 11, lowImpact: true })).to.equal("low-impact");
    expect(trialBlock({ ...base, phase: 7, level: 90 })).to.equal("max-phase");
  });

  it("judges distance, time and stops", () => {
    const run = (distanceKm: number, totalSeconds: number, longestStopSeconds = 0) =>
      ({ ok: true, distanceKm, totalSeconds, longestStopSeconds }) as TrackSummary;
    expect(judgeTrial(TRIALS[1], run(2.05, 24 * 60))).to.deep.equal({ passed: true });
    expect(judgeTrial(TRIALS[1], run(1.9, 20 * 60))).to.deep.equal({ passed: false, reason: "distance" });
    expect(judgeTrial(TRIALS[1], run(2.1, 26 * 60))).to.deep.equal({ passed: false, reason: "time" });
    expect(judgeTrial(TRIALS[3], run(1.0, 7 * 60, 40))).to.deep.equal({ passed: false, reason: "stopped" });
  });
});
