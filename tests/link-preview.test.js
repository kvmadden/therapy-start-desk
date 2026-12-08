import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const meta = (name) => html.match(new RegExp(`<meta (?:property|name)="${name}" content="([^"]+)"`))?.[1];
const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];

describe('the link preview served before the app loads', () => {
  it('shares the root identity and describes the synthetic work list', () => {
    expect(new URL(canonical).hash).toBe('');
    expect(canonical).toBe('https://kvmadden.com/therapy-start/desk/');
    expect(readFileSync(new URL('../vite.config.js', import.meta.url), 'utf8')).toContain("base: '/therapy-start/desk/'");
    expect(meta('og:url')).toBe(canonical);
    expect(meta('og:title')).toBe(html.match(/<title>([^<]+)<\/title>/)?.[1]);
    expect(meta('twitter:title')).toBe(meta('og:title'));
    expect(meta('description')).toMatch(/32 synthetic patients/);
    expect(meta('twitter:description')).toBe(meta('description'));
    expect(meta('og:description')).toBe(meta('description'));
  });

  it('provides distinct small icon sizes and a mobile home screen icon', () => {
    expect(html).toContain('href="/favicon.ico"');
    expect(html).toContain('href="/pen.svg"');
    const ico = readFileSync(new URL('../public/favicon.ico', import.meta.url));
    expect(ico.readUInt16LE(2)).toBe(1);
    const sizes = Array.from({ length: ico.readUInt16LE(4) }, (_, i) => [ico[6 + i * 16], ico[7 + i * 16]]);
    expect(sizes).toEqual([[16, 16], [32, 32]]);
    const touchPath = html.match(/<link rel="apple-touch-icon"[^>]*href="([^"]+)"/)[1];
    const touch = readFileSync(new URL(`../public${touchPath}`, import.meta.url));
    expect([touch.readUInt32BE(16), touch.readUInt32BE(20)]).toEqual([180, 180]);
  });

  it('serves the same descriptive PNG for Open Graph and large Twitter cards', () => {
    const asset = new URL(meta('og:image'));
    expect(asset.origin).toBe(new URL(canonical).origin);
    expect(meta('twitter:card')).toBe('summary_large_image');
    expect(meta('twitter:image')).toBe(asset.href);
    expect(meta('og:image:alt')).toMatch(/synthetic patients/);
    expect(meta('twitter:image:alt')).toBe(meta('og:image:alt'));
    const base = new URL(canonical).pathname;
    expect(asset.pathname.startsWith(base)).toBe(true);
    const png = readFileSync(new URL(`../public/${asset.pathname.slice(base.length)}`, import.meta.url));
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([Number(meta('og:image:width')), Number(meta('og:image:height'))]);
  });
});
