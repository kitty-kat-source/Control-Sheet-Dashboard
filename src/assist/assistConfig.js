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
  const runtimeRaw = trim(
    import.meta.env.VITE_AGENT_RUNTIME || 'assist'
  ).toLowerCase();
  // Default only — AssistPanel can switch between both at runtime.
  // `assist` = Trimble Assist iframe (preferred; waits for embed handshake);
  // `api` = Agents API (starts immediately on Run checklist).
  const runtime = runtimeRaw === 'api' ? 'api' : 'assist';

  return {
    agentId,
    environment,
    runtime,
    configured: Boolean(agentId),
  };
}

/** Panel picker: Assist iframe first (preferred), then Agents API. */
export const AGENT_RUNTIME_OPTIONS = [
  { label: 'Trimble Assist (iframe)', value: 'assist' },
  { label: 'Agents API', value: 'api' },
];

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

/**
 * Prompt + runContext facts the Agent Studio checklist skill should use.
 *
 * Drive Link Qn for THIS control + selected quarter is the only evidence
 * folder allowed. Do not use a shared/common/OneDrive default folder.
 */
export function buildAuditPayload(control, quarter) {
  const q = normalizeQuarter(quarter) || currentCalendarQuarter();
  const checklist = checklistLabel(control);
  const driveFolderUrl = driveLinkForQuarter(control, q);
  const knownTargetSheet = resolvedTargetSheetForQuarter(control, q);
  const controlId = String(control?.['Control ID'] || '')
    .replace(/\u200b/g, '')
    .trim();
  const application = String(control?.['Application Name'] || '')
    .replace(/\u200b/g, '')
    .trim();
  const controlOwner = String(control?.['Control Owner'] || '')
    .replace(/\u200b/g, '')
    .trim();

  const context = [
    { description: 'product', value: 'Control Sheet Dashboard' },
    { description: 'controlId', value: controlId },
    { description: 'applicationName', value: application },
    { description: 'controlOwner', value: controlOwner },
    { description: 'checklistName', value: checklist },
    { description: 'auditQuarter', value: q },
    { description: 'driveFolderUrl', value: driveFolderUrl },
    {
      description: 'knownTargetSheetUrl',
      value: knownTargetSheet,
    },
  ].filter((entry) => entry.value);

  const message = [
    `Run the checklist validation skill for control ${controlId || '(unknown)'}.`,
    `Application: ${application || '—'}.`,
    `Control owner: ${controlOwner || '—'}.`,
    `Checklist name / URL from the control sheet CHECKLIST column: ${checklist || '—'}.`,
    `Audit quarter: ${q}.`,
    `ONLY open this control's ${q} Drive folder URL: ${driveFolderUrl || '—'}.`,
    `This folder belongs to ${controlOwner || 'this control owner'} for ${q} only.`,
    'Do NOT open any other Drive / OneDrive / SharePoint folder, shared library, default skill folder, or another owner or quarter link.',
    'Do NOT reuse a previously resolved target sheet from a different control or quarter.',
    'Inside that exact Drive folder there is exactly ONE Google Sheet. Open that Google Sheets URL and use it as the TARGET sheet for validation.',
    knownTargetSheet
      ? `If this URL is still the sheet inside the folder above, you may use it: ${knownTargetSheet}.`
      : 'Do not treat the Drive folder URL itself as the target sheet — resolve the single spreadsheet file inside it first.',
    'Resolve the CHECKLIST Google Sheet from the CHECKLIST name/URL, validate every checkpoint against the target Google Sheet, and write PASSED/FAILED on each checklist checkpoint.',
    'When finished, call the host tool report_checklist_result exactly once with:',
    '- status: "success" if every checkpoint PASSED, or "failed" if any checkpoint FAILED (also accept false as failed)',
    '- targetSheetUrl: the Google Sheets URL you used as the target (from this control\'s quarter folder only)',
    '- summary: brief pass/fail counts',
    'Also end your reply with a single line: CHECKLIST_OUTPUT: success   OR   CHECKLIST_OUTPUT: failed',
  ].join('\n');

  return {
    context,
    message,
    checklist,
    driveFolderUrl,
    targetSheet: knownTargetSheet || driveFolderUrl,
    controlId,
    controlOwner,
    quarter: q,
  };
}

/** Host tool the Agent Studio agent must call when the run finishes. */
export const REPORT_CHECKLIST_RESULT_TOOL = {
  name: 'report_checklist_result',
  description:
    'Report the overall checklist result to the Control Sheet Dashboard. Call exactly once after all checkpoints are evaluated. status must be success or failed; include the Google Sheets target URL found inside THIS control owner\'s selected-quarter Drive folder only (never a shared/common drive).',
  parameters: {
    type: 'object',
    properties: {
      status: {
        type: 'string',
        description: 'success if all checkpoints PASSED; failed (or false) if any FAILED',
      },
      targetSheetUrl: {
        type: 'string',
        description:
          'Google Sheets URL of the single spreadsheet found inside this control\'s selected-quarter Drive folder',
      },
      summary: {
        type: 'string',
        description: 'Short summary, e.g. 12 passed, 1 failed',
      },
    },
    required: ['status'],
  },
};
