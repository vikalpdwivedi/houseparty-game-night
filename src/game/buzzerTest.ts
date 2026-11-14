import { get, onValue, ref, runTransaction, serverTimestamp, type Database, type Unsubscribe } from 'firebase/database';
import type { TeamId } from '../shared/types';
import { getFirebaseClients } from '../firebase/client';
import { key, type SessionRecord } from './model';
import { mutateSession, newId } from './session';

export interface TestAttempt { epoch: string; teamId: TeamId; playerUid: string; committedAt: number }
export interface BuzzerTestSnapshot { active: boolean; epoch: string | null; confirmed: Partial<Record<TeamId, TestAttempt>> }
export type TestBuzzResult = { status: 'confirmed' | 'already-confirmed'; attempt: TestAttempt };

export function isPreGame(r: SessionRecord) {
  const s = r.state;
  return !r.control.matchStarted && s.screenId === 'lobby' && s.phase === 'idle' && !s.currentRoundId && !s.currentQuestionInstanceId && !s.publicQuestion && !Object.keys(s.completedQuestionIds ?? {}).length && !Object.keys(s.scoreEvents ?? {}).length;
}
/** Epoch is generated once by the caller, outside transaction retry callbacks. */
export function applyBuzzerTest(r: SessionRecord, action: 'start' | 'reset' | 'stop', epoch?: string) {
  if (action === 'stop') { if (r.control.buzzerTest) r.control.buzzerTest.active = false; return; }
  if (!isPreGame(r)) throw new Error('Buzzer test is only available before the match in the idle lobby');
  if (!epoch) throw new Error('Missing test epoch');
  r.control.buzzerTest = { active: true, epoch: key(epoch) };
}
export function startBuzzerTest(sessionId: string) {
  const epoch = newId(); return mutateSession(sessionId, r => applyBuzzerTest(r, 'start', epoch));
}
export function resetBuzzerTest(sessionId: string) {
  const epoch = newId(); return mutateSession(sessionId, r => applyBuzzerTest(r, 'reset', epoch));
}
export function stopBuzzerTest(sessionId: string) { return mutateSession(sessionId, r => applyBuzzerTest(r, 'stop')); }

function connected(db: Database): Promise<boolean> {
  return new Promise((resolve, reject) => { onValue(ref(db, '.info/connected'), s => resolve(s.val() === true), reject, { onlyOnce: true }); });
}

export async function testBuzz(sessionId: string, epoch: string, teamId: TeamId): Promise<TestBuzzResult> {
  const { auth, db } = getFirebaseClients();
  await auth.authStateReady();
  if (!auth.currentUser) throw new Error('Firebase authentication required');
  return commitTestBuzz(db, sessionId, epoch, teamId, auth.currentUser.uid);
}
/** Rules are authoritative. Explicit DB argument also permits real emulator service tests. */
export async function commitTestBuzz(db: Database, sessionId: string, epoch: string, teamId: TeamId, playerUid: string): Promise<TestBuzzResult> {
  key(sessionId); key(epoch);
  if (teamId !== 'A' && teamId !== 'B') throw new Error('Invalid team');
  if (!(await connected(db))) throw new Error('Offline: test submission unavailable');
  const session = (await get(ref(db, `sessions/${sessionId}`))).val() as SessionRecord | null;
  if (!session || !isPreGame(session) || !session.control.buzzerTest?.active || session.control.buzzerTest.epoch !== epoch) throw new Error('Buzzer test stopped or epoch is stale');
  if (session.state.players?.[playerUid]?.teamId !== teamId) throw new Error('Registered team membership required');
  const target = ref(db, `buzzerTests/${sessionId}/${epoch}/${teamId}`);
  let disposeConnection: Unsubscribe | undefined;
  const disconnected = new Promise<never>((_resolve, reject) => {
    disposeConnection = onValue(ref(db, '.info/connected'), s => {
      if (s.val() !== true) reject(new Error('Offline: confirmation unknown; reconnect to recover'));
    }, reject);
  });
  const pending = runTransaction(target, current => current === null ? { epoch, teamId, playerUid, committedAt: serverTimestamp() } : undefined, { applyLocally: false });
  let result;
  try { result = await Promise.race([pending, disconnected]); }
  finally { disposeConnection?.(); }
  // An aborted transaction may have returned a cached value. Re-read and recheck the
  // descriptor before treating an existing team slot as a confirmed duplicate.
  const attempt = (result.committed ? result.snapshot : await get(target)).val() as TestAttempt | null;
  const current = (await get(ref(db, `sessions/${sessionId}`))).val() as SessionRecord | null;
  if (!(await connected(db))) throw new Error('Offline: confirmation unknown; reconnect to recover');
  if (!current || !isPreGame(current) || !current.control.buzzerTest?.active || current.control.buzzerTest.epoch !== epoch) throw new Error('Buzzer test stopped or epoch is stale');
  if (!attempt || typeof attempt.committedAt !== 'number') throw new Error('Test submission was not confirmed');
  return { status: result.committed ? 'confirmed' : 'already-confirmed', attempt };
}

export function subscribeBuzzerTest(sessionId: string, onUpdate: (snapshot: BuzzerTestSnapshot) => void, onError: (error: Error) => void): Unsubscribe {
  return subscribeBuzzerTestDatabase(getFirebaseClients().db, sessionId, onUpdate, onError);
}
export function subscribeBuzzerTestDatabase(db: Database, sessionId: string, next: (snapshot: BuzzerTestSnapshot) => void, error: (error: Error) => void): Unsubscribe {
  key(sessionId);
  let disposeAttempts: Unsubscribe | undefined;
  let generation = 0;
  let epoch: string | null | undefined;
  let active = false;
  let loaded = false;
  let confirmed: BuzzerTestSnapshot['confirmed'] = {};
  let lastEmission: string | undefined;
  const emit = () => {
    // Silence means loading. An empty set is emitted only after Firebase has
    // delivered the selected epoch (or the session has no test descriptor).
    if (!loaded) return;
    const snapshot: BuzzerTestSnapshot = { active, epoch: epoch ?? null, confirmed };
    const serialized = JSON.stringify(snapshot);
    if (serialized === lastEmission) return;
    lastEmission = serialized;
    next(snapshot);
  };
  const disposeSession = onValue(ref(db, `sessions/${sessionId}`), snapshot => {
    const r = snapshot.val() as SessionRecord | null;
    const descriptor = r?.control.buzzerTest;
    active = !!r && isPreGame(r) && descriptor?.active === true;
    const nextEpoch = descriptor?.epoch ?? null;
    if (nextEpoch === epoch) { emit(); return; }
    const token = ++generation;
    disposeAttempts?.(); disposeAttempts = undefined;
    epoch = nextEpoch;
    loaded = epoch === null;
    confirmed = {};
    if (epoch === null) { emit(); return; }
    disposeAttempts = onValue(ref(db, `buzzerTests/${sessionId}/${key(epoch)}`), attempts => {
      if (token !== generation) return;
      confirmed = attempts.val() ?? {};
      loaded = true;
      emit();
    }, e => { if (token === generation) error(e); });
  }, error);
  return () => { ++generation; disposeSession(); disposeAttempts?.(); };
}
