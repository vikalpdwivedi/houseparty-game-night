# Firebase setup (Spark, classic Hosting)

Use the project owner's Firebase/Google account for administrative steps. Never put Admin SDK or service-account keys in the browser or repository.

1. Firebase Console → Add project (or select the existing project), Spark plan. Add a Web app in Project settings → General → Your apps. Copy the web SDK config into `.env.local` using `.env.example`; set all five fields, especially the exact RTDB databaseURL. Web config is public, rules are the security boundary. Keep `.env.local` untracked.
2. Build → Authentication → Get started → Sign-in method: enable Anonymous and Email/Password. In Settings → Authorized domains, add the deployed domain and localhost for local development if absent.
3. Authentication → Users → Add user: manually create Sejal's email/password account. Copy that user's Authentication UID. Use a strong password and share it privately. Other accounts may exist but get no host privilege.
4. Build → Realtime Database → Create database. Choose the region and start in locked mode. In Data, add root child `hostAllowlist`, then its child whose key is Sejal's exact UID and whose value is boolean `true` (not the string "true"). Result: `/hostAllowlist/<uid>: true`. Only Firebase Console/project administrators can provision hosts; client rules deny allowlist writes. To revoke host access, delete that UID child. Verify rules with a contestant account.
5. In this worktree, install Node (20+; tested version recorded in verification), Java 21 for emulators, then:

```sh
npm install
npx firebase login
npx firebase use --add
# Select the existing project and give it a local alias.
npm run build
npm run test:emulator
npx firebase deploy --only database
```

Inspect the selected Firebase project before deploying. These rules intentionally expose only session state, not the private bank. Do not switch to public test-mode rules. No deployment is performed by the engine implementation task.

6. Wire UI using src/game/README.md. On Sejal's host route, sign in, create the session, then author/import questions. Private bank path is `/privateQuestions/<sessionId>/<questionId>`. Do not seed real answers in source or public assets. Host UIDs are project-wide administrators across all sessions; this app assumes a single household.
7. Only after UI integration and acceptance tests:

```sh
npm run build
npx firebase deploy --only hosting
```

Hosting serves `dist` with SPA rewrites; `/tv/:sessionId`, `/host/:sessionId`, and `/join/:sessionId` share one origin.

### Production build configuration

Create `.env.local` in the exact project/worktree directory where `npm run build` runs. Use the five `VITE_FIREBASE_*` names in `.env.example` (including `VITE_FIREBASE_API_KEY` and `VITE_FIREBASE_DATABASE_URL`), and explicitly set `VITE_USE_FIREBASE_EMULATORS=false`. Names such as `VITE_API_KEY` are not read by the client. Vite embeds values at build time: changing the file requires rebuilding before deploying. The Vite build preflight rejects missing/blank required values and any emulator setting other than `false`; it reports variable names only. Keep `.env.local` ignored and never print its values during verification.

For the production project, deploy Hosting only with `npx firebase deploy --only hosting --project houseparty-game-night`. Verify the rendered TV and Join routes in a JavaScript-capable browser after deployment; HTTP 200 alone does not verify Firebase initialization.

## Local emulation

`npm run test:emulator` uses project `demo-houseparty`, port 9000, isolated from production, and mocked auth contexts for security tests. It needs network on first run to download the emulator JAR. `npm test` alone skips emulator cases.

For manual Auth + RTDB emulation, run `npx firebase emulators:start --only auth,database --project demo-houseparty`. Set `.env.local` to demo web config (`VITE_FIREBASE_PROJECT_ID=demo-houseparty`, nonempty demo API key, authDomain `demo-houseparty.firebaseapp.com`, databaseURL `https://demo-houseparty-default-rtdb.firebaseio.com`, nonempty appId), and `VITE_USE_FIREBASE_EMULATORS=true`. Restart Vite. Create the host account in the Auth emulator via SDK or REST API, then seed its UID in the database emulator with an admin/emulator REST request (never production client privileges). Automated tests seed through rules-disabled test contexts. Remove emulator flag before production build. Browser emulator wiring uses loopback; do not expect physical phones to connect to the computer through 127.0.0.1.

## Required acceptance before claiming multiplayer complete

- Integrate all three routes with services; existing starter UI is mock-only.
- Two real phones join different teams, race; exactly one confirmed winner; no premature local win. Host resets; stale taps fail; an incorrect team's next attempt fails unless explicitly reset, and duplicate adjudications cannot score twice.
- Host scores/reveals, switches between at least two round modules (including repeated module instances), then refresh every route. Score, question, round, roster, used questions and card consumption recover.
- An anonymous contestant cannot read private questions, claim host, write another roster entry or change scores. Test with production rules as well as emulator.
- Verify Auth persistence, offline/disconnect/reconnect UX, pending/rejected buzz handling, host sign-out, and real device layout.

The engine tests do not substitute for these UI/device checks. No real Firebase project credentials or deployment are assumed.

## Implementation verification — November 13, 2026

Executed with Node 24.22.2 and Java 21: production TypeScript/Vite build, pure reducer/import/normalization tests, and Database Emulator tests using the actual rules. Coverage includes two concurrent transaction buzzes with exactly one commit, protected private reads/host allowlist/scoring, roster ownership and valid teams, closed/stale-round buzz rejection, second-team reset, duplicate scoring and reload from a fresh client context. Emulator authentication is mocked; real Anonymous/Email+Password sign-in, production deployment, UI integration and physical-phone recovery remain unverified.

Security model follows Firebase's cascading rule grants and emulator guidance: https://firebase.google.com/docs/database/security/get-started and https://firebase.google.com/docs/rules/unit-tests .
