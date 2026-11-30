/**
 * Overlay each control's Drive Link Q1–Q4 from the real Drive folder tree
 * keyed by Control ID. Live webhook / sheet rows often reuse another app's
 * folder (e.g. Snowflake → Commercetools); this keeps Run Checklist on the
 * correct owner/app quarter folder.
 *
 * @param {object[]} rows
 * @param {Record<string, {Q1?: string, Q2?: string, Q3?: string, Q4?: string}>} map
 */
export function applyDriveFolderMap(rows, map) {
  if (!Array.isArray(rows) || !map || typeof map !== 'object') return rows;

  return rows.map((row) => {
    if (!row || typeof row !== 'object') return row;
    const controlId = String(row['Control ID'] || '')
      .replace(/\u200b/g, '')
      .replace(/\u00a0/g, ' ')
      .trim();
    const folders = map[controlId];
    if (!folders) return row;

    const next = { ...row };
    for (const q of ['Q1', 'Q2', 'Q3', 'Q4']) {
      const url = String(folders[q] || '').trim();
      if (url) next[`Drive Link ${q}`] = url;
    }
    return next;
  });
}
