import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import { getDatabase, type Database } from 'firebase/database';
const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};
export function getFirebaseClients(): { app: FirebaseApp; auth: Auth; db: Database } {
  if (!config.apiKey || !config.databaseURL) throw new Error('Missing Firebase configuration in .env.local');
  const app = getApps()[0] || initializeApp(config);
  return { app, auth: getAuth(app), db: getDatabase(app) };
}
