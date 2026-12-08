import { describe, expect, it } from 'vitest';
import data from '../src/data/desk.json';
import { newEntry, readHandoff, replyOutcome } from '../src/ui/danaHandoff.js';
import { electronicMessages, matchElectronic } from '../src/ui/electronicRequest.js';
import { faxEvidence } from '../src/ui/faxEvidence.js';

const patient = data.patients['G-301'];
const day = data.store.today;
const enteredAt = '2026-12-15T18:00:00.000Z';
const checkedAt = '2026-12-16T16:00:00.000Z';
const request = newEntry(patient, day, enteredAt, 'Electronic');
const order = electronicMessages(patient, request).find(item => item.id === 'next').message;

describe('Dana’s fictional injection prescription', () => {
  it.each(['current', 'next'])('supplies a labeled single-dose pen and directions for the %s strength', id => {
    const message = electronicMessages(patient, request).find(item => item.id === id).message;
    expect(message).toMatchObject({
      strength: patient.analysis[id], unit: 'mg', volumeMl: 0.5, dosageForm: 'single-dose pen',
      route: 'subcutaneous', frequency: 'weekly', quantity: 4, quantityUnit: 'pens', refills: 0,
      directions: `Inject ${patient.analysis[id]} mg under the skin once weekly.`,
    });
    expect(matchElectronic(patient, request, message).result).toBe(id);
  });

  it.each([
    ['route', 'oral'], ['dosageForm', 'tablet'], ['volumeMl', 1],
    ['quantity', 0], ['quantity', undefined], ['quantity', 0.5], ['quantityUnit', 'mL'],
    ['directions', undefined], ['directions', ''], ['directions', 'Take one tablet by mouth daily.'],
    ['directions', 'Inject 0.25 mg under the skin once weekly.'],
  ])('keeps a mismatched or absent %s open for review', (key, value) => {
    const modified = { ...order, [key]: value };
    expect(matchElectronic(patient, request, modified).result).toBe('mismatch');
    const { requestId, ...unlinked } = modified;
    expect(matchElectronic(patient, request, unlinked, [], true).result).toBe('mismatch');
  });

  it.each(['Fax', 'Electronic'])('reopens the original %s dose evidence and still requires a dispensing check', channel => {
    const origin = newEntry(patient, day, enteredAt, channel);
    const record = channel === 'Electronic'
      ? { source: 'electronic', message: { messageId: 'demo-inbox/G-301/next', requestId: origin.eventId, manual: false } }
      : { source: 'fax', pageSha: 'f83fc6703a9b603edd3bd694309eb63e024254f9d3cb5f87192192f268637ff6' };
    const check = { result: 'next', checkedAt, staffId: 'RPh-12', ...record };
    const reopened = readHandoff({ ...origin, checks: [check] }, patient, day);
    expect(reopened.checks).toEqual([check]);
    if (channel === 'Fax') expect(faxEvidence('next').sha256).toBe(record.pageSha);
    expect(replyOutcome(patient, reopened)).toMatchObject({ complete: true, next: expect.stringMatching(/full prescription.*dated dispensing record.*pickup/is) });
  });
});
