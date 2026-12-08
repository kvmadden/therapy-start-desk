import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import Insight from '../src/ui/Insight.jsx';
import { analyze, breakOf } from '../src/engine/desk.js';
import { buildPatients } from '../src/engine/patients.js';

const state = (type, nextFillDay, by = 0) => ({ nextFillDay, action: { type, kind: 'call', by, title: 'Follow up' } });

describe('the next-break timeline', () => {
  it('distinguishes the affected fill from the action deadline in each dated work link', () => {
    const patients = buildPatients().map(p => ({ ...p, analysis: analyze(p, 0) }));
    const data = { order: patients.map(p => p.id), patients: Object.fromEntries(patients.map(p => [p.id, p])) };
    const html = renderToStaticMarkup(React.createElement(Insight, { data }));
    const item = id => html.match(new RegExp(`<a href="#/desk\\?p=${id}"[^>]*>(.*?)</a>`, 's'))[1].replace(/<[^>]+>/g, ' ');
    expect(item('G-323')).toContain('Next fill Nov 29. Fax prescriber today (Nov 24).');
    expect(item('G-306')).toContain('Next fill Dec 15. Fax prescriber by Dec 12.');
    expect(item('G-318')).toContain('Refill due Nov 26. Call patient by Nov 25.');
    expect(item('G-308')).toContain('Hold today (Nov 24).');
    expect(item('G-308')).not.toContain('Next fill');
  });
  it('dates the first tick, so no later tick can be read as today', () => {
    const patients = buildPatients().map(p => ({ ...p, analysis: analyze(p, 0) }));
    const data = { order: patients.map(p => p.id), patients: Object.fromEntries(patients.map(p => [p.id, p])) };
    const html = renderToStaticMarkup(React.createElement(Insight, { data }));
    const strip = html.match(/<svg[^>]*class="a-strip".*?<\/svg>/s)[0];
    const ticks = [...strip.matchAll(/class="a-tick"[^>]*>([^<]*)</g)].map(m => m[1]);
    expect(ticks.slice(0, 2)).toEqual(['Today, Nov 24', 'Dec 1']);
    expect(html).toContain('Today <span>(Nov 24)</span>');
  });
  it('uses the day supply runs out, and today for an urgent clinical call or an existing gap', () => {
    expect(breakOf(state('refill', 2))).toEqual({ key: 'gap', day: 2 });
    expect(breakOf(state('restart', -7))).toEqual({ key: 'gap', day: 0 });
    expect(breakOf(state('other-drug', 20))).toEqual({ key: 'effects', day: 0 });
  });

  it('shows the plotted denominator and puts later dates at different positions', () => {
    const patients = [state('stock', 20), state('stock', 21), state('checkin', 25)]
      .map((analysis, i) => ({ id: String(i), name: 'Synthetic person', analysis }));
    const data = { order: patients.map(p => p.id), patients: Object.fromEntries(patients.map(p => [p.id, p])) };
    const html = renderToStaticMarkup(React.createElement(Insight, { data, go: () => {} }));
    const strip = html.match(/<svg[^>]*class="a-strip".*?<\/svg>/s)[0];
    expect(html).toContain('2 of 3 synthetic patients have a follow-up on this timeline');
    expect(strip).toContain('next 21 days');
    const xs = [...strip.matchAll(/class="a-dot still supply" cx="([^"]+)"/g)].map(m => Number(m[1]));
    expect(xs).toHaveLength(2);
    expect(xs[1]).toBeGreaterThan(xs[0]);
    expect(html).toContain('1 patient has no follow-up plotted');
  });
});

describe('the Insight lead', () => {
  it('leads with the Day 18 check and the brief’s Samuels titration figures', () => {
    const html = renderToStaticMarkup(React.createElement(Insight, { data: { order: [], patients: {} }, go: () => {} }));
    const h1 = html.match(/<h1>(.*?)<\/h1>/s)[1].replace(/<[^>]+>/g, '');
    expect(h1).toBe('Check every new GLP-1 start at Day 18, ten days before the dose steps up.');
    expect(html).toContain('The system checks each start automatically. A technician clears the routine gaps it flags, a pharmacist takes the clinical calls, and the prescriber still makes every dose call.');
    expect(html).toContain('the prescriber still makes every dose call.');
    expect(html).toContain('Checked automatically on Day 18');
    expect(html).toContain('only 23% of semaglutide patients reached 2.4 mg and 28% of tirzepatide patients reached 15 mg');
    expect(html).toContain('pubmed.ncbi.nlm.nih.gov/40762026');
    expect(html).not.toMatch(/prevent a missed GLP-1 refill/);
  });
});
