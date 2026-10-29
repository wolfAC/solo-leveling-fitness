"use client";

import { useEffect, useState } from "react";

import { devClockSkew } from "@/lib/auth";

/** Server-aligned clock: the browser clock plus the emulator's dev offset. */
export function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now() + devClockSkew());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now() + devClockSkew()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}
