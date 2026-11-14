import { get, onValue, ref, remove, set } from 'firebase/database';
import type { PublicQuestion } from '../shared/types';
import { getFirebaseClients } from '../firebase/client';
import { requireHost } from '../firebase/auth';
import { key } from './model';
export interface PrivateQuestion {
  id: string; roundId: string; prompt: string; answer: string; basePoints: number;
  category?: string; imageUrl?: string; subjectHostId?: string;
  /** Picture uploaded by the host, shrunk in the browser and stored as a data URL in this host-only record. Never copied into public session state. */
  imageData?: string;
  /** Jeopardy tile: how it plays. 'hints' shows the 4 clues one at a time. */
  kind?: 'text' | 'image' | 'hints';
  hints?: string[];
  /** Jeopardy column (0–4) so the board keeps Sejal's category order. */
  col?: number;
}
export const MAX_IMAGE_DATA = 450_000;
export function validateQuestion(input: unknown): PrivateQuestion {
  if (!input || typeof input !== 'object') throw new Error('Question must be an object');
  const q = input as Record<string, unknown>;
  const text = (name: string, limit: number) => {
    if (typeof q[name] !== 'string' || !(q[name] as string).trim() || (q[name] as string).length > limit) throw new Error(`Invalid ${name}`);
    return (q[name] as string).trim();
  };
  const result: PrivateQuestion = { id: key(text('id', 128)), roundId: key(text('roundId', 128)), prompt: text('prompt', 4000), answer: text('answer', 4000), basePoints: Number(q.basePoints) };
  if (!Number.isSafeInteger(result.basePoints) || result.basePoints <= 0 || result.basePoints > 100000) throw new Error('Invalid basePoints');
  for (const field of ['category', 'imageUrl', 'subjectHostId'] as const) if (q[field] !== undefined && q[field] !== '') result[field] = text(field, 2000);
  if (q.kind !== undefined && q.kind !== '') { if (!['text', 'image', 'hints'].includes(q.kind as string)) throw new Error('Invalid kind'); result.kind = q.kind as PrivateQuestion['kind']; }
  if (q.col !== undefined && q.col !== '') { const col = Number(q.col); if (!Number.isInteger(col) || col < 0 || col > 9) throw new Error('Invalid column'); result.col = col; }
  if (q.hints !== undefined) {
    if (!Array.isArray(q.hints) || q.hints.length > 6 || q.hints.some(h => typeof h !== 'string' || h.length > 300)) throw new Error('Invalid hints');
    const hints = (q.hints as string[]).map(h => h.trim()).filter(Boolean); if (hints.length) result.hints = hints;
  }
  if (result.imageUrl && !/^https:\/\//.test(result.imageUrl)) throw new Error('imageUrl must use HTTPS');
  if (q.imageData !== undefined && q.imageData !== '') {
    if (typeof q.imageData !== 'string' || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(q.imageData) || q.imageData.length > MAX_IMAGE_DATA) throw new Error('Picture is invalid or too large');
    result.imageData = q.imageData;
  }
  return result;
}
// Explicit projection: never spread private questions into publicly readable state.
export function publicQuestion(q: PrivateQuestion): PublicQuestion {
  return { id: q.id, roundId: q.roundId, prompt: q.prompt, basePoints: q.basePoints, eligibleTeams: ['A', 'B'], ...(q.category ? { category: q.category } : {}), ...(q.imageUrl ? { imageUrl: q.imageUrl } : {}), ...(q.subjectHostId ? { subjectHostId: q.subjectHostId } : {}) };
}
function bankPath(session: string) { return `privateQuestions/${key(session)}`; }
export async function saveQuestion(session: string, question: unknown) {
  await requireHost(); const q = validateQuestion(question);
  await set(ref(getFirebaseClients().db, `${bankPath(session)}/${q.id}`), q); return q;
}
export async function deleteQuestion(session: string, id: string) {
  await requireHost(); await remove(ref(getFirebaseClients().db, `${bankPath(session)}/${key(id)}`));
}
export async function loadQuestion(session: string, id: string) {
  await requireHost(); return validateQuestion((await get(ref(getFirebaseClients().db, `${bankPath(session)}/${key(id)}`))).val());
}
export function subscribeQuestions(session: string, next: (questions: Record<string, PrivateQuestion>) => void, error: (e: Error) => void) {
  return onValue(ref(getFirebaseClients().db, bankPath(session)), s => next(s.val() ?? {}), error);
}
export function parseImport(source: string, format: 'json' | 'csv'): PrivateQuestion[] {
  let rows: unknown;
  if (format === 'json') rows = JSON.parse(source);
  else {
    const table: string[][] = []; let row: string[] = [], cell = '', quoted = false;
    source = source.replace(/^\uFEFF/, '');
    for (let i = 0; i < source.length; i++) {
      const c = source[i];
      if (c === '"') { if (quoted && source[i + 1] === '"') { cell += '"'; i++; } else quoted = !quoted; }
      else if (!quoted && (c === ',' || c === '\n' || c === '\r')) {
        row.push(cell); cell = '';
        if (c !== ',') { if (c === '\r' && source[i + 1] === '\n') i++; if (row.some(Boolean)) table.push(row); row = []; }
      } else cell += c;
    }
    if (quoted) throw new Error('Unterminated CSV quote');
    row.push(cell); if (row.some(Boolean)) table.push(row);
    const header = table.shift(); if (!header) throw new Error('Missing CSV header');
    if (new Set(header).size !== header.length) throw new Error('Duplicate CSV header');
    rows = table.map(r => { if (r.length !== header.length) throw new Error('CSV column count mismatch'); return Object.fromEntries(header.map((h, i) => [h, r[i]])); });
  }
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > 1000) throw new Error('Expected 1–1000 questions');
  const questions = rows.map(validateQuestion);
  if (new Set(questions.map(q => q.id)).size !== questions.length) throw new Error('Duplicate question ID');
  return questions;
}
export async function importQuestions(session: string, source: string, format: 'json' | 'csv') {
  await requireHost(); const questions = parseImport(source, format);
  // One atomic update, preserving questions not included in this import.
  const { update } = await import('firebase/database');
  await update(ref(getFirebaseClients().db, bankPath(session)), Object.fromEntries(questions.map(q => [q.id, q])));
  return questions.length;
}
