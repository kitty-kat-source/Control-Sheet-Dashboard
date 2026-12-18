import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildControlsCatalogIndex,
  resolveControlsForFreePrompt,
} from '../src/assist/assistConfig.js';

const sampleRows = [
  {
    id: 'control-117',
    'Control ID': '08.02.05A',
    'Control Owner': 'Phil Burgess',
    'Application Name': 'Salesforce DX',
    CHECKLIST: 'https://docs.google.com/spreadsheets/d/phil-checklist/edit',
    'Drive Link Q4':
      'https://drive.google.com/drive/folders/phil-q4-folder',
  },
  {
    id: 'control-127',
    'Control ID': '08.02.05_Snowflake',
    'Control Owner': 'Nalla Perumal',
    'Application Name': 'Snowflake',
    CHECKLIST: 'https://docs.google.com/spreadsheets/d/nalla-checklist/edit',
    'Drive Link Q4':
      'https://drive.google.com/drive/folders/nalla-q4-folder',
  },
];

describe('resolveControlsForFreePrompt', () => {
  it('returns only Nalla when ownerQuery is nalla (never Phil)', () => {
    const result = resolveControlsForFreePrompt(sampleRows, {
      ownerQuery: 'nalla',
      auditQuarter: 'Q4',
    });
    assert.equal(result.matchCount, 1);
    assert.equal(result.matches[0].controlOwner, 'Nalla Perumal');
    assert.equal(result.matches[0].controlId, 'control-127');
    assert.match(
      result.matches[0].driveFolderUrl,
      /nalla-q4-folder/
    );
    assert.doesNotMatch(
      JSON.stringify(result.matches),
      /Phil|phil-q4|control-117/
    );
  });

  it('catalog index omits Drive URLs', () => {
    const index = buildControlsCatalogIndex(sampleRows, 'Q4');
    const blob = JSON.stringify(index);
    assert.match(blob, /Nalla Perumal/);
    assert.match(blob, /Phil Burgess/);
    assert.doesNotMatch(blob, /drive\.google\.com/);
    assert.doesNotMatch(blob, /Drive Link/);
  });

  it('returns empty when owner does not match (no fallback)', () => {
    const result = resolveControlsForFreePrompt(sampleRows, {
      ownerQuery: 'nobody-here',
      auditQuarter: 'Q4',
    });
    assert.equal(result.matchCount, 0);
    assert.deepEqual(result.matches, []);
  });
});
