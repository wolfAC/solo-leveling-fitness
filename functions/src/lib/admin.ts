import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";

/** Shared Admin Firestore; the app is created on first use. */
export function adminDb(): Firestore {
  if (getApps().length === 0) initializeApp();
  return getFirestore();
}

export const hunterRef = (db: Firestore, uid: string) => db.collection("hunters").doc(uid);

export const questRef = (db: Firestore, uid: string, date: string) =>
  hunterRef(db, uid).collection("dailyQuests").doc(date);

export const weighInRef = (db: Firestore, uid: string, date: string) =>
  hunterRef(db, uid).collection("weighIns").doc(date);

export const shadowsCol = (db: Firestore, uid: string) => hunterRef(db, uid).collection("shadows");

export const raidsCol = (db: Firestore, uid: string) => hunterRef(db, uid).collection("raids");

export const partyRef = (db: Firestore, id: string) => db.collection("parties").doc(id);
