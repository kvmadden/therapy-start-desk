import React, { useState } from 'react';
import { dateLabel } from './format.js';
import { outreachOptions, sourceDescription } from './outreach.js';

export default function RetailAction({ p, options, receipt, saved, record }) {
  const [choice, setChoice] = useState('');
  const [editing, setEditing] = useState(false);
  const [confirmed, setConfirmed] = useState('');
  const fill = dateLabel(p.analysis.nextFillDay);
  const auto = p.analysis.action.type === 'pa';
  const choices = receipt ? outreachOptions(p, receipt) : options;
  const selected = choices.find(item => item.id === choice);
  const canSave = selected && (!selected.source || selected.source.id === confirmed);
  const form = (
    <form onSubmit={event => {
      event.preventDefault();
      if (!canSave) return;
      record(p.id, selected.source ? { id: choice, source: selected.source } : choice);
      setChoice('');
      setConfirmed('');
      setEditing(false);
    }}>
      <label htmlFor="retail-outcome">{receipt ? 'Next-shift check' : auto ? 'What came back' : 'Outreach outcome'}</label>
      <select id="retail-outcome" required value={choice} onChange={e => { setChoice(e.target.value); setConfirmed(''); }}>
        <option value="">Choose an outcome</option>
        {choices.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select>
      {selected?.source && <section aria-label="Fictional source to verify">
        <p className="a-source-line">{sourceDescription(selected.source)}</p>
        <label className="a-source-confirm"><input type="checkbox" checked={confirmed === selected.source.id}
          onChange={e => setConfirmed(e.target.checked ? selected.source.id : '')} />
          {selected.source.kind === 'receiving' ? 'I matched the product and strength to the receiving log.' : 'I matched the case, drug, strength and fill date to the plan decision.'}
        </label>
      </section>}
      <button type="submit" className="a-btn" disabled={!canSave}>Save handoff</button>
    </form>
  );
  return (
    <section className="a-block a-retail-handoff" aria-label="Outreach and handoff">
      <header><h3>{receipt ? 'Next shift' : auto ? 'Record the plan’s answer' : 'Record the outreach'}</h3><span>Estimated next fill · {fill}</span></header>
      {receipt ? <>
        <p role="status"><strong>{receipt.owner}.</strong> {receipt.next}</p>
        {receipt.source && <p className="a-source-line">{sourceDescription(receipt.source)}</p>}
        <p className="a-note">
          Case date {dateLabel(receipt.history.at(-1).caseDay)} · Recorded by {receipt.staff}
          {saved ? ' · Saved in this tab' : ' · Storage unavailable. This entry lasts until you leave the work list.'}
        </p>
        {!receipt.resolved && <details className="a-method" open={editing} onToggle={event => setEditing(event.currentTarget.open)}>
          <summary>Update handoff</summary>
          {form}
        </details>}
        <details className="a-method">
          <summary>Staff record</summary>
          <dl className="a-chart-notes">{receipt.history.map((event, i) => <div key={i}>
            <dt>{dateLabel(event.caseDay)} · {event.staff}</dt>
            <dd>{event.label}. Demo entry <time dateTime={event.enteredAt}>{new Date(event.enteredAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</time>.
              {event.source && <p>{sourceDescription(event.source)}</p>}</dd>
          </div>)}</dl>
        </details>
      </> : form}
    </section>
  );
}
