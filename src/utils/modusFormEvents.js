/**
 * Read string value from Modus 2.x inputChange.
 *
 * Prefer `detail.target.value` (native InputEvent). Fall back to the host /
 * event target — `modus-wc-select` writes `host.value` before emitting, and
 * some wrappers surface the InputEvent itself as the listener argument.
 */
export function readInputString(e) {
  const detail = e?.detail;
  if (detail?.target != null && 'value' in detail.target) {
    return detail.target.value ?? '';
  }
  if (typeof detail === 'string' || typeof detail === 'number') {
    return String(detail);
  }

  const host = e?.target ?? e?.currentTarget;
  if (host != null && 'value' in host) {
    return host.value ?? '';
  }

  return '';
}

/** Read boolean from Modus 2.x checkbox / switch / radio inputChange. */
export function readInputChecked(e) {
  const detail = e?.detail;
  if (detail?.target != null && 'checked' in detail.target) {
    return Boolean(detail.target.checked);
  }

  const host = e?.target ?? e?.currentTarget;
  if (host != null && 'checked' in host) {
    return Boolean(host.checked);
  }
  if (host != null && typeof host.value === 'boolean') {
    return host.value;
  }

  return false;
}
