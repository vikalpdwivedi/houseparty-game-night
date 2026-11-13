import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig(({ command, mode }) => {
  if (command === 'build') {
    const env = loadEnv(mode, process.cwd(), 'VITE_');
    const required = ['API_KEY', 'AUTH_DOMAIN', 'DATABASE_URL', 'PROJECT_ID', 'APP_ID']
      .map((key) => `VITE_FIREBASE_${key}`);
    const missing = required.filter((key) => !env[key]?.trim());
    if (missing.length) {
      throw new Error(`Missing Firebase build configuration: ${missing.join(', ')}. Set these in .env.local in the build working directory before building.`);
    }
    if (env.VITE_USE_FIREBASE_EMULATORS !== 'false') {
      throw new Error('Hosting builds require VITE_USE_FIREBASE_EMULATORS=false.');
    }
  }
  return { plugins: [react()] };
});
