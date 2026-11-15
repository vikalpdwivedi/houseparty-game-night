import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ConnBadge, Gate, joinUrl } from '../src/components/common';
import { toUi } from '../src/components/liveSession';
import { fixture } from './fixture';

test('QR target uses current origin and session join route', () => {
  Object.defineProperty(globalThis, 'location', { configurable: true, value: { origin: 'https://dummy.invalid' } });
  try { assert.equal(joinUrl('DUMMYROOM'), 'https://dummy.invalid/join/DUMMYROOM'); }
  finally { Reflect.deleteProperty(globalThis, 'location'); }
});

test('view model ignores an old winner after question instance changes', () => {
  const r = fixture();
  assert.equal(toUi(r).buzz.winner?.playerUid, 'alice');
  r.state.currentQuestionInstanceId = 'fresh-instance';
  assert.equal(toUi(r).buzz.winner, null);
  assert.equal(toUi(r).buzz.open, true);
  r.state.phase = 'scored';
  assert.equal(toUi(r).buzz.open, false);
});

test('connection and session gates render explicit offline, missing and error feedback', () => {
  const render = (node: ReturnType<typeof createElement>) => renderToStaticMarkup(node);
  assert.match(render(createElement(ConnBadge, { conn: 'offline' })), /Offline.*reconnecting/);
  assert.match(render(createElement(Gate, { state: undefined, error: null })), /Connecting/);
  assert.match(render(createElement(Gate, { state: null, error: null })), /Session not found/);
  assert.match(render(createElement(Gate, { state: null, error: 'Dummy denied' })), /Dummy denied/);
});
