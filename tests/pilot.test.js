import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import Pilot from '../src/ui/Pilot.jsx';
import { parseRoute } from '../src/ui/route.js';

const text = (el) => renderToStaticMarkup(React.createElement(el)).replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');

describe('Pilot view and retired plans route', () => {
  const pilot = text(Pilot);

  it('routes #/plans to the pilot tab', () => {
    expect(parseRoute('#/plans').tab).toBe('pilot');
    expect(parseRoute('#/plans?section=report').tab).toBe('pilot');
    expect(parseRoute('#/pilot').tab).toBe('pilot');
  });

  it('matches the reviewed business case: records pull first, the chain as first buyer, no employer test', () => {
    for (const s of ['Records pull, no patient contact', 'on-time step-up fills', 'Short store test', 'comparison stores', 'minutes per flagged gap', 'The pharmacy chain', 'Medicare plans, diabetes GLP-1s only', 'Ozempic and Mounjaro', 'not count Wegovy or Zepbound', 'A PBM service fee', 'Not claimed:', 'medical savings']) {
      expect(pilot, s).toContain(s);
    }
    expect(pilot.indexOf('The pharmacy chain')).toBeLessThan(pilot.indexOf('Medicare plans'));
    expect(pilot.indexOf('Medicare plans')).toBeLessThan(pilot.indexOf('A PBM service fee'));
    for (const s of ['$226,574', '92 stores', '$30 a month', 'employer’s statement', 'Fund the test separately', 'not a Medicare Star Ratings measure', 'Week-24 outcome']) {
      expect(pilot, s).not.toContain(s);
    }
  });

  it('does not retain the retired economics, power claim or savings pitch', () => {
    for (const s of ['$25.39', 'about $23', '7.9', '17.1-point lift', '80.1% chance to Scale', '4 points or more', 'waste alone covers', 'stop paying for doses', 'week 12 rate']) {
      expect(pilot, s).not.toContain(s);
    }
  });
});
