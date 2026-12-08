import { useRef, useState } from 'react';
import { faxEvidence } from './faxEvidence.js';
import { electronicEvidence, electronicReply, hasDeniedRequest, historicOrderId, priorDoseDecision } from './electronicRequest.js';
import { dateLabel } from './format.js';
import { deskStorageKey } from './deskStorage.js';

export const DANA_ID = 'G-301';
export const STAFF = 'RPh-07';
// A technician sends Dana's routine dose request. A pharmacist checks the signed reply.
export const DANA_STAFF = 'CPhT-07';

// Days count from the demo date. The next shift checks for the reply the next day, or the day before runout if sooner.
export const replyCheckDay = (patient) => Math.max(0, Math.min(1, patient.analysis.nextFillDay - 1));

export function newEntry(patient, day, enteredAt, channel = 'Fax') {
  return {
    eventId: [patient.id, day, channel === 'Electronic' ? 'prescriber-electronic' : 'prescriber-fax'].join('/'),
    caseId: patient.id,
    encounterDate: day,
    enteredAt,
    role: 'Technician',
    staffId: DANA_STAFF,
    channel,
    recipient: [patient.prescriber.name, patient.prescriber.practice].join(', '),
    question: patient.analysis.action.ask,
    checkDay: replyCheckDay(patient),
    runoutDay: patient.analysis.nextFillDay,
  };
}

export const SHIFT_STAFF = 'RPh-12';

export function replyFiles(p) {
  const { current, next } = p.analysis;
  const prescriber = p.prescriber.name;
  return [
    { id: 'next', label: `Signed order for ${next} mg`, source: `${prescriber} signed the returned order for ${next} mg weekly.`, complete: true },
    { id: 'current', label: `Signed order for ${current} mg`, source: `${prescriber} signed the returned order to continue ${current} mg weekly.`, complete: true },
    { id: 'unsigned', label: 'Continue current dose, no prescription', source: `The practice marked “Keep current dose.” No signed prescription accompanies the reply. The ${current} mg prescription has no refills left.`, complete: false },
    { id: 'ambiguous', label: 'Conflicting dose on fax', source: 'The dose line and the prescriber note disagree. The intended strength needs clarification.', complete: false },
    { id: 'callback', label: 'Callback requested', source: `${prescriber} marked “Call me” on the returned fax. No signed order accompanies it.`, complete: false },
    { id: 'missing', label: 'No reply on file', source: 'The incoming fax file has no matching reply or signed order for Dana.', complete: false },
  ];
}

function validTime(value) {
  if (typeof value !== 'string') return false;
  const time = new Date(value);
  return Number.isFinite(time.getTime()) && time.toISOString() === value;
}

const FAX_RESULTS = ['missing', 'unsigned', 'callback', 'ambiguous', 'current', 'next'];
const ELECTRONIC_RESULTS = ['mismatch', 'denied', 'ack', 'current', 'next', 'dose-conflict'];
export const CLINIC_CALLS = {
  unreached: { label: 'Clinic could not be reached', source: 'The pharmacist called the clinic and did not reach the office.' },
  'awaiting-order': { label: 'Office reached, awaiting signed order', source: 'The pharmacist reached the office. No signed order was received on the call.' },
  'awaiting-clarification': { label: 'Office reached, awaiting dose clarification', source: 'The pharmacist reached the office. The prescriber’s intended strength is still unconfirmed.' },
  'awaiting-match': { label: 'Office reached, message still unmatched', source: 'The pharmacist reached the office. The electronic message still needs a verified match.' },
};
export function clinicCallOptions(activeResult) {
  if (['ambiguous', 'dose-conflict'].includes(activeResult)) return ['unreached', 'awaiting-clarification'];
  if (activeResult === 'mismatch') return ['unreached', 'awaiting-match'];
  if (['missing', 'callback', 'unsigned', 'denied', 'unreached'].includes(activeResult)) return ['unreached', 'awaiting-order'];
  return [];
}
const RESULTS_BY_SOURCE = { fax: FAX_RESULTS, electronic: ELECTRONIC_RESULTS, 'inbox-check': ['missing'], phone: Object.keys(CLINIC_CALLS) };

function sameEvidence(expected, evidence) {
  if (!expected || !evidence || typeof evidence !== 'object') return false;
  const keys = Object.keys(expected);
  return Object.keys(evidence).length === keys.length && keys.every(key => Object.hasOwn(evidence, key) && expected[key] === evidence[key]);
}

export function addReplyCheck(entry, result, checkedAt, source = 'fax', evidence, patient, restoring = false) {
  if (!entry || !validTime(checkedAt)) return entry;
  if (!Object.hasOwn(RESULTS_BY_SOURCE, source) || !RESULTS_BY_SOURCE[source].includes(result)) return entry;
  const page = source === 'fax' && faxEvidence(result);
  if (page && evidence !== page.sha256) return entry;
  const checks = entry.checks || [];
  const active = activeReplyCheck(entry);
  const prior = source === 'electronic' && patient && priorDoseDecision(patient, entry);
  const separate = Boolean(prior && active === prior && (result === prior.result || result === 'dose-conflict'));
  const separateAfterDenial = source === 'electronic' && hasDeniedRequest(entry) && ['current', 'next'].includes(result);
  let message;
  if (source === 'electronic') {
    message = patient && electronicEvidence(patient, entry, result);
    if (!message || !evidence || typeof evidence !== 'object') return entry;
    const historicId = restoring && !prior && !separateAfterDenial && historicOrderId(patient, result);
    if (historicId && evidence.messageId === historicId) message = { ...message, messageId: historicId };
    if (!sameEvidence(message, evidence)) return entry;
  }
  if (source === 'electronic' && entry.channel === 'Fax' && ['ack', 'denied'].includes(result)) return entry;
  const held = active?.result === 'dose-conflict';
  if (held && source !== 'phone') return entry;
  if (active && ['current', 'next'].includes(active.result) && !separate) return entry;
  if (hasDeniedRequest(entry) && !separate && !separateAfterDenial && (source === 'electronic' || source === 'inbox-check')) return entry;
  if (source === 'phone' && !clinicCallOptions(active?.result).includes(result)) return entry;
  const staffObservation = source === 'phone' || source === 'inbox-check';
  const previous = checks.filter(check => check.source === source && check.result === result);
  if (previous.some(check => message ? check.message?.messageId === message.messageId : !staffObservation || check.checkedAt === checkedAt)) return entry;
  return { ...entry, checks: [...checks, { result, checkedAt, staffId: SHIFT_STAFF, source, ...(page ? { pageSha: page.sha256 } : {}), ...(message ? { message } : {}) }] };
}

// Rebuild saved records from this fixture, including fax-only entries from earlier releases.
export function readHandoff(saved, patient, day) {
  if (!saved || !validTime(saved.enteredAt)) return null;
  const fax = newEntry(patient, day, saved.enteredAt, saved.channel === 'Electronic' ? 'Electronic' : 'Fax');
  // This exact question shipped with Dana’s original encounter. Keep its wording on the recorded request.
  const originalQuestion = 'Based on the last fill, we estimate the Wegovy 0.25\u00a0mg supply runs out in 2 days. The scheduled step in week 5 is 0.5\u00a0mg weekly. Please send a prescription for that dose if you agree, or tell us to keep 0.25\u00a0mg.';
  if (patient.id === DANA_ID && day === '2026-11-24' && saved.question === originalQuestion) fax.question = originalQuestion;
  if (!Object.keys(fax).every(field => saved[field] === fax[field])) return null;
  let entry = { ...fax, checks: [] };
  for (const check of Array.isArray(saved.checks) ? saved.checks : []) {
    if (check?.staffId !== SHIFT_STAFF) break;
    const next = addReplyCheck(entry, check.result, check.checkedAt, check.source ?? 'fax', check.source === 'electronic' ? check.message : check.pageSha, patient, true);
    if (next === entry) break;
    entry = next;
  }
  return entry;
}

// A callback or a declined electronic request supplies no signed strength to resolve a conflicting fax.
const priority = { missing: -1, ack: 0, mismatch: 1, unsigned: 2, callback: 2, denied: 3, unreached: 3, 'awaiting-order': 3, 'awaiting-clarification': 3, ambiguous: 4, next: 5, current: 5, 'dose-conflict': 6 };

export function activeReplyCheck(entry) {
  return entry?.checks?.reduce((active, check) => {
    if (check.source === 'phone' && active?.result === 'mismatch') return active;
    return !active || priority[check.result] >= priority[active.result] ? check : active;
  }, null);
}

export function replyOutcome(p, entry, check = activeReplyCheck(entry)) {
  if (check?.source === 'electronic' || check?.source === 'inbox-check') {
    const outcome = electronicReply(p, entry, check.result);
    if (!outcome?.complete) return outcome;
    const expected = electronicEvidence(p, entry, check.result);
    if (entry.checks.includes(check) && check.staffId === SHIFT_STAFF && validTime(check.checkedAt) && sameEvidence(expected, check.message)) {
      return { ...outcome, fullOrderReviewed: true };
    }
    return { ...outcome, fullOrderReviewed: false, title: 'Dana’s signed dose decision is on file', label: `Signed dose decision for ${p.analysis[check.result]} mg`,
      row: 'Verify the full prescription', next: 'Verify the full prescription before filling. Check the dated dispensing record. Confirm pickup from its own record.' };
  }
  if (check?.source === 'phone') {
    const reached = check.result === 'awaiting-order';
    const row = reached ? 'Check the fax and prescription inboxes for a new signed order' : `Call ${p.prescriber.practice} again`;
    return {
      ...CLINIC_CALLS[check.result], id: check.result, complete: false, row,
      title: reached ? 'Dana is waiting for a new signed order' : 'Dana’s clinic still needs a call',
      next: `${row} before the estimated ${dateLabel(entry.runoutDay)} runout.`,
    };
  }
  const result = check?.result;
  const file = replyFiles(p).find(f => f.id === result);
  if (!file) return null;
  if (file.complete) return {
    ...file, fullOrderReviewed: false, title: 'Dana’s prescriber confirmed the dose',
    label: `Signed dose of ${p.analysis[result]} mg`, row: 'Verify the full prescription',
    source: `${file.source} The returned page gives no quantity.`,
    next: 'Verify the full prescription before filling. Check the dated dispensing record and confirm pickup from its own record.',
  };
  if (result === 'unsigned') return { ...file, title: 'Dana still needs a signed prescription', row: 'Request a signed prescription for the current strength', next: `Request the signed ${p.analysis.current} mg prescription from ${p.prescriber.practice} before estimated runout on ${dateLabel(entry.runoutDay)}.` };
  if (result === 'ambiguous') return { ...file, title: 'Dana’s fax needs clarification', row: 'Clarify the dose with the prescriber', next: `Call ${p.prescriber.practice} to reconcile the conflicting dose before the estimated ${dateLabel(entry.runoutDay)} runout.` };
  if (result === 'callback') return { ...file, title: 'Dana’s prescriber requested a call', row: 'Return the prescriber’s call', next: `Call ${p.prescriber.practice} to clarify the order before the estimated ${dateLabel(entry.runoutDay)} runout.` };
  return { ...file, title: 'Dana is still awaiting a reply', row: 'Follow up with the prescriber', next: `Follow up with ${p.prescriber.practice} before the estimated ${dateLabel(entry.runoutDay)} runout.` };
}

export function useDanaHandoff(data) {
  const patient = data.patients[DANA_ID];
  const day = data.store.today;
  const key = deskStorageKey('glp1:fax-handoff:v1:' + patient.id + ':' + day);
  const [entry, setEntry] = useState(() => {
    try {
      return readHandoff(JSON.parse(window.sessionStorage.getItem(key)), patient, day);
    } catch {
      return null;
    }
  });
  const current = useRef(entry);
  const [savedInTab, setSavedInTab] = useState(Boolean(entry));
  function save(updated) {
    if (updated === current.current) return;
    current.current = updated;
    try {
      window.sessionStorage.setItem(key, JSON.stringify(updated));
      setSavedInTab(true);
    } catch {
      setSavedInTab(false);
    }
    setEntry(updated);
  }
  function start(channel) {
    if (!current.current) save({ ...newEntry(patient, day, new Date().toISOString(), channel), checks: [] });
  }
  function check(result, source, evidence) {
    save(addReplyCheck(current.current, result, new Date().toISOString(), source, evidence, patient));
  }
  return { entry, record: () => start('Fax'), recordElectronic: () => start('Electronic'), check, savedInTab };
}
