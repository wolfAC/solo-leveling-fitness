import type { Firestore } from "firebase-admin/firestore";

/** True only inside the Firebase emulator suite. */
export const isEmulator = process.env.FUNCTIONS_EMULATOR === "true";

const clockRef = (db: Firestore) => db.collection("dev").doc("clock");

/**
 * Server time. In the emulator a stored offset lets `devAdvanceDay` move
 * time forward to play through several days; in production it is Date.now().
 */
export async function serverNow(db: Firestore): Promise<number> {
  if (!isEmulator) return Date.now();
  const offset = ((await clockRef(db).get()).data()?.offsetMs as number | undefined) ?? 0;
  return Date.now() + offset;
}

export async function advanceClock(db: Firestore, ms: number): Promise<number> {
  const current = ((await clockRef(db).get()).data()?.offsetMs as number | undefined) ?? 0;
  await clockRef(db).set({ offsetMs: current + ms });
  return Date.now() + current + ms;
}
