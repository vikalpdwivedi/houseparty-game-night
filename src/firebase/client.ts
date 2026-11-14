import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, type Auth } from 'firebase/auth';
import { getDatabase, connectDatabaseEmulator, type Database } from 'firebase/database';
let emulatorsConnected = false;
export function getFirebaseClients(): { app: FirebaseApp; auth: Auth; db: Database } {
  const config = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
  };
  if (!config.apiKey || !config.databaseURL) throw new Error('Missing Firebase configuration in .env.local');
  const app = getApps()[0] || initializeApp(config);
  const auth = getAuth(app), db = getDatabase(app);
  if (import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true' && !emulatorsConnected) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099');
    connectDatabaseEmulator(db, '127.0.0.1', 9000);
    emulatorsConnected = true;
  }
  return { app, auth, db };
}
