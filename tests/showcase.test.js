// The ?showcase=1 screen shows Dana's prescriber fax beside the next shift's check.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import data from '../src/data/desk.json';
import Showcase, { showcaseRequested, showcaseEntry } from '../src/ui/Showcase.jsx';

const dana = data.patients['G-301'];
const flat = (s) => s.replace(/\s+/g, ' ');
const text = (html) => flat(html.replace(/<[^>]+>/g, '').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&'));

describe('showcase screen', () => {
  const html = renderToStaticMarkup(React.createElement(Showcase, { data }));
  const page = text(html);

  it('shows the fax to Dana’s prescriber with the dose question', () => {
    expect(html).toContain('class="a-fax"');
    expect(page).toContain(`${dana.prescriber.name}, ${dana.prescriber.practice}`);
    expect(page).toContain(flat(dana.analysis.action.ask));
    expect(page).toContain('Dana’s dose request went out on its own');
    expect(page).toContain('FromExample pharmacy');
    expect(page).not.toContain('Pharmacist, example pharmacy');
  });

  it('shows the next-shift check on the reply and the next fill, and nothing more', () => {
    const entry = showcaseEntry(data);
    expect(page).toContain('Next-shift check');
    expect(page).toContain('Request sent automatically.');
    expect(page).toMatch(/A technician steps in only if no reply arrives by Dec 16, before the estimated Dec 25 runout/);
    for (const check of ['Reply and order', 'Dispensing', 'Pickup']) expect(page).toContain(check);
    for (const cut of ['Plan approval', 'Question sent', 'Demo entry', 'Side effects', 'Before the next fill', 'week 4 of 12']) expect(page).not.toContain(cut);
    expect(html).not.toContain('class="ladder"');
    expect(entry.caseId).toBe('G-301');
  });

  it('opens from the query string or a hash route, and only then', () => {
    expect(showcaseRequested('?showcase=1', '')).toBe(true);
    expect(showcaseRequested('?showcase=1', '#/desk')).toBe(true);
    expect(showcaseRequested('', '#/desk?showcase=1')).toBe(true);
    expect(showcaseRequested('', '#/?showcase=1')).toBe(true);
    expect(showcaseRequested('', '#/desk?p=G-301')).toBe(false);
    expect(showcaseRequested('?showcase=0', '')).toBe(false);
    expect(showcaseRequested('', '')).toBe(false);
  });
});

describe('stylesheet', () => {
  const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
  it('holds each section once', () => {
    const headers = css.match(/^\/\* .+/gm);
    expect(headers.length).toBeGreaterThan(10);
    expect(new Set(headers).size).toBe(headers.length);
  });
});

