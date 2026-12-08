import { describe, expect, it } from 'vitest';
import data from '../src/data/desk.json';
import { autoSent, retailView, worklistPatients } from '../src/ui/deskState.js';
import { addReplyCheck, DANA_ID, newEntry, readHandoff, SHIFT_STAFF } from '../src/ui/danaHandoff.js';
import { faxEvidence } from '../src/ui/faxEvidence.js';
import { electronicEvidence, historicOrderId } from '../src/ui/electronicRequest.js';
import { advanceOutreach, outreachOptions, restoreOutreach } from '../src/ui/outreach.js';

const patients = data.order.map((id) => data.patients[id]);

describe('retail access cohorts', () => {
  it('reconciles the chart to the full work list and its time filters', () => {
    const all = retailView(patients, 'all', 'all');
    expect(all.visible).toEqual(patients);
    expect(all.barriers).toEqual({ prescription: 9, cost: 3, authorization: 2, stock: 2 });
    expect(all.deadlines).toEqual({ now: 8, soon: 10, later: 1, auto: 7, track: 6 });
    // Cannot wait counts only starts that need a person, so it matches the work list headline.
    expect(all.deadlines.now).toBe(patients.filter(p => p.analysis.priority === 'now' && !autoSent(p.analysis)).length);
    const urgentCost = retailView(patients, 'now', 'cost');
    expect(urgentCost.barriers).toEqual({ prescription: 3, cost: 1, authorization: 0, stock: 0 });
    expect(urgentCost.deadlines).toEqual({ now: 1, soon: 2, later: 0, auto: 0, track: 0 });
    expect(urgentCost.visible.map(p => p.id)).toEqual(['G-324']);
    expect(retailView(patients, 'now', 'stock').visible).toEqual([]);
    expect(retailView(patients, 'soon', 'stock').visible.map(p => p.id)).toEqual(['G-315', 'G-326']);
  });

  it('counts a patient once per issue even when more than one flag is present, without changing care priority', () => {
    const p = { id: 'test', analysis: { priority: 'now', action: { kind: 'hold' }, blockers: [{ key: 'card' }, { key: 'bridge' }, { key: 'stock' }] } };
    const result = retailView([p], 'all', 'cost');
    expect(result.barriers).toEqual({ prescription: 0, cost: 1, authorization: 0, stock: 1 });
    expect(result.visible).toEqual([p]);
    expect(result.visible[0].analysis.action.kind).toBe('hold');
  });
});

describe('Dana’s next shift on the operating work list', () => {
  const dana = data.patients[DANA_ID];
  const at = '2026-12-15T12:00:00.000Z';

  it.each(['Fax', 'Electronic'])('moves a logged %s request to the reply date and keeps the prescription barrier', channel => {
    const entry = newEntry(dana, data.store.today, at, channel);
    const rows = worklistPatients(data, entry);
    const view = retailView(rows, 'soon', 'prescription');
    const row = view.visible.find(p => p.id === DANA_ID);
    expect(row.analysis.action.by).toBe(entry.checkDay);
    expect(row.analysis.action.title).toContain('Dec 16');
    expect(row.followupStatus).toBe(channel === 'Fax' ? 'fax sent' : 'request logged');
    expect(view.cohortTotal).toBe(9);
    expect(retailView(rows, 'all', 'all').deadlines).toEqual({ now: 8, soon: 11, later: 1, auto: 6, track: 6 });
    expect(rows.slice(0, 2)).toEqual(patients.slice(0, 2));
    expect(dana.analysis.priority).toBe('now');
  });

  it.each(['Fax', 'Historical electronic'])('retains the missing prescription and its verification task for a signed dose from %s', source => {
    const electronic = source !== 'Fax';
    const entry = newEntry(dana, data.store.today, at, electronic ? 'Electronic' : 'Fax');
    const message = electronic ? { ...electronicEvidence(dana, entry, 'current'), messageId: historicOrderId(dana, 'current') } : undefined;
    const check = electronic ? { source: 'electronic', message } : { source: 'fax', pageSha: faxEvidence('current').sha256 };
    entry.checks = [{ result: 'current', checkedAt: at, staffId: SHIFT_STAFF, ...check }];
    const rows = worklistPatients(data, readHandoff(entry, dana, data.store.today));
    const issues = retailView(rows, 'soon', 'prescription');
    const row = issues.visible.find(p => p.id === DANA_ID);
    expect(row?.followupStatus).toBe('dose confirmed');
    expect(row.analysis.action.title).toContain('Verify the full prescription');
    expect(row.analysis.action.title).toContain('0.25 mg');
    expect(issues.cohortTotal).toBe(9);
  });

  it.each(['next', 'current'])('removes the missing prescription after a verified full electronic %s order and keeps the dispensing task', result => {
    const entry = newEntry(dana, data.store.today, at, 'Electronic');
    const saved = addReplyCheck(entry, result, at, 'electronic', electronicEvidence(dana, entry, result), dana);
    const rows = worklistPatients(data, readHandoff(saved, dana, data.store.today));
    const issues = retailView(rows, 'all', 'prescription');
    expect(issues.barriers.prescription).toBe(8);
    expect(issues.visible.map(p => p.id)).not.toContain(DANA_ID);
    const row = retailView(rows, 'all', 'all').visible.find(p => p.id === DANA_ID);
    expect(row.followupStatus).toBe('order received');
    expect(row.analysis.action.by).toBe(entry.runoutDay);
    expect(row.analysis.action.title).toContain('dispensing');
    expect(row.analysis.action.title).toContain(dana.analysis[result] + ' mg');
    expect(rows.filter(p => p.id !== DANA_ID)).toEqual(patients.filter(p => p.id !== DANA_ID));
    expect(dana.analysis.blockers.some(b => b.key === 'no-rx')).toBe(true);
  });

  it.each([['Fax', 'fax', 'ambiguous'], ['Electronic', 'electronic', 'denied']])('keeps the %s unresolved decision and source-specific action open', (channel, source, result) => {
    const entry = { ...newEntry(dana, data.store.today, at, channel), checks: [{result,source}] };
    const rows = worklistPatients(data, entry);
    const row = retailView(rows, 'soon', 'prescription').visible.find(p => p.id === DANA_ID);
    expect(row.followupStatus).toBe('still open');
    expect(row.analysis.action.by).toBe(entry.checkDay);
    expect(row.analysis.action.title).toMatch(/prescriber/i);
  });
});

describe('verified retail barriers on the operating work list', () => {
  it.each([['G-315', 'stock'], ['G-313', 'pa']])('removes only the resolved barrier on %s', (id, type) => {
    const original = data.patients[id];
    const first = { ...original, analysis: { ...original.analysis, blockers: [...original.analysis.blockers, {key: 'bridge'}] } };
    const example = { ...data, patients: { ...data.patients, [id]: first } };
    const originalReceipt = advanceOutreach(first, null, type === 'stock' ? 'ordered' : 'faxed', '2026-12-15T12:00:00.000Z');
    const confirmation = outreachOptions(first, originalReceipt).find(option => option.source);
    const pending = { [id]: originalReceipt };
    const resolved = { [id]: advanceOutreach(first, originalReceipt, confirmation, '2026-12-16T12:00:00.000Z') };
    const issue = type === 'stock' ? 'stock' : 'authorization';
    const pendingRows = worklistPatients(example, null, pending);
    expect(retailView(pendingRows, 'all', issue).visible.map(p => p.id)).toContain(id);
    const entry = newEntry(example.patients[DANA_ID], example.store.today, '2026-12-15T12:00:00.000Z');
    const resolvedRows = worklistPatients(example, entry, resolved);
    expect(retailView(resolvedRows, 'all', issue).visible.map(p => p.id)).not.toContain(id);
    expect(retailView(resolvedRows, 'all', 'cost').visible.map(p => p.id)).toContain(id);
    expect(resolvedRows.find(p => p.id === id).analysis.priority).toBe('soon');
    expect(first.analysis.blockers.map(b => b.key)).toContain(type);
  });
});

describe('dated next-shift retail actions', () => {
  const at = '2026-12-15T12:00:00.000Z';
  const after = '2026-12-16T12:00:00.000Z';
  function checkRows(p, receipt) {
    const restored = restoreOutreach({ [p.id]: receipt }, data);
    const rows = worklistPatients(data, null, restored);
    expect(rows.slice(0, 2)).toEqual(patients.slice(0, 2));
    return rows.find(row => row.id === p.id).analysis;
  }

  it.each([['G-313', 'faxed', 'approved'], ['G-315', 'ordered', 'received']])('assigns the new task on %s to the recorded next shift', (id, first, second) => {
    const p = data.patients[id];
    const original = p.analysis.action.by;
    const initial = advanceOutreach(p, null, first, at);
    const option = outreachOptions(p, initial).find(item => item.id === second);
    const receipt = advanceOutreach(p, initial, option, after);
    const projected = checkRows(p, receipt);
    expect(projected.action.by).toBe(receipt.history.at(-1).caseDay);
    expect(projected.priority).toBe('soon');
    expect(projected.mustToday).toBe(false);
    expect(projected.action.title).toBe(receipt.next);
    expect(p.analysis.action.by).toBe(original);
  });

  it.each([['G-313', 'faxed', 'plan-pending'], ['G-315', 'ordered', 'delivery-pending'],
    ['G-324', 'renewal', 'cost-pending'], ['G-316', 'eligibility', 'eligibility-pending']])('keeps pending checks at the next shift or a later existing deadline for %s', (id, first, second) => {
    const p = data.patients[id];
    const initial = advanceOutreach(p, null, first, at);
    const receipt = advanceOutreach(p, initial, second, after);
    for (const item of [initial, receipt]) {
      const projected = checkRows(p, item);
      expect(projected.action.by).toBe(Math.max(1, p.analysis.action.by));
      expect(projected.priority).toBe('soon');
      expect(projected.action.title).toBe(item.next);
      expect(projected.blockers).toEqual(p.analysis.blockers);
    }
  });

  it('retains the original due-today outreach when the first fax fails', () => {
    const p = data.patients['G-313'];
    const failed = advanceOutreach(p, null, 'unconfirmed', at);
    const projected = checkRows(p, failed);
    expect(projected.action.by).toBe(0);
    expect(projected.priority).toBe('now');
    expect(projected.mustToday).toBe(true);
  });
});
