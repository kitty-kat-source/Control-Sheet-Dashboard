import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BUNDLE_DENY_LIST,
  findDeniedMatches,
} from '../scripts/check-bundle-secrets.mjs';

describe('check-bundle-secrets helpers', () => {
  it('exports a non-empty deny list', () => {
    assert.ok(BUNDLE_DENY_LIST.length >= 5);
  });

  it('flags known sensitive markers', () => {
    const hits = findDeniedMatches(
      'payload with Aaron Pick and drive.google.com/drive/folders/abc'
    );
    assert.deepEqual(hits.sort(), [
      'Aaron Pick',
      'drive.google.com/drive/folders/',
    ].sort());
  });

  it('passes clean synthetic text', () => {
    const hits = findDeniedMatches(
      'Sample App A Owner One https://example.com/evidence/sample-a-q1'
    );
    assert.deepEqual(hits, []);
  });
});
