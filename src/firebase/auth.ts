import { browserLocalPersistence, setPersistence, signInAnonymously, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { get, ref } from 'firebase/database';
import { getFirebaseClients } from './client';

export async function signInPlayer() {
  const { auth } = getFirebaseClients();
  await setPersistence(auth, browserLocalPersistence);
  await auth.authStateReady();
  return auth.currentUser ?? (await signInAnonymously(auth)).user;
}
export async function signInHost(email: string, password: string) {
  const { auth, db } = getFirebaseClients();
  await setPersistence(auth, browserLocalPersistence);
  const { user } = await signInWithEmailAndPassword(auth, email, password);
  if ((await get(ref(db, `hostAllowlist/${user.uid}`))).val() !== true) {
    await signOut(auth);
    throw new Error('This account is not an allowlisted host. Ask the Firebase project administrator.');
  }
  return user;
}
export async function requireHost() {
  const { auth, db } = getFirebaseClients();
  await auth.authStateReady();
  if (!auth.currentUser || !(await get(ref(db, `hostAllowlist/${auth.currentUser.uid}`))).val()) throw new Error('Host authentication required');
  return auth.currentUser.uid;
}
export function signOutUser() { return signOut(getFirebaseClients().auth); }
