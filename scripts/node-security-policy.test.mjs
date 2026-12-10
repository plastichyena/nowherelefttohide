import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { assertSecureNodeVersion } from './node-security-policy.mjs';

test('portable rejects pre-security runtimes, EOL lines, prereleases and unassessed majors', () => {
  for (const version of ['v22.14.0', 'v22.23.5', 'v24.23.9', 'v26.14.9', 'v20.20.2', 'v25.9.0', 'v27.0.0', 'v26.15.0-rc.1', 'garbage']) {
    assert.throws(() => assertSecureNodeVersion(version), /Unsupported bundled Node/);
  }
});

test('portable accepts the security releases and later patches in assessed LTS lines', () => {
  for (const version of ['v22.24.0', 'v22.24.1', 'v24.24.0', 'v24.24.1', 'v26.15.0', 'v26.15.1']) {
    assert.doesNotThrow(() => assertSecureNodeVersion(version));
  }
  const pinned = readFileSync(new URL('../.node-version', import.meta.url), 'utf8').trim();
  assert.doesNotThrow(() => assertSecureNodeVersion(pinned));
});
