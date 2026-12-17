// No outcome number may be presented as this desk's result in the README, docs or app.
// Quoted studies carry their source. The desk itself has no outcome data until a pilot.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const files = ['README.md', ...readdirSync(join(root, 'docs')).filter((f) => f.endsWith('.md')).map((f) => `docs/${f}`), ...readdirSync(join(root, 'src/ui')).map((f) => `src/ui/${f}`), 'src/App.jsx'];
const RESULT_CLAIMS = [
  /desk (keeps|kept|saves|saved|raises|raised|lifts|lifted)\s+\S*\s*\d/i,
  /\d+(\.\d+)?\s*%\s+(more|fewer)\s+(patients|members|starts)/i,
  /(would|will|should)\s+(keep|save)\s+(about\s+)?\d+/i,
  /\d+(\.\d+)?\s+(more\s+)?(patients|members)\s+(reach|reached|kept|on therapy)/i,
  /saves?\s+\$\d/i,
];

describe('no simulated outcome claims', () => {
  it('checks the files it means to check', () => {
    expect(files).toContain('README.md');
    expect(files.length).toBeGreaterThan(6);
  });
  for (const f of files) {
    it(`${f} claims no outcome`, () => {
      const text = readFileSync(join(root, f), 'utf8');
      for (const re of RESULT_CLAIMS) expect(text, String(re)).not.toMatch(re);
    });
  }
  it('every quoted study number in the app names its source', async () => {
    const { STOP_STUDY, SOURCES } = await import('../src/engine/sources.js');
    for (const x of [STOP_STUDY, ...Object.entries(SOURCES).filter(([k]) => k !== 'practice').map(([, v]) => v)]) {
      expect(x.url, x.title).toMatch(/^https:\/\//);
    }
    expect(SOURCES.practice.url).toBeNull();
  });
});

describe('complete sourced stopping reasons', () => {
  it('shows all seven categories summing to the published total and scopes the cohort', async () => {
    const { REASONS, REASONS_SOURCE } = await import('../src/ui/content.js');
    expect(REASONS).toHaveLength(7);
    expect(Math.round(REASONS.reduce((n, r) => n + r.pct, 0) * 10) / 10).toBe(100);
    expect(REASONS.find((r) => r.label === 'Other').pct).toBe(10.8);
    expect(REASONS_SOURCE.text).toContain('overweight or obesity');
    expect(REASONS_SOURCE.text).toContain('without type 2 diabetes');
    expect(REASONS_SOURCE.url).toBe('https://pubmed.ncbi.nlm.nih.gov/41039650/');
    expect(REASONS_SOURCE.title).toContain('2025');
  });
});
