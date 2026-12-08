// The work list's state and everything one patient's detail shows, as plain values.
import { useRef, useState } from 'react';
import { BREAKS, breakOf, deskPriority, EFFECT_LABEL, FLAGS, todayList } from '../engine/desk.js';
import { script } from './content.js';
import { dateLabel, dayName, KIND, PRIORITY } from './format.js';
import { DANA_ID, replyOutcome } from './danaHandoff.js';
import { advanceOutreach, outreachKey, readOutreach } from './outreach.js';

export { DANA_ID };
export const isPhone = () => window.matchMedia('(max-width: 760px)').matches;
export const DANA_REQUEST = `#/desk?p=${DANA_ID}`;

// Routine requests go out on their own: the next-strength or refill prescription and the approval update.
// A person steps in only when the reply is late, needs a choice, or the plan denies it. Clinical faxes stay with the pharmacist.
const AUTO_TYPES = ['step', 'renew', 'pa'];
export const autoSent = (a) => a.action.kind === 'fax' && AUTO_TYPES.includes(a.action.type);
// The work list group. Automatic requests leave the deadline groups, so Cannot wait counts only what needs a person.
// Once a reply or outreach is logged, a person owns the follow-up and it returns to the deadline groups.
export const deskGroup = (p) => (autoSent(p.analysis) && !p.staffOwned ? 'auto' : p.analysis.priority);
export function autoTitle(a) {
  if (!autoSent(a)) return a.action.title;
  if (a.action.type === 'pa') return 'The system asked the prescriber to update the prior authorization';
  return `The system requested the ${a.action.type === 'step' ? a.next : a.current}\u00a0mg prescription`;
}
export function autoNote(a) {
  const check = dateLabel(Math.max(0, Math.min(1, a.nextFillDay - 1)));
  return a.action.type === 'pa'
    ? 'A technician steps in only if the plan denies it.'
    : `A technician steps in only if no reply arrives by ${check}, or if the reply needs a choice.`;
}

// Each patient's next break and the day it hits.
export function breakPoints(data) {
  return data.order.map((id) => data.patients[id]).map((p) => ({ p, b: breakOf(p.analysis, 0) })).filter((x) => x.b);
}
export const BREAK_LANES = BREAKS;

// The plotted date describes the fill at risk. A call or fax can be due earlier.
export function timelineTiming({ p, b }) {
  const { kind, by, type } = p.analysis.action;
  const fill = type === 'refill' ? 'Refill due' : 'Next fill';
  const affected = b.day > 0 ? `${fill} ${dateLabel(b.day)}.` : '';
  if (by == null) return affected;
  const due = by <= 0 ? `today (${dateLabel(0)})` : by === b.day ? 'that day' : `by ${dateLabel(by)}`;
  return [affected, `${KIND[kind].label} ${due}.`].filter(Boolean).join(' ');
}

// A retail barrier can coexist with an urgent clinical action.
export const BARRIERS = [
  { key: 'prescription', label: 'Prescription needed', flags: ['no-rx'], detail: 'A prescription is missing for the planned fill.' },
  { key: 'cost', label: 'Cost or coverage', flags: ['card', 'bridge'], detail: 'A savings card ends before the next fill, or the pharmacist needs to check coverage.' },
  { key: 'authorization', label: 'Prior authorization', flags: ['pa'], detail: 'An approval ends before the next fill or excludes the next strength.' },
  { key: 'stock', label: 'Out of stock', flags: ['stock'], detail: 'The next strength is out of stock at this store.' },
];

export function retailView(patients, timing, barrier) {
  const inTime = (p) => timing === 'all' || deskGroup(p) === timing;
  const hasBarrier = (p, issue) => p.analysis.blockers.some((b) => issue.flags.includes(b.key));
  const selected = BARRIERS.find((issue) => issue.key === barrier);
  const cohort = selected ? patients.filter((p) => hasBarrier(p, selected)) : patients;
  const timed = patients.filter(inTime);
  return {
    scale: Math.max(1, ...BARRIERS.map((issue) => patients.filter((p) => hasBarrier(p, issue)).length)),
    visible: cohort.filter(inTime),
    cohortTotal: cohort.length,
    barriers: Object.fromEntries(BARRIERS.map((issue) => [issue.key, timed.filter((p) => hasBarrier(p, issue)).length])),
    deadlines: Object.fromEntries(PRIORITY.map((g) => [g.key, cohort.filter((p) => deskGroup(p) === g.key).length])),
  };
}

// The chart stays at the encounter. Only the work list shows the handoff's current action.
function withWorkAction(p, title, by, blockers, weekday) {
  const action = { ...p.analysis.action, title, by };
  const priority = deskPriority({ action }, 0, weekday);
  return { ...p, staffOwned: true, analysis: { ...p.analysis, action, priority, mustToday: priority === 'now', blockers } };
}

function retailWorkItem(p, record, weekday) {
  if (!record?.next || p.analysis.action.kind === 'hold') return p;
  const latest = record.history.at(-1);
  // Once the outreach succeeds the next shift owns the follow-up. A pending
  // check keeps an existing later deadline. New evidence starts a new task.
  const firstFollowup = record.history[0].caseDay + 1;
  const by = record.resolved ? latest.caseDay : Math.max(
    p.analysis.action.by, latest.caseDay, record.complete ? firstFollowup : 0
  );
  const blockers = record.resolved ? p.analysis.blockers.filter(b => b.key !== record.type) : p.analysis.blockers;
  return withWorkAction(p, record.next, by, blockers, weekday);
}

function danaWorkItem(dana, entry, weekday) {
  const outcome = replyOutcome(dana, entry);
  const fullOrder = outcome?.fullOrderReviewed === true;
  const by = fullOrder ? entry.runoutDay : entry.checkDay;
  let title = `Check the ${entry.channel === 'Electronic' ? 'prescription inbox' : 'fax inbox'} by ${dateLabel(by)}`;
  let status = entry.channel === 'Electronic' ? 'request logged' : 'fax sent';
  if (fullOrder) {
    status = 'order received';
    title = `Check the dispensing record for the signed ${dana.analysis[outcome.id]} mg order. Estimated runout ${dateLabel(by)}.`;
  } else if (outcome?.complete) {
    status = 'dose confirmed';
    title = `Verify the full prescription for ${dana.analysis[outcome.id]} mg before estimated runout on ${dateLabel(entry.runoutDay)}.`;
  } else if (outcome) {
    status = 'still open';
    title = `${outcome.row} before ${dateLabel(entry.runoutDay)}`;
  }
  const blockers = fullOrder ? dana.analysis.blockers.filter(b => b.key !== 'no-rx') : dana.analysis.blockers;
  return { ...withWorkAction(dana, title, by, blockers, weekday), followupStatus: status };
}

export function worklistPatients(data, entry, records = {}) {
  const weekday = new Date(data.store.today).getUTCDay();
  const byId = new Map();
  for (const id of data.order) {
    const p = data.patients[id];
    byId.set(id, id === DANA_ID && entry ? danaWorkItem(p, entry, weekday) : retailWorkItem(p, records[id], weekday));
  }
  return todayList([...byId.values()].map(p => p.analysis), 0).map(a => byId.get(a.id));
}

// The work list's state: filters, selection, done marks and the phone sheet.
export function useDesk(data, initial, handoff) {
  const [filter, changeFilter] = useState('all');
  const [barrier, changeBarrier] = useState('all');
  const key = outreachKey(data.store.today);
  const [records, setRecords] = useState(() => readOutreach(key, data));
  const currentRecords = useRef(records);
  const [saved, setSaved] = useState(true);
  const done = {};
  for (const item of Object.values(records)) {
    if (item.complete) done[item.caseId] = new Date(item.enteredAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  if (handoff.entry) done[DANA_ID] = handoff.entry.enteredAt;
  function recordOutreach(id, choice) {
    const previous = currentRecords.current[id] || null;
    const entry = advanceOutreach(data.patients[id], previous, choice, new Date().toISOString());
    if (!entry || entry === previous) return;
    const next = { ...currentRecords.current, [id]: entry };
    currentRecords.current = next;
    open(id);
    setRecords(next);
    try {
      window.sessionStorage.setItem(key, JSON.stringify(next));
      setSaved(true);
    } catch {
      setSaved(false);
    }
  }
  function markDone(id) {
    if (id === DANA_ID) {
      open(id);
      handoff.record();
    } else recordOutreach(id, 'contact');
  }
  const all = worklistPatients(data, handoff.entry, records);
  const view = retailView(all, filter, barrier);
  const groups = PRIORITY.map((g) => ({ ...g, rows: view.visible.filter((x) => deskGroup(x) === g.key) })).filter((g) => g.rows.length);
  const [selected, setSelected] = useState(initial);
  const [sheet, setSheet] = useState(!!(initial && data.patients[initial]));
  const selectedId = sheet && selected ? selected : (view.visible.find(x => x.id === selected) || view.visible[0])?.id;
  const p = data.patients[selectedId];
  const setFilter = value => { setSheet(false); changeFilter(value); };
  const setBarrier = value => { setSheet(false); changeBarrier(value); };
  const sheetHandoff = { ...handoff, check(...args) {
    open(DANA_ID);
    handoff.check(...args);
  } };
  const left = all.filter((x) => x.analysis.priority === 'now' && !done[x.id] && !autoSent(x.analysis)).length;
  const open = (id) => { setSelected(id); setSheet(true); };
  return { all, view, groups, filter, setFilter, barrier, setBarrier, done, handoff: sheetHandoff, markDone, records, saved, recordOutreach, sel: p?.id, open, sheet, close: () => setSheet(false), left, p };
}

export const headline = (left) => (left ? `${left} ${left === 1 ? 'start needs' : 'starts need'} a person today` : 'No start needs a person today');

// Everything the detail pane shows for one patient, as plain values.
export function detailOf(p, data, done) {
  const a = p.analysis;
  const prod = data.products[p.product];
  const k = KIND[a.action.kind];
  const lines = [...script(p, a, prod), ...a.say].filter(Boolean);
  const auto = autoSent(a);
  const verb = auto ? 'Record the prescriber’s reply' : a.action.kind === 'fax' ? 'Mark fax as sent' : a.action.kind === 'hold' ? 'Patient and prescriber reached' : 'Mark called';
  const sayLabel = a.action.kind === 'hold' ? 'Call the patient first' : a.action.type === 'restart' ? 'Confirm with the patient first' : a.action.kind === 'fax' ? 'Then tell the patient' : 'What to say';
  const when = a.action.by == null ? null : a.action.by <= 0 ? 'Today' : `By ${dayName(a.action.by)}`;
  const quiet = a.action.kind === 'none' && lines.length === 0 ? `The desk looks again on ${dateLabel(Math.max(1, (a.stepDueDay ?? a.nextFillDay) - 3))}, three days before the next fill.` : null;
  const plain = (r) => r.effects.filter((e) => !FLAGS.includes(e.key));
  const faxRefs = `Days covered since the first fill: ${a.coverage.covered} of ${a.coverage.elapsed}.${a.coverage.gapDays > 0 ? ` Recorded fills leave a ${a.coverage.gapDays}-day gap.` : ''} Last side-effect check: ${a.lastReport ? `${dateLabel(a.lastReport.day)}, ${plain(a.lastReport).length ? plain(a.lastReport).map((e) => `${EFFECT_LABEL[e.key].toLowerCase()} (${e.level})`).join(', ') : 'none reported'}` : 'none yet'}.`;
  const fax = a.action.kind === 'fax' ? {
    to: `${p.prescriber.name}, ${p.prescriber.practice}`,
    from: 'Example pharmacy',
    re: `${p.name}, ${p.age}. ${prod.brand} ${a.current} mg weekly, week ${a.week}`,
    ask: a.action.ask,
    reply: a.action.reply || ['Agree, prescription sent', 'Keep current dose', 'Call me'],
    refs: faxRefs,
  } : null;
  // Side effects
  const r = a.report;
  const tol = a.tolerability;
  const effects = r ? plain(r) : [];
  const flags = r ? r.effects.filter((e) => FLAGS.includes(e.key)) : [];
  const effTone = !r ? 'plain' : { hold: 'stop', 'other-drug': 'stop', slow: 'step', lower: 'step', reassess: 'step', continue: 'ok' }[tol.call];
  const effLabel = !r ? 'No report yet' : { hold: 'Hold', 'other-drug': 'Ask about the other drug', slow: 'Slow down', lower: 'Lower maintenance', reassess: 'Reassess', continue: 'Continue' }[tol.call];
  const effNote = `${r && (effects.length || flags.length) ? `Reported ${dateLabel(r.day)}. ${tol.why} ` : r ? '' : 'The first check-in records any side effects. '}Every dose decision goes to the prescriber.`;
  const effNone = r && !effects.length && !flags.length ? `None reported on ${dateLabel(r.day)}.` : null;
  // Next fill
  const held = a.action.kind === 'hold';
  const late = a.coverage.gapDays > 0;
  const fill = held
    ? { title: 'Next fill', when: 'On hold', lines: [{ tone: 'stop', text: 'No fill until the prescriber decides.' }] }
    : {
      title: late ? 'Supply' : 'Before the next fill',
      when: late ? `gap since ${dateLabel(a.nextFillDay)}` : dateLabel(a.nextFillDay),
      lines: [
        ...(late ? [{ tone: 'stop', text: `Recorded fills leave a ${a.coverage.gapDays}-day gap. Confirm the last dose with the patient.` }] : []),
        ...(a.blockers.length ? a.blockers.map((b) => ({ tone: b.key === 'bridge' || b.key === 'card' ? 'step' : 'info', text: b.label }))
          : late ? [] : [{ tone: 'ok', text: `Prescription on file${p.pa ? ', approval covers it' : ''}${p.card ? ', savings card active' : ''}. Nothing blocking.` }]),
      ],
    };
  const ladderFoot = `Label steps ${prod.steps.join(', ')} mg, at least 4 weeks each. Prescriber's target ${p.target} mg.`;
  return {
    a, prod, k, lines, verb, auto, autoNote: auto ? autoNote(a) : null, title: autoTitle(a), sayLabel, when, quiet, fax, isDone: !!done[p.id], doneAt: done[p.id],
    effects: { tone: effTone, label: effLabel, flags: flags.map((e) => EFFECT_LABEL[e.key]), list: effects.map((e) => ({ key: e.key, label: EFFECT_LABEL[e.key], level: e.level })), note: effNote, none: effNone },
    fill, ladderFoot, ladderHeld: held || a.action.type === 'restart', cite: a.action.cite, schedule: prod.schedule, missedRule: prod.missedRule, missedCite: prod.missedCite,
  };
}

export const TABS = [
  { key: 'why', label: 'Insight' },
  { key: 'desk', label: 'Work list' },
  { key: 'pilot', label: 'Pilot' },
];
