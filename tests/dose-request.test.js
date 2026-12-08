import { describe, expect, it } from 'vitest';
import { addReplyCheck, newEntry, readHandoff, replyOutcome } from '../src/ui/danaHandoff.js';
import { faxEvidence } from '../src/ui/faxEvidence.js';
import data from '../src/data/desk.json';

const dana = data.patients['G-301'];
const day = data.store.today;
const time = '2026-12-04T17:00:00.000Z';

describe('Dana needs a prescription for either strength', () => {
  it.each(['Fax', 'Electronic'])('requests a signed prescription on the %s route and keeps only the request text the system sent on reload', channel => {
    const request = newEntry(dana, day, time, channel);
    expect(dana.rx[0].fillsLeft).toBe(0);
    expect(request.question).toContain('No refills remain');
    expect(request.question).toMatch(/signed prescription for (either|the) strength/i);
    expect(request).toMatchObject({ role: 'System', staffId: 'automatic send' });
    expect(readHandoff(request, dana, day)).toMatchObject(request);
    expect(readHandoff({ ...request, question: request.question + ' Extra instruction.' }, dana, day)).toBeNull();
    expect(readHandoff({ ...request, role: 'Technician' }, dana, day)).toBeNull();
  });

  it('keeps an unsigned continue reply open through reload until a signed page is verified', () => {
    const request = newEntry(dana, day, time);
    const unchecked = addReplyCheck(request, 'unsigned', time);
    const reopened = readHandoff(unchecked, dana, day);
    expect(replyOutcome(dana, reopened)).toMatchObject({ id:'unsigned', complete:false });
    const signed = addReplyCheck(reopened, 'current', time, 'fax', faxEvidence('current').sha256);
    expect(readHandoff(signed, dana, day).checks.map(check => check.result)).toEqual(['unsigned','current']);
  });
});
