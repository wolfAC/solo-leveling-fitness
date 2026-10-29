"use client";

import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { connectAuthEmulator, getAuth, type Auth } from "firebase/auth";
import {
  connectFirestoreEmulator,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from "firebase/firestore";
import { connectFunctionsEmulator, getFunctions, type Functions } from "firebase/functions";

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

const useEmulators = process.env.NEXT_PUBLIC_USE_EMULATORS === "true";

interface FirebaseClients {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  functions: Functions;
}

let clients: FirebaseClients | undefined;

/**
 * Lazily creates the Firebase clients. Call it only from effects and event
 * handlers: the static export prerenders every page in Node, where there is
 * no API key and nothing should talk to Firebase.
 */
export function firebase(): FirebaseClients {
  if (clients) return clients;

  // Hot reloads re-evaluate this module but keep the app (and its emulator
  // connections, which may only be made once).
  const reused = getApps().length > 0;
  const app = reused ? getApp() : initializeApp(config);
  const auth = getAuth(app);
  // Persistent local cache keeps repeat screen visits off the read bill
  // (docs/COSTS.md → client caching).
  const db = reused
    ? getFirestore(app)
    : initializeFirestore(app, {
        localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
      });
  const functions = getFunctions(app, "asia-south1");

  if (useEmulators && !reused) {
    connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    connectFirestoreEmulator(db, "127.0.0.1", 8080);
    connectFunctionsEmulator(functions, "127.0.0.1", 5001);
  }

  clients = { app, auth, db, functions };
  return clients;
}
