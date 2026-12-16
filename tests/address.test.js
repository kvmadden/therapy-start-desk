// The desk lives at kvmadden.com/therapy-start/desk (Kevin, Dec 8 2026). The old glp1 address
// sends public paths there, and the browser keeps the #/ route, so old deep links still open.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));

describe('the desk address', () => {
  it('permanently redirects the old glp1 host, path included, to the kvmadden.com address', () => {
    const rule = (vercel.redirects || []).find((r) => r.source.startsWith('/:path(') && (r.has || []).some((h) => h.type === 'host' && h.value === 'glp1.kvmadden.com'));
    expect(rule).toBeTruthy();
    expect(rule.source).toContain('demos/glp1-start-desk');
    expect(rule.destination).toBe('https://kvmadden.com/therapy-start/desk/:path');
    expect(rule.permanent).toBe(true);
  });
  it('redirects the bare old address too, since /:path* does not match the root on Vercel', () => {
    const root = (vercel.redirects || []).find((r) => r.source === '/' && (r.has || []).some((h) => h.value === 'glp1.kvmadden.com'));
    expect(root?.destination).toBe('https://kvmadden.com/therapy-start/desk/');
    expect(root?.permanent).toBe(true);
  });
  it('keeps serving the base path on its own host so the kvmadden.com proxy has a target', () => {
    expect(vercel.rewrites).toContainEqual({ source: '/therapy-start/desk/:path*', destination: '/:path*' });
  });
});
