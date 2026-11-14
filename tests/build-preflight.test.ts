import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { execFileSync } from 'node:child_process';

test('hosting preflight rejects missing configuration and emulator builds without exposing values', async () => {
  const cwd = await mkdtemp(join(tmpdir(),'houseparty-preflight-'));
  try {
    const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('VITE_')));
    const dummy = Object.fromEntries(['API_KEY','AUTH_DOMAIN','DATABASE_URL','PROJECT_ID','APP_ID'].map(k => [`VITE_FIREBASE_${k}`,'dummy-sensitive-sentinel']));
    for (const [env, expected] of [
      [clean, /Missing Firebase build configuration/],
      [{...clean,...dummy,VITE_USE_FIREBASE_EMULATORS:'true'}, /require VITE_USE_FIREBASE_EMULATORS=false/],
      [{...clean,...dummy}, /require VITE_USE_FIREBASE_EMULATORS=false/],
    ] as const) {
      let output = '';
      try {
        execFileSync(process.execPath,[resolve('node_modules/vite/bin/vite.js'),'build','--config',resolve('vite.config.ts')],{cwd,env,stdio:'pipe'});
        assert.fail('Invalid hosting configuration accepted');
      } catch (error) {
        output = String((error as {stderr?:Buffer}).stderr ?? error);
      }
      assert.match(output,expected);
      assert.equal(output.includes('dummy-sensitive-sentinel'),false);
    }
  } finally { await rm(cwd,{recursive:true,force:true}); }
});
