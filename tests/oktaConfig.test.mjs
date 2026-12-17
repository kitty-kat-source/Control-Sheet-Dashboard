import assert from 'node:assert/strict';
import test from 'node:test';

/**
 * Mirror of src/auth/oktaConfig.js normalizeOktaIssuer (kept local so Node tests
 * do not load Vite import.meta.env).
 */
function normalizeOktaIssuer(raw) {
  const value = String(raw || '').trim();
  if (!value) return '';
  try {
    if (/^https?:\/\//i.test(value)) {
      const u = new URL(value);
      let path = u.pathname.replace(/\/$/, '');
      if (path.endsWith('/.well-known/openid-configuration')) {
        path = path.slice(0, -'/.well-known/openid-configuration'.length);
      }
      if (!path || path === '/') {
        return `${u.origin}/oauth2/default`;
      }
      return `${u.origin}${path}`;
    }
  } catch {
    return '';
  }
  const host = value.replace(/^https?:\/\//i, '').replace(/\/$/, '');
  return `https://${host}/oauth2/default`;
}

test('normalizeOktaIssuer accepts full default issuer', () => {
  assert.equal(
    normalizeOktaIssuer('https://example.okta.com/oauth2/default'),
    'https://example.okta.com/oauth2/default'
  );
});

test('normalizeOktaIssuer maps org URL to default auth server', () => {
  assert.equal(
    normalizeOktaIssuer('https://example.okta.com'),
    'https://example.okta.com/oauth2/default'
  );
});

test('normalizeOktaIssuer strips well-known suffix', () => {
  assert.equal(
    normalizeOktaIssuer(
      'https://example.okta.com/oauth2/default/.well-known/openid-configuration'
    ),
    'https://example.okta.com/oauth2/default'
  );
});

test('normalizeOktaIssuer accepts bare domain', () => {
  assert.equal(
    normalizeOktaIssuer('example.okta.com'),
    'https://example.okta.com/oauth2/default'
  );
});

test('normalizeOktaIssuer keeps custom authorization server path', () => {
  assert.equal(
    normalizeOktaIssuer('https://example.okta.com/oauth2/aus123'),
    'https://example.okta.com/oauth2/aus123'
  );
});
