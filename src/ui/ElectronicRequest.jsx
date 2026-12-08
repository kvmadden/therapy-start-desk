import React, { useRef, useState } from 'react';
import { electronicEvidence, electronicMessages, electronicReply, hasDeniedRequest, historicOrderId, matchElectronic, priorDoseDecision } from './electronicRequest.js';
import { PRODUCTS } from '../engine/labels.js';
import { CLINIC_CALLS } from './danaHandoff.js';

export function ClinicCall({ handoff, options }) {
  const [editing, setEditing] = useState(false);
  const [result, setResult] = useState('');
  const opener = useRef(null);
  if (!editing) return <button ref={opener} className="a-btn" type="button" onClick={() => setEditing(true)}>Record clinic call</button>;
  return (
    <form className="a-shift-form" onSubmit={event => {
      event.preventDefault();
      if (!options.includes(result)) return;
      handoff.check(result, 'phone');
      setResult('');
      setEditing(false);
    }}>
      <label htmlFor="clinic-call">Fictional call outcome</label>
      <select id="clinic-call" autoFocus required value={result} onChange={event => setResult(event.target.value)}>
        <option value="" disabled>Choose what happened on the call</option>
        {options.map(id => <option key={id} value={id}>{CLINIC_CALLS[id].label}</option>)}
      </select>
      <div className="a-shift-controls">
        <button type="submit" className="a-btn" disabled={!result}>Save call outcome</button>
        <button type="button" className="a-text-btn" onClick={() => { setEditing(false); setResult(''); requestAnimationFrame(() => opener.current?.focus()); }}>Cancel</button>
      </div>
    </form>
  );
}

function MessageFields({ message, p }) {
  return (
    <dl className="a-chart-notes">
      <div><dt>Message</dt><dd>{message.messageType} · {message.messageId}</dd></div>
      <div><dt>Request reference</dt><dd>{message.requestId || 'No electronic request reference supplied'}</dd></div>
      {message.caseId && <div><dt>Case and prescriber</dt><dd>{message.caseId} · {p.prescriber.name} ({message.prescriberId})</dd></div>}
      {message.medication && <div><dt>Medication</dt><dd>{PRODUCTS[message.medication].brand}</dd></div>}
      {message.signed && <>
        <div><dt>Signed order</dt><dd>{message.strength} {message.unit} in {message.volumeMl} mL · {message.dosageForm}</dd></div>
        <div><dt>Directions</dt><dd>{message.directions}</dd></div>
        <div><dt>Quantity and refills</dt><dd>{message.quantity} {message.quantityUnit} · {message.refills} refills</dd></div>
      </>}
    </dl>
  );
}

export default function ElectronicRequest({ p, handoff, inboundOnly = false, onFinishReview, secondary = false }) {
  const [selected, setSelected] = useState('');
  const [editing, setEditing] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const opener = useRef(null);
  const repeatOpener = useRef(null);
  const entry = handoff.entry;
  if (!entry && inboundOnly) return null;
  if (!entry) return (
    <div className="a-electronic-start">
      <p>Where the practice accepts NewRxRequest, the system sends the request through the e-prescribing inbox instead of a fax. This demo simulates that practice.</p>
      <button className="a-btn" type="button" onClick={() => handoff.recordElectronic()}>Record the prescriber’s reply</button>
    </div>
  );
  if (entry.channel !== 'Electronic' && !inboundOnly) return null;
  const messages = electronicMessages(p, entry);
  const checks = entry.checks || [];
  const received = checks.filter(c => c.source === 'electronic');
  const prior = priorDoseDecision(p, entry);
  const held = received.find(c => c.result === 'dose-conflict');
  if (held) {
    const record = messages.find(m => m.message.messageId === held.message.messageId);
    return record && <details className="a-method"><summary>View held electronic order</summary><MessageFields message={record.message} p={p} /></details>;
  }
  const signed = received.find(c => ['next', 'current'].includes(c.result) && c.message.messageId !== historicOrderId(p, c.result));
  const seenIds = received.map(c => c.message.messageId);
  const denied = hasDeniedRequest(entry);
  const separate = Boolean((prior || denied) && !signed);
  const repeat = editing === 'repeat';
  const available = repeat ? checks.flatMap((check, index) => {
    if (check.source !== 'electronic') return [];
    const atReview = electronicMessages(p, { ...entry, checks: checks.slice(0, index) });
    return atReview.filter(item => item.message.messageId === check.message.messageId);
  }) : messages.filter(m => !separate || ['current', 'next'].includes(m.id));
  const chosen = available.find(m => m.id === selected);
  const needsConfirmation = chosen && matchElectronic(p, entry, chosen.message, seenIds).needsConfirmation;
  const review = chosen && matchElectronic(p, entry, chosen.message, seenIds, confirmed);
  const verified = review?.result && electronicReply(p, entry, review.result);

  function finish(event) {
    event.preventDefault();
    if (!review || (!review.result && !review.duplicate)) return;
    if (!review.duplicate && !repeat && !signed) handoff.check(review.result, 'electronic', electronicEvidence(p, entry, review.result));
    setEditing(false);
    setConfirmed(false);
    setSelected('');
    if (review.duplicate) onFinishReview?.();
  }
  return (
    <section aria-label="Electronic reply check">
      {separate && prior?.source === 'electronic' && <p className="a-note">The earlier review recorded the signed dose and weekly schedule only.</p>}
      {editing ? <form className="a-shift-form" onSubmit={finish}>
        <label htmlFor="electronic-inbox">Fictional inbound message</label>
        <select id="electronic-inbox" autoFocus required value={selected} onChange={event => { setSelected(event.target.value); setConfirmed(false); }}>
          <option value="" disabled>Choose a supplied message</option>
          {available.map(m => <option key={m.id} value={m.id}>{m.label}{seenIds.includes(m.message.messageId) ? ' (repeat delivery)' : ''}</option>)}
        </select>
        {chosen && <>
          <MessageFields message={chosen.message} p={p} />
          {needsConfirmation && <label className="a-match-check">
            <input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
            {separate ? 'I matched this separate order to Dana, her prescriber and medication, and checked the signed strength.' : 'I matched the case, prescriber, medication and signed strength to Dana’s request.'}
          </label>}
          {(review.duplicate || verified) && <p className="a-source-line" role="status">{review.duplicate ? 'Already reviewed. The original entry is on file.' : verified.source}</p>}
        </>}
        <div className="a-shift-controls">
          <button className="a-btn" disabled={!review?.result && !review?.duplicate} type="submit">{review?.duplicate ? 'Finish review' : 'Save message review'}</button>
          <button className="a-text-btn" type="button" onClick={() => { setEditing(false); setSelected(''); setConfirmed(false); requestAnimationFrame(() => (repeat ? repeatOpener : opener).current?.focus()); }}>Cancel</button>
        </div>
        {!repeat && !signed && !separate && !selected && <button className="a-text-btn" type="button" onClick={() => {
          handoff.check('missing', 'inbox-check');
          setEditing(false);
        }}>Record no matching reply</button>}
      </form> : <>
        {!signed && <button ref={opener} type="button" className={secondary ? 'a-text-btn' : 'a-btn'} onClick={() => setEditing('incoming')}>{separate ? 'Review separate prescription' : 'Review incoming message'}</button>}
        {(signed || denied) && <button ref={repeatOpener} type="button" className="a-text-btn" onClick={() => setEditing('repeat')}>Inspect repeat delivery</button>}
      </>}
    </section>
  );
}
