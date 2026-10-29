"use client";

import { useEffect } from "react";

import { haptic } from "@/lib/native/capabilities";

/**
 * Eerie Penalty Zone drone made with Web Audio, so no sound files ship.
 * Browsers only allow audio after a tap, so callers turn it on from the
 * "Enter" button. Haptic pulses come from the shell in the app, and from
 * navigator.vibrate in browsers that have it.
 */
export function usePenaltyAmbience(on: boolean): void {
  useEffect(() => {
    if (!on) return;
    let ctx: AudioContext | null = null;
    try {
      ctx = new AudioContext();
      const out = ctx.createGain();
      out.gain.value = 0.06;
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 380;
      filter.connect(out).connect(ctx.destination);

      // Two detuned low saws beat against each other.
      for (const freq of [55, 58.3]) {
        const osc = ctx.createOscillator();
        osc.type = "sawtooth";
        osc.frequency.value = freq;
        osc.connect(filter);
        osc.start();
      }
      // A slow swell on the volume.
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = 0.18;
      depth.gain.value = 0.03;
      lfo.connect(depth).connect(out.gain);
      lfo.start();
    } catch {
      ctx = null; // No Web Audio: stay silent.
    }

    const buzz = () => haptic("penalty");
    buzz();
    const id = setInterval(buzz, 6_000);

    return () => {
      clearInterval(id);
      navigator.vibrate?.(0);
      void ctx?.close();
    };
  }, [on]);
}

const MUTE_KEY = "penalty-muted";

export function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeMuted(muted: boolean): void {
  try {
    localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch {
    // Private mode or blocked storage: the toggle just won't persist.
  }
}
