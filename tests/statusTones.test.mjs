import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { resolveStatusTone, STATUS_TONES } from '../src/utils/statusTones.js';

describe('status tones', () => {
  it('maps warn to warning + Missing ticket', () => {
    const tone = resolveStatusTone('warn');
    assert.equal(tone.color, 'warning');
    assert.equal(tone.label, 'Missing ticket');
    assert.equal(tone.icon, 'clock');
  });

  it('falls back to pending for unknown tones', () => {
    assert.equal(resolveStatusTone('nope'), STATUS_TONES.pending);
  });
});
