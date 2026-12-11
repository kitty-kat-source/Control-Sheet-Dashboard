/**
 * Status tones shared by StatusChip (React) and table cell renderers (DOM).
 *
 * Badge colors follow modus-core §5: success = done, warning = at risk / missing,
 * danger = failed or not started, primary = the one active state.
 * Status is always icon + visible label + color (never hue only). Icons are Modus Icons 2.0.
 */
export const STATUS_TONES = {
  ok: { color: 'success', icon: 'check-circle', label: 'Ticketed' },
  warn: { color: 'warning', icon: 'clock', label: 'Missing ticket' },
  bad: { color: 'danger', icon: 'warning-circle', label: 'Failed' },
  info: { color: 'primary', icon: 'info', label: 'In progress' },
  pending: { color: 'danger', icon: 'circle-fill', label: 'Not started' },
  idle: { color: 'danger', icon: 'circle-fill', label: 'Not started' },
};

export function resolveStatusTone(tone) {
  return STATUS_TONES[tone] || STATUS_TONES.pending;
}

/**
 * Build a `modus-wc-badge` element (with a 2.0 icon) for use inside a modus-wc-table
 * `cellRenderer`, which can only return a string or an HTMLElement.
 */
export function createStatusBadgeElement(tone, label, { compact: _compact = true } = {}) {
  const meta = resolveStatusTone(tone);

  const badge = document.createElement('modus-wc-badge');
  badge.color = meta.color;
  // Table cells often squeeze the Status column; sm badges lock height to 1rem so a
  // wrapped "Missing ticket" label stacks on itself. md + nowrap (see surface-helpers)
  // keeps icon + label on one readable line.
  badge.size = 'md';
  badge.classList.add('status-badge');

  const icon = document.createElement('modus-wc-icon');
  icon.name = meta.icon;
  icon.version = '2.0';
  icon.size = 'xs';
  icon.decorative = true;
  icon.customClass = 'me-1';

  const text = document.createElement('span');
  text.textContent = label || meta.label;

  badge.append(icon, text);
  return badge;
}
