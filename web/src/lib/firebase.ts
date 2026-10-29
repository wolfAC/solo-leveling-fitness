"use client";

import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { CustomProvider, initializeAppCheck, ReCaptchaV3Provider } from "firebase/app-check";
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

import { isNative } from "@/lib/native/bridge";
import { nativeAppCheckToken } from "@/lib/native/capabilities";

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

const useEmulators = process.env.NEXT_PUBLIC_USE_EMULATORS === "true";
const recaptchaSiteKey = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY;

/**
 * Every callable enforces App Check (docs/PLAN.md → Decision 6). The shell
 * attests natively and hands tokens over the bridge; browsers use reCAPTCHA
 * v3. The emulator skips it, and a build without a site key sends no token,
 * so its calls are rejected.
 */
function appCheckProvider(): CustomProvider | ReCaptchaV3Provider | null {
  if (useEmulators) return null;
  if (isNative()) {
    return new CustomProvider({
      getToken: async () => {
        const { token, expireTimeMillis } = await nativeAppCheckToken();
        return { token, expireTimeMillis };
      },
    });
  }
  return recaptchaSiteKey ? new ReCaptchaV3Provider(recaptchaSiteKey) : null;
}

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
  const provider = reused ? null : appCheckProvider();
  if (provider) initializeAppCheck(app, { provider, isTokenAutoRefreshEnabled: true });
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
