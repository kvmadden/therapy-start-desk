import { DANA_ID, SHIFT_STAFF, STAFF } from './danaHandoff.js';
import { deskStorageKey } from './deskStorage.js';
import { dateLabel, firstName } from './format.js';
import { PRODUCTS } from '../engine/labels.js';

const option = (id, label, next, complete = true) => ({ id, label, next, complete });

// Independent fictional receiving and plan records for the next shift.
const receiving = (caseId, id, product, strength) => ({ caseId, id, product, strength, day: 1, kind: 'receiving', cartons: 1 });
const approval = (caseId, id, product, strength) => ({ caseId, id, product, strength, day: 1, kind: 'authorization', through: 90 });
const sources = [
  receiving('G-315', 'RCV-1427', 'wegovy', 1.7),
  receiving('G-326', 'RCV-1432', 'zepbound', 5),
  approval('G-313', 'PA-0874', 'zepbound', 5),
  approval('G-323', 'PA-0881', 'mounjaro', 7.5),
];

export function sourceDescription(source) {
  const product = PRODUCTS[source.product].brand + ' ' + source.strength + ' mg';
  if (source.kind === 'receiving') return `Store receiving log ${source.id} · ${dateLabel(source.day)}. ${source.cartons} carton of ${product} received.`;
  return `Plan decision ${source.id} · ${dateLabel(source.day)}. Case ${source.caseId} has approval for ${product} through ${dateLabel(source.through)}.`;
}

function nextShiftOptions(p) {
  const type = p.analysis.action.type;
  const name = firstName(p.name);
  const strength = p.analysis.next ?? p.analysis.current;
  const source = sources.find(s => s.caseId === p.id && s.product === p.product && s.strength === strength);
  if (type === 'stock') return [
    ...(source?.kind === 'receiving' ? [{ ...option('received', 'Stock received', `Tell ${name} the stock arrived and arrange the next fill. Confirm pickup separately.`), source: { ...source } }] : []),
    option('delivery-pending', 'Delivery still pending', `Check the receiving log again for ${strength} mg before promising ${name} a pickup time.`, false),
  ];
  if (type === 'pa') return [
    ...(source?.kind === 'authorization' && source.day <= p.analysis.nextFillDay && source.through >= p.analysis.nextFillDay
      ? [{ ...option('approved', 'Plan approval received', `Run the claim for ${strength} mg and confirm the actual copay with ${name}.`), source: { ...source } }] : []),
    option('plan-pending', 'No plan decision on file', `Follow up with the practice and plan before the estimated ${dateLabel(p.analysis.nextFillDay)} fill.`, false),
  ];
  if (type === 'cost') return [option('cost-pending', 'Cost still unconfirmed', `Check the card terms and claim response before quoting ${name} a price.`, false)];
  if (type === 'bridge') return [option('eligibility-pending', 'Eligibility still unconfirmed', `Follow up with the plan before quoting ${name} a copay.`, false)];
  return [];
}

export function outreachOptions(p, previous) {
  if (previous?.resolved) return [];
  if (previous?.complete) return nextShiftOptions(p);
  const { action, next, current } = p.analysis;
  const strength = next ?? current;
  const name = firstName(p.name);
  switch (action.type) {
    case 'stock':
      return [
        option('ordered', 'Order placed', `Verify delivery of ${strength} mg before calling ${name} with a pickup time.`),
        option('unconfirmed', 'Availability unconfirmed', `Check the supplier and nearby pharmacies for ${strength} mg. Call ${name} when a source confirms availability.`, false),
      ];
    case 'cost':
      return [
        option('renewal', 'Check card renewal', `Verify whether the card renews and call ${name} with the confirmed cost.`),
        option('alternative', 'Ask the prescriber about cost', `Contact ${p.prescriber.name} about an option the plan covers at a lower cost.`),
        option('unreached', 'Patient not reached', `Call ${name} again before the savings card expires.`, false),
      ];
    case 'bridge':
      return [
        option('eligibility', 'Eligibility check requested', `Verify eligibility with the plan before quoting ${name} a copay.`),
        option('unreached', 'Patient not reached', `Call ${name} again to discuss the coverage check before the next fill.`, false),
      ];
    case 'pa':
      return [
        option('faxed', 'Nothing yet, request delivered', `The plan response for ${strength} mg is checked automatically before the next fill. A technician steps in only if the plan denies it.`),
        option('unconfirmed', 'Fax did not go through', `Verify fax delivery with ${p.prescriber.name} before checking the plan response.`, false),
      ];
    default:
      return [];
  }
}

export function advanceOutreach(p, previous, selection, enteredAt) {
  if (!p || p.id === DANA_ID || p.analysis.action.kind === 'none' || previous?.resolved) return previous;
  if (previous && (previous.caseId !== p.id || enteredAt < previous.enteredAt)) return previous;
  const options = outreachOptions(p, previous);
  const action = p.analysis.action;
  const id = typeof selection === 'string' ? selection : selection?.id;
  const choice = options.length ? options.find(item => item.id === id) :
    !previous && id === 'contact' ? { id, label: action.kind === 'fax' ? 'Fax sent' : 'Contact logged', complete: true } : null;
  if (!choice || typeof enteredAt !== 'string') return previous;
  const time = new Date(enteredAt);
  if (!Number.isFinite(time.getTime()) || time.toISOString() !== enteredAt) return previous;
  if (previous?.id === id && previous.enteredAt === enteredAt) return previous;
  const source = choice.source;
  const supplied = selection?.source;
  if (source && (!supplied || Object.keys(source).some(k => supplied[k] !== source[k]))) return previous;
  if (!source && supplied) return previous;
  const staff = previous ? SHIFT_STAFF : STAFF;
  const event = { id, label: choice.label, enteredAt, staff, caseDay: previous ? 1 : 0, ...(source && { source }) };
  return {
    ...choice, caseId: p.id, type: action.type ?? action.kind, enteredAt, staff, owner: action.type === 'pa' ? 'System' : 'Next-shift pharmacist',
    complete: Boolean(choice.complete || previous?.complete), resolved: Boolean(source),
    history: [...(previous?.history || []), event],
  };
}

export function makeOutreach(p, id, enteredAt) {
  return advanceOutreach(p, null, id, enteredAt);
}

export function restoreOutreach(stored, data) {
  const valid = {};
  for (const id of data.order) {
    const saved = stored?.[id];
    if (!saved || saved.caseId !== id) continue;
    const p = data.patients[id];
    let receipt = null;
    if (Array.isArray(saved.history)) {
      for (const event of saved.history) {
        if (!event || event.staff !== (receipt ? SHIFT_STAFF : STAFF) || event.caseDay !== (receipt ? 1 : 0)) break;
        const updated = advanceOutreach(p, receipt, event, event.enteredAt);
        if (updated === receipt) break;
        receipt = updated;
      }
    } else if (!saved.staff || saved.staff === STAFF) {
      // Earlier versions saved only the original outreach. It remains pending.
      receipt = makeOutreach(p, saved.id, saved.enteredAt);
    }
    if (receipt && receipt.type === saved.type) valid[id] = receipt;
  }
  return valid;
}

export function outreachKey(day, pathname) {
  return deskStorageKey('glp1:work-list:v1:' + day, pathname);
}

export function readOutreach(key, data) {
  try {
    return restoreOutreach(JSON.parse(window.sessionStorage.getItem(key)), data);
  } catch {
    return {};
  }
}
