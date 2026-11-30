import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  looksLikeControlRow,
  normalizeControlRows,
} from '../src/utils/controlRows.js';

describe('looksLikeControlRow', () => {
  it('accepts rows with Control ID', () => {
    assert.equal(looksLikeControlRow({ 'Control ID': '99.02.05_SampleA' }), true);
  });

  it('rejects null and arrays', () => {
    assert.equal(looksLikeControlRow(null), false);
    assert.equal(looksLikeControlRow([]), false);
  });
});

describe('normalizeControlRows', () => {
  it('normalizes nested json wrappers and ticket completion', () => {
    const rows = normalizeControlRows({
      data: [
        {
          json: {
            'Control ID': '99.02.05_SampleA',
            'TICKET NUMBER': 'TICKET-1',
            'Control Owner': 'Owner One',
            row_number: '1',
          },
        },
        {
          'Control ID': '99.01.04_SampleA',
          'TICKET NUMBER': '',
          'Control Owner': 'Owner Two',
          row_number: '2',
        },
      ],
    });

    assert.equal(rows.length, 2);
    assert.equal(rows[0].isCompleted, true);
    assert.equal(rows[1].isCompleted, false);
    assert.equal(rows[0].id, 'control-1');
  });

  it('returns empty array for non-row payloads', () => {
    assert.deepEqual(normalizeControlRows({ hello: 'world' }), []);
  });
});
