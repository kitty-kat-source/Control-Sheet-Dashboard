import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { initialWorkflowData } from '../src/data/initialData.js';
import { BUNDLE_DENY_LIST } from '../scripts/check-bundle-secrets.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('synthetic control samples', () => {
  it('ships at least a handful of preview rows', () => {
    assert.ok(initialWorkflowData.length >= 6);
  });

  it('does not contain deny-list markers in initialData', () => {
    const blob = JSON.stringify(initialWorkflowData);
    for (const marker of BUNDLE_DENY_LIST) {
      assert.equal(
        blob.includes(marker),
        false,
        `initialData must not contain "${marker}"`
      );
    }
  });

  it('example snapshot matches synthetic shape and deny-list', () => {
    const examplePath = path.join(root, 'src/data/workflowData.example.json');
    assert.ok(fs.existsSync(examplePath), 'workflowData.example.json missing');
    const example = JSON.parse(fs.readFileSync(examplePath, 'utf8'));
    assert.ok(Array.isArray(example) && example.length >= 6);
    const blob = JSON.stringify(example);
    for (const marker of BUNDLE_DENY_LIST) {
      assert.equal(
        blob.includes(marker),
        false,
        `example snapshot must not contain "${marker}"`
      );
    }
  });

  it('uses example.com evidence links only', () => {
    for (const row of initialWorkflowData) {
      for (const key of Object.keys(row)) {
        if (!key.startsWith('Drive Link')) continue;
        const value = String(row[key] || '');
        if (!value) continue;
        assert.ok(
          value.startsWith('https://example.com/'),
          `${row['Control ID']} ${key} must use example.com`
        );
      }
    }
  });
});
