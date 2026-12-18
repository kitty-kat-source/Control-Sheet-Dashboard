/**
 * Trimble Assist (Agent Studio) embed settings.
 * Agent UUID comes from the agent details page in Agent Studio.
 * Packages install from Trimble Artifactory via .npmrc (see .npmrc.example).
 */

function trim(value) {
  return String(value || '').trim();
}

export function getAssistConfig() {
  const agentId = trim(import.meta.env.VITE_ASSIST_AGENT_ID);
  const environmentRaw = trim(
    import.meta.env.VITE_ASSIST_ENVIRONMENT || 'stage'
  ).toLowerCase();
  const environment =
    environmentRaw === 'prod' || environmentRaw === 'production'
      ? 'prod'
      : 'stage';
  // Panel always uses Trimble Assist iframe (no runtime switcher).
  const runtime = 'assist';

  return {
    agentId,
    environment,
    runtime,
    configured: Boolean(agentId),
  };
}

/** Calendar quarter → Drive Link Qn column on the control sheet. */
export function currentCalendarQuarter(date = new Date()) {
  const q = Math.floor(date.getMonth() / 3) + 1;
  return `Q${q}`;
}

export function normalizeQuarter(quarter) {
  const raw = String(quarter || '')
    .replace(/\u200b/g, '')
    .trim()
    .toUpperCase();
  if (/^Q[1-4]$/.test(raw)) return raw;
  const match = raw.match(/([1-4])/);
  return match ? `Q${match[1]}` : '';
}

/**
 * Per-control, per-quarter evidence folder from the control sheet.
 * Never falls back to another quarter or a shared/common drive.
 */
export function driveLinkForQuarter(control, quarter) {
  const q = normalizeQuarter(quarter);
  if (!control || !q) return '';
  return firstField(control, [
    `Drive Link ${q}`,
    `DRIVE LINK ${q}`,
    `DriveLink ${q}`,
    `Drive link ${q}`,
    `OneDrive Link ${q}`,
    `ONEDRIVE LINK ${q}`,
    `Evidence Folder ${q}`,
    `Evidence folder ${q}`,
  ]);
}

/**
 * CHECKLIST column value, or '' when blank / placeholder (—, -, N/A).
 * May be a display name OR a Google Sheet URL (shared checklist definition).
 */
export function checklistLabel(control) {
  const value = String(control?.CHECKLIST || '')
    .replace(/\u200b/g, '')
    .replace(/\u00a0/g, ' ')
    .trim();
  if (!value || value === '-' || value === '—' || /^n\/?a$/i.test(value)) {
    return '';
  }
  return value;
}

export function hasChecklistSheet(control) {
  return Boolean(checklistLabel(control));
}

/**
 * When CHECKLIST is a Google Sheet URL, that sheet is the checklist *definition*.
 * It is often a shared workbook and is NOT required to live inside Drive Link Qn.
 * Evidence / target sheets for the quarter live in the Drive folder separately.
 */
export function checklistSheetUrl(control) {
  const label = checklistLabel(control);
  return isGoogleSheetUrl(label) ? label : '';
}

/** Stable row id (control-127) preferred for host tool callbacks. */
export function controlRowId(control) {
  return String(control?.id || control?.['Control ID'] || '')
    .replace(/\u200b/g, '')
    .trim();
}

/** Business Control ID from the sheet (e.g. 08.02.05_Snowflake). */
export function controlBusinessId(control) {
  return String(control?.['Control ID'] || '')
    .replace(/\u200b/g, '')
    .trim();
}

function firstField(control, keys) {
  if (!control) return '';
  for (const key of keys) {
    const value = String(control[key] || '')
      .replace(/\u200b/g, '')
      .replace(/\u00a0/g, ' ')
      .trim();
    if (value && value !== '-' && value !== '—' && !/^n\/?a$/i.test(value)) {
      return value;
    }
  }
  return '';
}

/**
 * Resolved Google Sheet URL for the selected quarter only.
 * Does not return a bare TARGET SHEET from another quarter — that was
 * collapsing every control/quarter onto one shared sheet.
 */
export function resolvedTargetSheetForQuarter(control, quarter) {
  const q = normalizeQuarter(quarter);
  if (!control || !q) return '';

  const quarterSpecific = firstField(control, [
    `TARGET SHEET ${q}`,
    `Target Sheet ${q}`,
    `Target sheet ${q}`,
  ]);
  if (quarterSpecific && isGoogleSheetUrl(quarterSpecific)) {
    return quarterSpecific;
  }

  const taggedQuarter = normalizeQuarter(
    firstField(control, ['TARGET SHEET QUARTER', 'Target Sheet Quarter'])
  );
  const generic = firstField(control, [
    'TARGET SHEET',
    'Target Sheet',
    'Target sheet',
  ]);
  if (
    taggedQuarter === q &&
    generic &&
    isGoogleSheetUrl(generic)
  ) {
    return generic;
  }

  return '';
}

/**
 * UI target for the selected quarter: resolved sheet for that quarter if
 * known, otherwise this control's Drive Link Qn folder (never another
 * owner's or another quarter's folder).
 */
export function targetSheetForQuarter(control, quarter) {
  return (
    resolvedTargetSheetForQuarter(control, quarter) ||
    driveLinkForQuarter(control, quarter)
  );
}

/**
 * Normalize agent / sheet OUTPUT values to success | failed | null.
 * Accepts success/passed and failed/false/fail.
 */
export function normalizeChecklistOutput(value) {
  const raw = String(value || '')
    .replace(/\u200b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!raw) return null;

  if (
    /^(success|passed|pass|ok|true)$/i.test(raw) ||
    /^all\s+passed$/i.test(raw)
  ) {
    return 'success';
  }
  if (/^(failed|fail|failure|false)$/i.test(raw)) {
    return 'failed';
  }

  const hasFailed = /\b(fail(ed|ure)?|false)\b/i.test(raw);
  const hasPassed = /\b(pass(ed)?|success|true)\b/i.test(raw);
  if (hasFailed) return 'failed';
  if (hasPassed) return 'success';
  return null;
}

/**
 * Overall checklist result for the Output column.
 * @returns {'success' | 'failed' | null}
 */
export function checklistOutputStatus(control) {
  return normalizeChecklistOutput(
    firstField(control, [
      'OUTPUT',
      'Output',
      'Checklist Output',
      'CHECKLIST OUTPUT',
      'Checklist Result',
      'CHECKLIST RESULT',
      'Audit Result',
      'Audit Status',
    ])
  );
}

export function isGoogleSheetUrl(value) {
  try {
    const url = new URL(String(value || '').trim());
    return (
      (url.hostname === 'docs.google.com' ||
        url.hostname.endsWith('.google.com')) &&
      url.pathname.includes('/spreadsheets/')
    );
  } catch {
    return false;
  }
}

/** Exact user-facing line when the target / checklist sheet is not in Drive. */
export const MISSING_SHEET_USER_REPLY =
  'The concern sheet is missing in the specified location or drive.';

/**
 * When Drive APIs return no files but the folder may still contain Restricted sheets.
 */
export const DRIVE_PERMISSION_USER_REPLY =
  'The evidence Google Sheet may be Restricted or not shared with the Assist Google account. Share that sheet (and its Drive folder) with the Assist connector account, then run again.';

/**
 * Checklist definition vs quarter evidence folder — do not conflate them.
 */
export const CHECKLIST_VS_DRIVE_RULES = [
  'CHECKLIST SHEET vs DRIVE FOLDER (critical):',
  '- checklistSheetUrl (when present) is the checklist DEFINITION workbook. Open it directly by URL. It does NOT need to appear inside driveFolderUrl.',
  '- driveFolderUrl / allowedDriveFolderUrl / driveLinksByQuarter[Qn] is the ONLY place to find TARGET / EVIDENCE Google Sheets for that control and quarter.',
  '- List files in that Drive folder and use every Google Sheet found there as the target/evidence sheet(s). Do not require a specific file name.',
  '- Do NOT search the Drive folder for checklistSheetUrl. Do NOT fail because the checklist definition URL is absent from the folder.',
  '- knownTargetSheetUrl is optional. When empty, discover sheets by listing the Drive folder — that is success, not a missing-sheet failure.',
].join(' ');

/**
 * How to list Drive folders — nested Qn + Restricted files.
 * Empty API results are often permissions, not a truly empty folder.
 */
export const DRIVE_LISTING_RULES = [
  'DRIVE LISTING (critical — empty list is usually NOT a critical failure):',
  '- Open driveFolderUrl first. Include Google Sheets that are Restricted / limited sharing if the connector can see them.',
  '- If the listing shows a subfolder named Q1, Q2, Q3, or Q4 that matches auditQuarter, open THAT subfolder and list Google Sheets there (do not stop at the parent).',
  '- Also check one level of nested folders under driveFolderUrl for Google Sheets when the top level has folders but no sheets.',
  '- An empty file list does NOT prove the folder is empty. Restricted sheets are invisible to Drive APIs that lack share access — humans may still see the sheet in the browser.',
  '- NEVER say "critical failure", NEVER throw, and NEVER end with Assist banner "This run ended with an error" because the folder list was empty or sheets looked missing.',
  '- If after nested listing you still see zero Google Sheets: soft-finish only — reply with the missing/permission line, call report_checklist_result(status failed), then end the run normally.',
].join(' ');

/**
 * Each control owner has a private Drive folder and target sheet.
 * Never reuse another owner's links (e.g. Nalla vs Phil).
 */
export const OWNER_DRIVE_ISOLATION_RULES = [
  'OWNER / DRIVE ISOLATION (critical):',
  '- Every control row has its own controlOwner and its own driveLinksByQuarter / driveFolderUrl.',
  '- Target / evidence Google Sheets in Drive are NOT shared across owners. Phil\'s Drive must never be used for Nalla (or any other owner), and the reverse.',
  '- The checklist DEFINITION sheet (checklistSheetUrl) may be a shared template URL across owners — that is OK. Still open only the matched owner\'s Drive folder for evidence.',
  '- When the user names an owner (e.g. "nalla"), select ONLY catalog rows whose controlOwner matches that name (case-insensitive substring). Ignore all other owners\' rows completely.',
  '- When Run checklist is for one controlId, use ONLY that row\'s driveFolderUrl / allowedDriveFolderUrl. Do not open any other catalog Drive link.',
  '- Never reuse a Drive folder or evidence sheet from a previous chat turn if the controlId or controlOwner changed.',
  '- If the matched owner\'s Drive still yields no readable Google Sheets, soft-finish for THAT owner — do not fall back to another owner\'s folder.',
].join(' ');

/**
 * Shared rules when Drive has no usable evidence Google Sheet (empty folder
 * OR Restricted / unshared files that the connector cannot list).
 * Finish calmly — never throw an unhandled run error or content-filter-style failure.
 */
export const EMPTY_DRIVE_OR_MISSING_SHEET_RULES = [
  CHECKLIST_VS_DRIVE_RULES,
  DRIVE_LISTING_RULES,
  'If driveFolderUrl is missing/inaccessible, OR after nested listing you still have zero readable Google Sheets:',
  '- Do not treat this as a critical system error / audit critical failure.',
  '- Do not invent a sheet or open another owner or quarter folder.',
  `- Prefer this chat reply when Restricted / share access is likely: "${DRIVE_PERMISSION_USER_REPLY}"`,
  `- Otherwise reply: "${MISSING_SHEET_USER_REPLY}"`,
  '- Call report_checklist_result once with status "failed", controlId, auditQuarter, and that same summary text.',
  '- Then end the run normally (tool-call success path) — never throw / never leave "This run ended with an error".',
  '- If other matching controls remain, continue those; only soft-skip the ones with no readable evidence sheet.',
].join(' ');

/** True when a tool/summary means missing sheet / empty Drive (not a hard technical failure). */
export function isMissingSheetOutcome(summary) {
  const text = String(summary || '');
  return (
    /concern sheet is missing/i.test(text) ||
    /missing in the specified location/i.test(text) ||
    /target google sheet is missing/i.test(text) ||
    /target sheet not found/i.test(text) ||
    /missing in the specified google drive/i.test(text) ||
    /drive folder is empty/i.test(text) ||
    /folder is empty/i.test(text) ||
    /evidence sheets? are missing/i.test(text) ||
    /critical failure in the audit/i.test(text) ||
    /critical failure.*missing/i.test(text) ||
    /restricted|not shared with the assist/i.test(text) ||
    /empty|no target|missing.*sheet|folder.*(empty|inaccessible)|no google sheet/i.test(
      text
    )
  );
}

/**
 * Prompt + runContext facts the Agent Studio checklist skill should use.
 *
 * Drive Link Qn for THIS control + selected quarter is the only evidence
 * folder allowed. Checklist definition URL (if any) is separate and must
 * be opened directly — it is not required to live inside that folder.
 */
export function buildAuditPayload(control, quarter) {
  const q = normalizeQuarter(quarter) || currentCalendarQuarter();
  const checklist = checklistLabel(control);
  const checklistUrl = checklistSheetUrl(control);
  const driveFolderUrl = driveLinkForQuarter(control, q);
  const knownTargetSheet = resolvedTargetSheetForQuarter(control, q);
  const rowId = controlRowId(control);
  const businessId = controlBusinessId(control);
  const controlId = rowId || businessId;
  const application = String(control?.['Application Name'] || '')
    .replace(/\u200b/g, '')
    .trim();
  const controlOwner = String(control?.['Control Owner'] || '')
    .replace(/\u200b/g, '')
    .trim();

  const context = [
    { description: 'product', value: 'Control Sheet Dashboard' },
    { description: 'controlId', value: controlId },
    { description: 'controlRowId', value: rowId },
    { description: 'controlBusinessId', value: businessId },
    { description: 'applicationName', value: application },
    { description: 'controlOwner', value: controlOwner },
    { description: 'checklistName', value: checklist },
    // Definition workbook — open by URL; not required inside Drive.
    { description: 'checklistSheetUrl', value: checklistUrl },
    { description: 'auditQuarter', value: q },
    { description: 'driveFolderUrl', value: driveFolderUrl },
    // Sole allowed evidence folder for this run — agent must not open any other Drive URL.
    { description: 'allowedDriveFolderUrl', value: driveFolderUrl },
    {
      description: 'knownTargetSheetUrl',
      value: knownTargetSheet,
    },
    {
      description: 'checklistVsDriveRules',
      value: CHECKLIST_VS_DRIVE_RULES,
    },
    {
      description: 'driveListingRules',
      value: DRIVE_LISTING_RULES,
    },
    {
      description: 'ownerDriveIsolationRules',
      value: OWNER_DRIVE_ISOLATION_RULES,
    },
    {
      description: 'emptyDriveOrMissingSheetRules',
      value: EMPTY_DRIVE_OR_MISSING_SHEET_RULES,
    },
    {
      description: 'missingSheetUserReply',
      value: MISSING_SHEET_USER_REPLY,
    },
    {
      description: 'drivePermissionUserReply',
      value: DRIVE_PERMISSION_USER_REPLY,
    },
  ].filter((entry) => entry.value);

  // Keep the chat prompt short/plain — long ALL-CAPS rules can trip Assist content filters.
  // Detailed rules (including missing-sheet wording) live in runContext via onBeforeRun.
  const message = [
    `Please run checklist validation for control ${businessId || controlId || 'unknown'}.`,
    `Application: ${application || 'n/a'}.`,
    `Control owner for this run only: ${controlOwner || 'n/a'}.`,
    checklistUrl
      ? `Open the checklist DEFINITION sheet directly (do not look for this URL inside Drive): ${checklistUrl}.`
      : `Checklist: ${checklist || 'n/a'}.`,
    `Quarter: ${q}.`,
    `Open ONLY this owner's ${q} evidence Drive folder and list Google Sheets inside it (do not use any other owner's Drive): ${driveFolderUrl || 'n/a'}.`,
    knownTargetSheet
      ? `Preferred target/evidence sheet (must still be under that Drive folder): ${knownTargetSheet}.`
      : 'Use every Google Sheet found inside that Drive folder as the target/evidence sheet(s). The folder URL itself is not a sheet.',
    `If you only see a subfolder named ${q}, open that subfolder and list sheets there.`,
    'Evidence sheets are often Restricted — an empty API list usually means share access, not a truly empty folder. Do not call that a critical failure.',
    'Do not fail because the checklist definition URL is not inside the Drive folder.',
    'Do not reuse a Drive folder or evidence sheet from a previous control or owner.',
    `If you still cannot read any Google Sheet after nested listing, reply with the permission/missing soft message, call report_checklist_result with status failed, and end normally — never throw "This run ended with an error".`,
    'When done, call report_checklist_result once and end with CHECKLIST_OUTPUT: success or CHECKLIST_OUTPUT: failed.',
  ].join('\n');

  return {
    context,
    message,
    checklist,
    checklistSheetUrl: checklistUrl,
    driveFolderUrl,
    targetSheet: knownTargetSheet || driveFolderUrl,
    controlId,
    controlOwner,
    quarter: q,
  };
}

const CATALOG_QUARTERS = ['Q1', 'Q2', 'Q3', 'Q4'];

function normalizeMatchText(value) {
  return String(value || '')
    .replace(/\u200b/g, '')
    .replace(/\u00a0/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Compact catalog for Assist free-prompt matching (owner name, app/sheet name).
 * Includes Drive / target sheet links for every quarter so the agent can ask
 * for Q1–Q4 when the user omits the quarter, then open the matching folder.
 *
 * Prefer {@link buildControlsCatalogIndex} + {@link resolveControlsForFreePrompt}
 * on the free-prompt path so Drive URLs are not leaked for every owner.
 */
export function buildControlsCatalog(items, quarter) {
  const defaultQuarter = normalizeQuarter(quarter) || currentCalendarQuarter();
  const list = Array.isArray(items) ? items : [];
  return list
    .map((control) => {
      const checklist = checklistLabel(control);
      if (!checklist) return null;
      const rowId = controlRowId(control);
      const businessId = controlBusinessId(control);
      const controlId = rowId || businessId;
      const controlOwner = String(control?.['Control Owner'] || '')
        .replace(/\u200b/g, '')
        .trim();
      const applicationName = String(control?.['Application Name'] || '')
        .replace(/\u200b/g, '')
        .trim();
      if (!controlId) return null;

      const driveLinksByQuarter = {};
      const targetSheetsByQuarter = {};
      for (const q of CATALOG_QUARTERS) {
        const drive = driveLinkForQuarter(control, q);
        const sheet = resolvedTargetSheetForQuarter(control, q);
        if (drive) driveLinksByQuarter[q] = drive;
        if (sheet) targetSheetsByQuarter[q] = sheet;
      }
      if (!Object.keys(driveLinksByQuarter).length) return null;

      const checklistUrl = checklistSheetUrl(control);
      return {
        controlId,
        controlRowId: rowId,
        controlBusinessId: businessId,
        controlOwner,
        applicationName,
        checklist,
        checklistSheetUrl: checklistUrl || undefined,
        defaultCalendarQuarter: defaultQuarter,
        driveLinksByQuarter,
        targetSheetsByQuarter,
        // Convenience aliases for the default calendar quarter (may be empty).
        auditQuarter: defaultQuarter,
        driveFolderUrl: driveLinksByQuarter[defaultQuarter] || '',
        knownTargetSheetUrl: targetSheetsByQuarter[defaultQuarter] || '',
      };
    })
    .filter(Boolean);
}

/**
 * Free-prompt discovery index — owners/apps only, NO Drive or sheet URLs.
 * Prevents the agent from opening Phil's Drive when the user asked for Nalla.
 */
export function buildControlsCatalogIndex(items, quarter) {
  return buildControlsCatalog(items, quarter).map((row) => ({
    controlId: row.controlId,
    controlRowId: row.controlRowId,
    controlBusinessId: row.controlBusinessId,
    controlOwner: row.controlOwner,
    applicationName: row.applicationName,
    hasChecklist: Boolean(row.checklist),
    availableQuarters: Object.keys(row.driveLinksByQuarter || {}),
  }));
}

/**
 * Host-side owner/app filter for free prompts. When ownerQuery is set, never
 * returns another owner's rows (no fallback to Phil when the user said Nalla).
 */
export function resolveControlsForFreePrompt(
  items,
  { ownerQuery = '', applicationQuery = '', controlId = '', auditQuarter = '' } = {}
) {
  const q = normalizeQuarter(auditQuarter);
  const catalog = buildControlsCatalog(
    items,
    q || currentCalendarQuarter()
  );
  const ownerQ = normalizeMatchText(ownerQuery);
  const appQ = normalizeMatchText(applicationQuery);
  const idQ = String(controlId || '')
    .replace(/\u200b/g, '')
    .trim();

  let matched = catalog;

  if (idQ) {
    matched = matched.filter(
      (row) =>
        row.controlId === idQ ||
        row.controlRowId === idQ ||
        row.controlBusinessId === idQ
    );
  }

  if (ownerQ) {
    // Strict: owner named → only that owner's rows (substring / token match).
    matched = matched.filter((row) => {
      const owner = normalizeMatchText(row.controlOwner);
      if (owner.includes(ownerQ)) return true;
      return owner
        .split(/[\s,./_-]+/)
        .filter(Boolean)
        .some(
          (part) =>
            part === ownerQ ||
            part.startsWith(ownerQ) ||
            ownerQ.startsWith(part)
        );
    });
  }

  if (appQ) {
    const byApp = matched.filter((row) => {
      const app = normalizeMatchText(row.applicationName);
      const checklist = normalizeMatchText(row.checklist);
      const business = normalizeMatchText(row.controlBusinessId);
      return (
        app.includes(appQ) ||
        checklist.includes(appQ) ||
        business.includes(appQ)
      );
    });
    // Never widen back to other owners when ownerQuery already constrained.
    matched = byApp;
  }

  if (!ownerQ && !appQ && !idQ) {
    return {
      matchCount: 0,
      matches: [],
      message:
        'Pass ownerQuery and/or applicationQuery (and auditQuarter) from the user prompt before opening Drive.',
    };
  }

  const matches = matched.map((row) => {
    const auditQ = q || row.defaultCalendarQuarter;
    const driveFolderUrl = q
      ? row.driveLinksByQuarter[q] || ''
      : row.driveFolderUrl || '';
    const knownTargetSheetUrl = q
      ? row.targetSheetsByQuarter[q] || ''
      : row.knownTargetSheetUrl || '';
    return {
      controlId: row.controlId,
      controlRowId: row.controlRowId,
      controlBusinessId: row.controlBusinessId,
      controlOwner: row.controlOwner,
      applicationName: row.applicationName,
      checklist: row.checklist,
      checklistSheetUrl: row.checklistSheetUrl || '',
      auditQuarter: auditQ,
      driveFolderUrl,
      allowedDriveFolderUrl: driveFolderUrl,
      knownTargetSheetUrl,
      // Only the requested quarter's Drive — do not expose other owners/quarters.
      driveLinksByQuarter: driveFolderUrl
        ? { [auditQ]: driveFolderUrl }
        : {},
    };
  });

  return {
    matchCount: matches.length,
    matches,
    message:
      matches.length === 0
        ? 'No controls matched that owner/app/quarter. Do not open any other owner Drive folder. Ask the user to clarify.'
        : `Matched ${matches.length} control(s). Open ONLY these driveFolderUrl values.`,
  };
}

/** Allowed id set from a resolve_control_drive result (for report validation). */
export function controlIdsFromResolveMatches(matches) {
  const ids = new Set();
  for (const row of Array.isArray(matches) ? matches : []) {
    for (const key of ['controlId', 'controlRowId', 'controlBusinessId']) {
      const value = String(row?.[key] || '').trim();
      if (value) ids.add(value);
    }
  }
  return ids;
}

/** Instructions injected when the user chats freely (owner / sheet name prompts). */
export const FREE_PROMPT_MATCHING_INSTRUCTIONS = [
  'The user may name a control owner (e.g. "nalla") or an application / control sheet (e.g. "snowflake").',
  'controlsCatalogIndexJson has owner/app names only — it does NOT include Drive URLs. You MUST call host tool resolve_control_drive before opening any Drive folder.',
  'Example: user says "nalla" + "quarter 4" → call resolve_control_drive({ ownerQuery: "nalla", auditQuarter: "Q4" }). Use ONLY the matches returned. Never open Phil Burgess, control-117, or any other owner.',
  'If resolve_control_drive returns matchCount 0, ask the user to clarify — do not pick another catalog owner.',
  'Never invent or reuse Drive links from memory or a previous turn.',
  CHECKLIST_VS_DRIVE_RULES,
  DRIVE_LISTING_RULES,
  OWNER_DRIVE_ISOLATION_RULES,
  'QUARTER (required before resolve_control_drive): Detect Q1–Q4 in the prompt (also "q1", "quarter 4", etc.).',
  'If the prompt has no quarter, ask ONE short question for Q1–Q4 only. Do not call resolve_control_drive or open Drive until the user answers.',
  'After resolve_control_drive: for each match open checklistSheetUrl (if present) and list Google Sheets in driveFolderUrl / allowedDriveFolderUrl only.',
  'If more than one match is returned, process EVERY match — each with its own Drive folder.',
  EMPTY_DRIVE_OR_MISSING_SHEET_RULES,
  `When evidence sheets are missing from Drive, reply with: "${MISSING_SHEET_USER_REPLY}" or the permission reply — not an error banner.`,
  'Call host tool report_checklist_result once per finished control using a controlId from the resolve_control_drive matches only.',
].join(' ');

/** Host tool: return Drive URLs only for owner/app matches (free-prompt isolation). */
export const RESOLVE_CONTROL_DRIVE_TOOL = {
  name: 'resolve_control_drive',
  description:
    'REQUIRED in free-prompt mode before opening any Google Drive folder. Pass ownerQuery from the user prompt (e.g. "nalla") and auditQuarter (Q1–Q4). Optionally applicationQuery (e.g. "snowflake") or controlId. Returns ONLY matching controls with driveFolderUrl — never other owners. Example: nalla + Q4 must not return Phil Burgess.',
  parameters: {
    type: 'object',
    properties: {
      ownerQuery: {
        type: 'string',
        description:
          'Owner name fragment from the user prompt (e.g. "nalla", "Phil Burgess")',
      },
      applicationQuery: {
        type: 'string',
        description:
          'Application / sheet name fragment (e.g. "snowflake") when the user named an app instead of or in addition to an owner',
      },
      controlId: {
        type: 'string',
        description: 'Exact controlId / controlBusinessId if the user gave one',
      },
      auditQuarter: {
        type: 'string',
        description: 'Q1, Q2, Q3, or Q4',
      },
    },
    required: ['auditQuarter'],
  },
};

/** Host tool the Agent Studio agent must call when the run finishes. */
export const REPORT_CHECKLIST_RESULT_TOOL = {
  name: 'report_checklist_result',
  description:
    'Report the checklist result to the Control Sheet Dashboard. Call once per control — including when the evidence Drive folder has no Google Sheets (use status failed + missing-sheet summary). Prefer this over throwing an unhandled error or ending with an Assist error banner. For free-prompt runs, controlId MUST be one returned by resolve_control_drive. Include targetSheetUrl only when an evidence sheet was found in Drive (not the checklist definition URL alone).',
  parameters: {
    type: 'object',
    properties: {
      controlId: {
        type: 'string',
        description:
          'controlId from resolve_control_drive matches (required for free-form runs)',
      },
      auditQuarter: {
        type: 'string',
        description: 'Audit quarter used for Drive links: Q1, Q2, Q3, or Q4',
      },
      status: {
        type: 'string',
        description:
          'success if all checkpoints PASSED; failed if any FAILED, Drive folder empty, or no evidence Google Sheet in Drive',
      },
      targetSheetUrl: {
        type: 'string',
        description:
          'Evidence Google Sheets URL found in the Drive folder; omit if the folder had no sheet',
      },
      summary: {
        type: 'string',
        description:
          'Short summary, e.g. "12 passed, 1 failed" or the missing-sheet user reply when Drive had no evidence sheets',
      },
    },
    required: ['status'],
  },
};
