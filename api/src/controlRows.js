/**
 * Pure helpers for control-sheet row payloads (shared by Vite middleware + tests).
 */

export function looksLikeControlRow(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  return (
    obj['Control ID'] != null ||
    obj['TICKET NUMBER'] != null ||
    obj['Control Owner'] != null ||
    obj.row_number != null ||
    obj['Application Name'] != null
  );
}

export function normalizeControlRows(payload) {
  let rows = payload;

  if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
    if (Array.isArray(payload.data)) rows = payload.data;
    else if (Array.isArray(payload.items)) rows = payload.items;
    else if (Array.isArray(payload.controls)) rows = payload.controls;
    else if (Array.isArray(payload.json)) rows = payload.json;
    else if (Array.isArray(payload.body)) rows = payload.body;
    else if (Array.isArray(payload.result)) rows = payload.result;
    else if (payload.json && typeof payload.json === 'object') rows = [payload.json];
    else if (looksLikeControlRow(payload)) rows = [payload];
  }

  if (!Array.isArray(rows)) return [];

  return rows
    .map((entry, idx) => {
      const row =
        entry?.json && typeof entry.json === 'object' ? entry.json : entry;
      if (!row || typeof row !== 'object') return null;

      const cleaned = {};
      for (const [k, v] of Object.entries(row)) {
        cleaned[String(k).replace(/\u200b/g, '').trim()] =
          v != null ? String(v).replace(/\u200b/g, '').trim() : '';
      }

      // Normalize per-quarter evidence folder aliases onto Drive Link Qn.
      for (const q of ['Q1', 'Q2', 'Q3', 'Q4']) {
        const canonical = `Drive Link ${q}`;
        if (cleaned[canonical]) continue;
        const aliases = [
          `DRIVE LINK ${q}`,
          `DriveLink ${q}`,
          `Drive link ${q}`,
          `OneDrive Link ${q}`,
          `ONEDRIVE LINK ${q}`,
          `OneDrive ${q}`,
          `Evidence Folder ${q}`,
          `Evidence folder ${q}`,
          `Evidence ${q}`,
        ];
        for (const alias of aliases) {
          if (cleaned[alias]) {
            cleaned[canonical] = cleaned[alias];
            break;
          }
        }
      }

      const ticket = cleaned['TICKET NUMBER'] || '';
      cleaned.id = cleaned.id || `control-${cleaned.row_number || idx}`;
      cleaned.isCompleted = Boolean(
        ticket && ticket !== '-' && ticket !== 'N/A'
      );
      return cleaned;
    })
    .filter(Boolean);
}
