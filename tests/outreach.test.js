import { describe, expect, it } from 'vitest';
import data from '../src/data/desk.json';
import { advanceOutreach, outreachOptions, makeOutreach, restoreOutreach, outreachKey } from '../src/ui/outreach.js';

const at = '2026-12-15T12:45:00.000Z';
const stock = data.patients['G-315'];
const cost = data.patients['G-324'];
const pa = data.patients['G-313'];
const later = '2026-12-16T15:00:00.000Z';

describe('fictional work-list outreach', () => {
  it('offers the matching source-specific choices only where the primary action calls for them', () => {
    const covered = data.order.filter(id => outreachOptions(data.patients[id]).length);
    expect(covered.sort()).toEqual(['G-313','G-314','G-315','G-316','G-323','G-324','G-326']);
    expect(outreachOptions(stock)[0].label).toBe('Order placed');
    expect(outreachOptions(cost).map(x => x.id)).toContain('renewal');
    expect(outreachOptions(pa).map(x => x.id)).toContain('faxed');
    expect(outreachOptions(data.patients['G-316']).map(x => x.id)).toContain('eligibility');
  });

  it('keeps failed contacts due and records a later completed outreach with its own next check', () => {
    const pending = makeOutreach(stock, 'unconfirmed', at);
    expect(pending.complete).toBe(false);
    const ordered = makeOutreach(stock, 'ordered', at);
    expect(ordered.complete).toBe(true);
    expect(ordered.next).toMatch(/delivery/i);
    expect(ordered.owner).toBe('Next-shift pharmacist');
    expect(ordered.staff).toBe('RPh-07');
    expect(makeOutreach(cost, 'ordered', at)).toBeNull();
    expect(makeOutreach(stock, 'contact', at)).toBeNull();
  });

  it('reopens only valid entries for the current action and discards arbitrary stored text', () => {
    const receipt = makeOutreach(stock, 'unconfirmed', at);
    const rows = {
      [stock.id]: { ...receipt, label: 'not from the case' },
      [cost.id]: receipt,
      [pa.id]: { id: 'faxed', enteredAt: 'bad', type: 'pa' },
    };
    expect(restoreOutreach(rows, data)).toEqual({ [stock.id]: receipt });
    expect(restoreOutreach(null, data)).toEqual({});
    expect(restoreOutreach([], data)).toEqual({});
  });

  it('keeps ordinary and protected mounts separate and treats equivalent URLs consistently', () => {
    const key = path => outreachKey(data.store.today, path);
    expect(key('/')).not.toBe(key('/demos/glp1-start-desk/'));
    expect(key('/demos/glp1-start-desk/')).toBe(key('/demos/glp1-start-desk/index.html'));
  });

  it('restores ordinary contact marks while excluding the dedicated Dana encounter and untouched cases', () => {
    const ordinary = data.order.map(id => data.patients[id]).find(p => p.analysis.action.kind === 'hold');
    const saved = makeOutreach(ordinary, 'contact', at);
    expect(restoreOutreach({[ordinary.id]: saved},data)[ordinary.id]).toEqual(saved);
    expect(makeOutreach(data.patients['G-301'], 'contact', at)).toBeNull();
    const quiet = data.order.map(id => data.patients[id]).find(p => p.analysis.action.kind === 'none');
    expect(makeOutreach(quiet, 'contact', at)).toBeNull();
  });

  it.each([{ p: stock, initial: 'ordered', confirmation: 'received' }, { p: pa, initial: 'faxed', confirmation: 'approved' }])('requires matching source evidence for $confirmation', ({ p, initial, confirmation }) => {
    const opened = makeOutreach(p, initial, at);
    expect(opened).toMatchObject({ complete: true, resolved: false });
    const supplied = outreachOptions(p, opened).find(item => item.id === confirmation).source;
    expect(supplied.strength).toBe(p.analysis.next);
    expect(advanceOutreach(p, opened, confirmation, later)).toBe(opened);
    expect(advanceOutreach(p, opened, { id: confirmation, source: { ...supplied, strength: 123 } }, later)).toBe(opened);
    expect(advanceOutreach(p, null, { id: confirmation, source: supplied }, later)).toBeNull();
    const completed = advanceOutreach(p, opened, { id: confirmation, source: supplied }, later);
    expect(completed).toMatchObject({ resolved: true, source: supplied, staff: 'RPh-12', enteredAt: later });
    expect(completed.history).toMatchObject([
      { id: initial, enteredAt: at, staff: 'RPh-07', caseDay: 0 },
      { id: confirmation, enteredAt: later, staff: 'RPh-12', caseDay: 1, source: supplied },
    ]);
    expect(restoreOutreach({ [p.id]: completed }, data)[p.id]).toEqual(completed);
    const corrupt = structuredClone(completed);
    corrupt.history[1].source.strength = 123;
    expect(restoreOutreach({ [p.id]: corrupt }, data)[p.id]).toEqual(opened);
    expect(advanceOutreach(p, completed, initial, later)).toBe(completed);
    const legacy = { id: initial, caseId: p.id, type: p.analysis.action.type, complete: true, staff: 'RPh-07', enteredAt: at };
    expect(restoreOutreach({ [p.id]: legacy }, data)[p.id]).toEqual(opened);
  });

  it.each([{ p: cost, initial: 'renewal', pending: 'cost-pending' }, { p: data.patients['G-316'], initial: 'eligibility', pending: 'eligibility-pending' }])('keeps $pending open after restoring an older completed contact', ({ p, initial, pending }) => {
    const legacy = { id: initial, caseId: p.id, type: p.analysis.action.type, complete: true, enteredAt: at, staff: 'RPh-07' };
    const restored = restoreOutreach({ [p.id]: legacy }, data)[p.id];
    expect(restored).toMatchObject({ complete: true, resolved: false, enteredAt: at });
    const checked = advanceOutreach(p, restored, pending, later);
    expect(checked).toMatchObject({ resolved: false, id: pending, staff: 'RPh-12' });
    expect(checked.history).toHaveLength(2);
    expect(checked.next).not.toMatch(/\$|eligible for coverage/i);
    expect(restoreOutreach({ [p.id]: checked }, data)[p.id]).toEqual(checked);
    expect(outreachOptions(p, checked).map(item => item.id)).toContain(pending);
    expect(advanceOutreach(p, checked, pending, later)).toBe(checked);
    expect(advanceOutreach(p, checked, pending, '2026-12-16T16:00:00.000Z').history).toHaveLength(3);
  });

  it('keeps pending outreach open with a different inventory source, altered product or outdated plan approval', () => {
    const otherStock = data.patients['G-326'];
    const opened = makeOutreach(stock, 'ordered', at);
    const otherSource = outreachOptions(otherStock, makeOutreach(otherStock, 'ordered', at)).find(item => item.id === 'received').source;
    expect(advanceOutreach(stock, opened, { id: 'received', source: otherSource }, later)).toBe(opened);
    const received = outreachOptions(stock, opened).find(item => item.id === 'received');
    received.source.product = 'other';
    expect(advanceOutreach(stock, opened, received, later)).toBe(opened);
    const authorization = makeOutreach(pa, 'faxed', at);
    const laterFill = { ...pa, analysis: { ...pa.analysis, nextFillDay: 91 } };
    expect(outreachOptions(laterFill, authorization).map(item => item.id)).toEqual(['plan-pending']);
  });
});
