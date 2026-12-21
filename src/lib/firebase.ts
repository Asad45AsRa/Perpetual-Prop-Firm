import { getApps, initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, signInWithPopup } from "firebase/auth";

// Public web config (safe to ship to the browser).
const firebaseConfig = {
  apiKey: "AIzaSyCiTvDY9QaRU2sTUjnPHtqi3T1umjNO3kM",
  authDomain: "prepaye-e450d.firebaseapp.com",
  projectId: "prepaye-e450d",
  storageBucket: "prepaye-e450d.firebasestorage.app",
  messagingSenderId: "311977477810",
  appId: "1:311977477810:web:edcad2be01269393c1abab",
};

const auth = getAuth(getApps()[0] ?? initializeApp(firebaseConfig));

/** Opens the Google popup and returns the Firebase ID token plus a suggested username. */
export async function getGoogleAccount() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  const { user } = await signInWithPopup(auth, provider);
  const name = (user.email ?? "").split("@")[0].replace(/[^A-Za-z0-9_]/g, "").slice(0, 20);
  return { idToken: await user.getIdToken(), username: name.length >= 3 ? name : undefined };
}