// Routine requests read as sent by the system. A person records only the reply or the exception.
import { describe, expect, it } from 'vitest';
import data from '../src/data/desk.json';
import { autoSent, autoTitle, detailOf, headline } from '../src/ui/deskState.js';
import { outreachOptions, makeOutreach } from '../src/ui/outreach.js';

const detail = (id) => detailOf(data.patients[id], data, {});

describe('automatic requests', () => {
  it('runs the demo on Dec 15 with Dana at Day 18 and ten days of supply', () => {
    const dana = data.patients['G-301'];
    expect(data.store.today).toBe('2026-12-15');
    expect(dana.fills.at(-1).day).toBe(-18);
    expect(dana.analysis.nextFillDay).toBe(10);
  });

  it('shows Dana’s next-strength request as sent by the pharmacy system', () => {
    const d = detail('G-301');
    expect(d.auto).toBe(true);
    expect(d.verb).toBe('Record the prescriber’s reply');
    expect(d.title).toBe('The system requested the 0.5 mg prescription');
    expect(d.autoNote).toBe('A technician steps in only if no reply arrives by Dec 16, or if the reply needs a choice.');
    expect(d.fax.from).toBe('Example pharmacy');
  });

  it('shows Rita’s approval update as sent, with a person only on a denial', () => {
    const rita = data.patients['G-313'];
    const d = detail('G-313');
    expect(d.title).toBe('The system asked the prescriber to update the prior authorization');
    expect(d.autoNote).toBe('A technician steps in only if the plan denies it.');
    expect(outreachOptions(rita).map((o) => o.label)).toEqual(['Nothing yet, request delivered', 'Fax did not go through']);
    expect(makeOutreach(rita, 'faxed', '2026-12-15T12:00:00.000Z')).toMatchObject({ owner: 'System', next: expect.stringContaining('only if the plan denies it') });
  });

  it('keeps clinical calls with the pharmacist', () => {
    const luis = detail('G-308');
    expect(luis.auto).toBe(false);
    expect(luis.verb).toBe('Patient and prescriber reached');
    expect(luis.title).toBe('Hold the next dose, call the prescriber today');
    for (const id of ['G-305', 'G-310', 'G-311', 'G-307']) expect(detail(id)).toMatchObject({ auto: false, verb: 'Mark fax as sent' });
  });

  it('counts only the starts that need a person in the headline', () => {
    const all = data.order.map((id) => data.patients[id]);
    const now = all.filter((p) => p.analysis.priority === 'now');
    expect(all.filter((p) => autoSent(p.analysis))).toHaveLength(7);
    expect(now.filter((p) => !autoSent(p.analysis))).toHaveLength(8);
    expect(headline(8)).toBe('8 starts need a person today');
    expect(headline(1)).toBe('1 start needs a person today');
    expect(autoTitle(data.patients['G-308'].analysis)).toBe(data.patients['G-308'].analysis.action.title);
  });
});
