// Today's work list: every patient in their first 12 weeks, and one patient's next action.
import RetailAction from './RetailAction.jsx';
import { outreachOptions } from './outreach.js';
import React, { useEffect, useRef, useState } from 'react';
import ReplyCheck from './ReplyCheck.jsx';
import ElectronicRequest, { ClinicCall } from './ElectronicRequest.jsx';
import FaxSource from './FaxSource.jsx';
import { faxEvidence } from './faxEvidence.js';
import { activeReplyCheck, clinicCallOptions, replyCheckDay, replyOutcome, SHIFT_STAFF } from './danaHandoff.js';
import { Ladder, MiniLadder, Cite, useNarrow } from './bits.jsx';
import { dateLabel, COVERAGE, USE, PRIORITY } from './format.js';
import { BARRIERS, DANA_ID, useDesk, detailOf, headline, isPhone, autoSent, autoTitle } from './deskState.js';

// The line the next shift reads first: the request went out on its own, and when a person steps in.
export function HandoffStatus({ entry }) {
  return <p role="status"><strong>Request sent automatically.</strong> A technician steps in only if no reply arrives by <strong>{dateLabel(entry.checkDay)}</strong>, before the estimated {dateLabel(entry.runoutDay)} runout.</p>;
}

// What the next shift still has to verify after the fax.
export function handoffChecks(p) {
  const fill = p.fills.at(-1);
  const approved = p.pa?.through >= 0 && p.pa.strengths.includes(p.analysis.next);
  return [
    { key: 'reply', label: 'Reply and order', text: 'Awaiting a reply. Document who responded, when and which dose they chose. Check for a signed prescription for the chosen dose.' },
    { key: 'plan', label: 'Plan approval', text: `${approved ? `The example prior authorization includes ${p.analysis.next} mg.` : 'Check the plan’s authorization for the next strength.'} The next-strength prescription is still missing.` },
    { key: 'dispensing', label: 'Dispensing', text: `The last dispensing record shows ${dateLabel(fill.day)}, ${fill.strength} mg for ${fill.ds} days. Check the next dated fill and days supplied.` },
    { key: 'pickup', label: 'Pickup', text: 'Unconfirmed. A paid claim documents billing. Confirm collection from the pharmacy pickup record.' },
  ];
}

// Who logged the fax, when, to whom and what it asked.
function HandoffRecord({ entry, localTime, encounterDate }) {
  return (
    <dl className="a-chart-notes">
      <div><dt>Sent</dt><dd>{encounterDate} · {entry.role}, {entry.staffId} (fictional)</dd></div>
      <div><dt>Demo entry</dt><dd><time dateTime={entry.enteredAt}>{localTime}</time> local time. The reply check was opened on the {entry.channel === 'Fax' ? 'automatic fax' : 'automatic electronic request'}.</dd></div>
      <div><dt>{entry.channel === 'Fax' ? 'Fax to' : 'Request to'}</dt><dd>{entry.recipient}</dd></div>
      <div><dt>Question sent</dt><dd>{entry.question}</dd></div>
      <div><dt>Patient contact</dt><dd>No counseling or patient response recorded for this outreach.</dd></div>
    </dl>
  );
}

function ElectronicEvidence({ message }) {
  if (!message) return null;
  return <p className="a-note">Message {message.messageId}. {message.manual ? 'The pharmacist matched the case, prescriber and medication.' : message.requestId ? 'Request reference: ' + message.requestId : 'No matching request reference.'}</p>;
}

function RequestHandoff({ p, handoff, heading }) {
  const [alternateInbox, setAlternateInbox] = useState(false);
  const decision = useRef(null);
  const entry = handoff.entry;
  const outcome = replyOutcome(p, entry);
  const localTime = new Date(entry.enteredAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  const encounterDate = new Date(entry.encounterDate + 'T00:00:00Z').toLocaleDateString('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
  const checks = handoffChecks(p).filter(c => !outcome || !['reply', 'plan'].includes(c.key));
  const sourceLabels = { electronic: 'Electronic inbox', fax: 'Reply file check', 'inbox-check': 'Electronic inbox check', phone: 'Clinic call' };
  const outgoingFax = entry.channel === 'Fax';
  const active = activeReplyCheck(entry);
  const page = active?.pageSha && faxEvidence(active.result);
  const reviewedPage = page && page.caseId === p.id && page.sha256 === active.pageSha ? page : null;
  const newest = entry.checks?.at(-1);
  const held = outcome?.id === 'dose-conflict';
  const callOptions = clinicCallOptions(active?.result);
  const showCall = callOptions.length > 0 && !alternateInbox;
  const doseOnly = outcome?.complete && !outcome.fullOrderReviewed;
  const primaryElectronic = active ? doseOnly || ['electronic', 'inbox-check'].includes(active.source) || (active.result === 'unreached' && !outgoingFax) : !outgoingFax;
  const showElectronic = alternateInbox ? !primaryElectronic : primaryElectronic;
  function focusDecision() {
    requestAnimationFrame(() => decision.current?.focus({ preventScroll: true }));
  }
  const controls = { ...handoff, check(result, source, evidence) {
    handoff.check(result, source, evidence);
    setAlternateInbox(false);
    focusDecision();
  } };
  return (
    <section className="a-block a-handoff" aria-labelledby="fax-handoff">
      <header><h3 ref={heading} tabIndex={-1} id="fax-handoff">{outgoingFax ? 'Fax handoff' : 'Electronic handoff'}</h3><span>{entry.caseId} · {dateLabel(entry.checkDay)}</span></header>
      {outcome
        ? <p role="status" className="a-shift-state">{outcome.complete ? 'Reply check complete' : 'Open follow-up'} · {outcome.label}</p>
        : <p role="status" className="a-shift-state">{outgoingFax ? 'Fax sent automatically.' : 'Electronic request sent automatically.'} Estimated runout {dateLabel(entry.runoutDay)}.</p>}
      <div className="a-shift-action">
        <p className="a-shift-owner">Next-shift pharmacist <span>{SHIFT_STAFF}</span></p>
        <p ref={decision} tabIndex={-1} className="a-shift-lead">{outcome?.next || (showElectronic
          ? `Check the prescription inbox by ${dateLabel(entry.checkDay)}.`
          : `Review the incoming fax file by ${dateLabel(entry.checkDay)}.`)}</p>
        {reviewedPage?.conflict ? (
          <dl className="a-chart-notes a-fax-discrepancy">
            <div><dt>Order line</dt><dd>{reviewedPage.fields.order}</dd></div>
            <div><dt>Prescriber note</dt><dd>{reviewedPage.fields.note}</dd></div>
          </dl>
        ) : outcome && <p className="a-source-line">{outcome.source}</p>}
        {reviewedPage && <details key={reviewedPage.sha256} className="a-method a-reviewed-fax">
          <summary>View returned fax</summary>
          <FaxSource p={p} result={active.result} showFields={!reviewedPage.conflict} />
        </details>}
        {showCall && <ClinicCall handoff={controls} options={callOptions} />}
        {showElectronic ? <ElectronicRequest p={p} handoff={controls} inboundOnly={outgoingFax} secondary={showCall} onFinishReview={focusDecision} /> : <ReplyCheck p={p} handoff={controls} secondary={showCall} />}
        {!handoff.savedInTab && <p className="a-note" role="alert">Storage is unavailable. This handoff lasts until you leave the page.</p>}
      </div>
      {!outcome?.complete && !held && <button className="a-text-btn a-inbox-switch" type="button" onClick={() => setAlternateInbox(!alternateInbox)}>
        {showElectronic ? 'Review fax inbox' : 'Review electronic inbox'}
      </button>}
      {newest && active !== newest && <p className="a-note">Latest check logged: {replyOutcome(p, entry, newest).label}. The follow-up above is still due.</p>}
      <details className="a-method">
        <summary>Staff record and source checks</summary>
        <HandoffRecord entry={entry} localTime={localTime} encounterDate={encounterDate} />
        <dl className="a-chart-notes">
          {entry.checks?.map((check, i) => <div key={i}><dt>{sourceLabels[check.source]}</dt><dd>{dateLabel(entry.checkDay)} · {check.staffId} (fictional). {replyOutcome(p, entry, check).source} Logged <time dateTime={check.checkedAt}>{new Date(check.checkedAt).toLocaleString()}</time>.
            {check.source === 'electronic' && <ElectronicEvidence message={check.message} />}
            {check.pageSha && <details><summary>Reviewed source page</summary><FaxSource p={p} result={check.result} /></details>}
          </dd></div>)}
          {outcome && <div><dt>Plan approval</dt><dd>On the original authorization, {p.pa.strengths.join(', ')} mg are listed through {dateLabel(p.pa.through)}.</dd></div>}
          {checks.map(c => <div key={c.key}><dt>{c.label}</dt><dd>{c.text}</dd></div>)}
        </dl>
        {handoff.savedInTab && <p className="a-note">Reopen Dana in this tab to read the same handoff.</p>}
      </details>
    </section>
  );
}

// The fax page the pharmacy sends the prescriber.
export function FaxSheet({ fax, gone = false, sent = false }) {
  return (
    <div className={gone ? 'a-fax gone' : 'a-fax'}>
      <div className="a-faxtop"><span>{sent === 'auto' ? 'Fax, sent automatically' : sent ? 'Original fax' : 'FAX'}</span><span>Page 1 of 1</span></div>
      <dl>
        <dt>To</dt><dd>{fax.to}</dd>
        <dt>From</dt><dd>{fax.from}</dd>
        <dt>Re</dt><dd>{fax.re}</dd>
      </dl>
      <p className="a-ask">{fax.ask}</p>
      <p className="a-reply">{fax.reply.map((r) => <span key={r}>[ ] {r}</span>)}</p>
      <p className="a-refs">{fax.refs}</p>
    </div>
  );
}

// The dose ladder, dose rules, side effects and what could block the next fill.
function ClinicalDetail({ p, d }) {
  const a = d.a;
  return (
    <>
    <section className="a-block">
      <header><h3>{d.prod.brand}, week {a.week} of 12</h3><span>{a.coverage.covered} of {a.coverage.elapsed} days covered</span></header>
      <Ladder p={p} product={d.prod} a={a} held={d.ladderHeld} />
      <dl className="a-chart-notes a-dose-notes">
        <div><dt>Dose schedule</dt><dd>{d.ladderFoot} <Cite c={d.schedule} /></dd></div>
        <div><dt>Missed dose</dt><dd>{d.missedRule} <Cite c={d.missedCite} /></dd></div>
      </dl>
    </section>
    <div className="a-two">
      <section className="a-block">
        <header><h3>Side effects</h3><span className={`a-tag ${d.effects.tone}`}>{d.effects.label}</span></header>
        {d.effects.flags.length > 0 && <ul className="a-lines">{d.effects.flags.map((f) => <li key={f} className="stop">{f}</li>)}</ul>}
        {d.effects.list.length > 0 && <ul className="a-lines">{d.effects.list.map((e) => <li key={e.key}><span>{e.label}</span><span className="a-lvl">{e.level}</span></li>)}</ul>}
        {d.effects.none && <p>{d.effects.none}</p>}
        <p className="a-note">{d.effects.note}</p>
      </section>
      <section className="a-block">
        <header><h3>{d.fill.title}</h3><span>{d.fill.when}</span></header>
        <ul className="a-lines">{d.fill.lines.map((l) => <li key={l.text} className={l.tone}>{l.text}</li>)}</ul>
      </section>
    </div>
    </>
  );
}

function Detail({ p, data, desk }) {
  const back = useRef(null);
  const receiptHeading = useRef(null);
  const phone = useNarrow();
  const dialog = useRef(null);
  const modal = phone;
  const Frame = modal ? 'dialog' : 'article';
  useEffect(() => {
    const sheet = dialog.current;
    if (!sheet || !desk.sheet) return;
    sheet.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    back.current?.focus({ preventScroll: true });
    return () => {
      sheet.close();
      document.body.style.overflow = previous;
    };
  }, [desk.sheet, modal]);
  const d = detailOf(p, data, desk.done);
  const a = d.a;
  const isDana = p.id === DANA_ID;
  const recorded = isDana && desk.handoff.entry;
  const outcome = recorded && replyOutcome(p, recorded);
  const retailOptions = outreachOptions(p);
  const retail = retailOptions.length > 0;
  const contact = desk.records[p.id];
  const retailReceipt = retail && contact;
  function mark() {
    desk.markDone(p.id);
    if (isDana) requestAnimationFrame(() => receiptHeading.current?.focus());
  }
  return (
    <Frame ref={modal ? dialog : undefined} className="a-detail" aria-labelledby="patient-action" onCancel={modal ? (e) => { e.preventDefault(); desk.close(); } : undefined}>
      <>
        <button ref={back} className="a-back" onClick={desk.close}>← Back to work list</button>
        <p className="a-who"><span className="a-case-label">Synthetic patient</span><strong>{p.name}</strong>, age {p.age}. {p.uses.map((u) => USE[u]).join(', ')}. {COVERAGE[p.coverage]}. {p.prescriber.name}, {p.prescriber.practice}</p>
        <p className={`a-kicker ${d.k.tone}`}>{recorded ? 'Next-shift pharmacist' : retailReceipt ? retailReceipt.owner : d.auto ? `Sent automatically, ${dateLabel(0)}` : d.k.label}{!recorded && !retailReceipt && !d.auto && d.when ? `, ${d.when.toLowerCase()}` : ''}</p>
        <h2 className="a-dtitle" id="patient-action">{outcome?.title || (recorded ? 'Check the prescriber’s reply for Dana' : retailReceipt?.label || d.title)}</h2>
        {!retailReceipt && <p className="a-stand">{recorded ? `Estimated runout ${dateLabel(recorded.runoutDay)} from the last dated fill.` : a.action.why}</p>}
        {d.auto && !recorded && !retailReceipt && <p className="a-stand" role="status"><strong>Sent automatically on {dateLabel(0)}.</strong> {d.autoNote}</p>}
      </>
      {recorded && <RequestHandoff p={p} handoff={desk.handoff} heading={receiptHeading} />}
      {retail && <RetailAction key={p.id} p={p} options={retailOptions} receipt={contact} saved={desk.saved} record={desk.recordOutreach} />}
      {d.fax && !recorded && !retailReceipt && (
        <div className="a-faxwrap">
          <FaxSheet fax={d.fax} gone={d.isDone && !d.auto} sent={d.auto && 'auto'} />
          {d.isDone && !d.auto && <span className="a-stamp">MARKED SENT</span>}
        </div>
      )}
      {!recorded && !retailReceipt && d.lines.length > 0 && (
        <div className="a-say">
          <p className="a-label">{d.sayLabel}</p>
          <ol>{d.lines.map((l) => <li key={l}>{l}</li>)}</ol>
        </div>
      )}
      {d.quiet && <p className="a-note">{d.quiet}</p>}
      {!retailReceipt && <div className="a-act">
        {!recorded && !retail && a.action.kind !== 'none' && (d.isDone ? <div role="status">
          <span className="a-done">✓ {d.auto ? 'Reply recorded' : d.fax ? 'Fax sent' : 'Done'} at {d.doneAt}</span>
          {contact && <p className="a-note">Fictional pharmacist {contact.staff} · {desk.saved ? 'Saved in this tab' : 'Storage unavailable. This entry lasts until you leave the work list.'}</p>}
          {d.fax && <p className="a-note">{['step', 'renew'].includes(a.action.type)
            ? 'Check the dispensing record to see whether the next prescription was filled.'
            : 'Check for the prescriber’s reply.'}</p>}
        </div> : <button className="a-btn" onClick={mark}>{d.verb}</button>)}
        <span className="a-note"><Cite c={d.cite} /></span>
      </div>}
      {isDana && !recorded && <div><a className="statement-link" href={'#/desk?p=' + p.id + '&via=electronic'}>Show the electronic request</a></div>}
      {retailReceipt ? <details className="a-method">
        <summary>Chart at the time of outreach</summary>
        {d.fax && <FaxSheet fax={d.fax} sent={d.auto && 'auto'} />}
        <ClinicalDetail p={p} d={d} />
      </details> : recorded ? <details className="a-method"><summary>Chart at the time of the {recorded.channel === 'Fax' ? 'fax' : 'request'}</summary><ClinicalDetail p={p} d={d} /></details> : <ClinicalDetail p={p} d={d} />}
    </Frame>
  );
}

function RetailChart({ desk, narrow }) {
  const { view, barrier, setBarrier } = desk;
  const selected = BARRIERS.find((issue) => issue.key === barrier);
  const common = BARRIERS.reduce((best, issue) => view.barriers[issue.key] > view.barriers[best.key] ? issue : best);
  const count = view.barriers[common.key];
  const leader = count > 0 && BARRIERS.filter((issue) => view.barriers[issue.key] === count).length === 1 ? common : null;
  const timing = PRIORITY.find((g) => g.key === desk.filter)?.label;
  return (
    <section className="a-retail" aria-labelledby="retail-title">
      <div className="a-retailintro">
        <h2 id="retail-title">What could block the next fill?</h2>
        <p>{!narrow && <>Patients with each barrier in the synthetic work list{timing && <> under <strong>{timing}</strong></>}. A patient can have several barriers. </>}Select a bar to see the matching patients.</p>
      </div>
      <div>
        <div className="a-retailbars" role="group" aria-label="Filter patients by retail barrier">
          {BARRIERS.map((issue) => {
            const n = view.barriers[issue.key];
            const active = barrier === issue.key;
            const leading = !selected && leader?.key === issue.key;
            return (
              <button key={issue.key} type="button" className={`a-retailbar${active ? ' selected' : ''}${leading ? ' leading' : ''}`} aria-pressed={active}
                aria-label={`${issue.label}, ${n} ${n === 1 ? 'patient' : 'patients'}`} onClick={() => setBarrier(active ? 'all' : issue.key)}>
                <span className="a-retailname">{issue.label}</span>
                <span className="a-retailtrack" aria-hidden="true"><i style={{ transform: `scaleX(${n / view.scale})` }} /></span>
                <strong>{n}</strong>
              </button>
            );
          })}
        </div>
        <p className="a-retailcaption" role="status">
          {selected ? <><strong>{selected.label} selected.</strong> {selected.detail} </> : leader ? <><strong>{leader.label}</strong> is the most common barrier. </> : null}
          {desk.view.visible.length} of {desk.all.length} patients shown.
        </p>
      </div>
    </section>
  );
}

// Dana's refill request as one screen: the fax on the left, its next step on the right.
// The dose ladder, side effects and supply open on demand.
function DanaEncounter({ p, data, desk }) {
  const [electronicDraft, setElectronicDraft] = useState(() => new URLSearchParams(window.location.hash.split('?')[1]).get('via') === 'electronic');
  const heading = useRef(null);
  const phone = useNarrow();
  const d = detailOf(p, data, desk.done);
  const a = d.a;
  const recorded = desk.handoff.entry;
  const outcome = replyOutcome(p, recorded);
  const electronic = recorded ? recorded.channel === 'Electronic' : electronicDraft;
  const originalFax = recorded ? { ...d.fax, ask: recorded.question } : d.fax;
  function mark() {
    desk.markDone(p.id);
    requestAnimationFrame(() => heading.current?.focus());
  }
  const fax = <div className="a-faxwrap">
    <FaxSheet fax={originalFax} sent="auto" />
    <span className="a-stamp a-stamp-under">SENT AUTOMATICALLY</span>
  </div>;
  const original = electronic ? <section className="a-fax a-electronic-order">
    <div className="a-faxtop"><span>Electronic request, sent automatically</span><span>NewRxRequest</span></div>
    <dl><dt>To</dt><dd>{d.fax.to}</dd><dt>For</dt><dd>{p.name} · {p.id}</dd><dt>Drug</dt><dd>{d.prod.brand} · {a.current} mg on last fill</dd></dl>
    <p className="a-ask">{originalFax.ask}</p>
    <p className="a-refs">Fictional request for the prescriber’s decision.</p>
  </section> : fax;
  return (
    <article className="a-stage a-dana" aria-labelledby="patient-action">
      <section className="a-stage-col">
        <p className="a-case-label a-dose-id"><MiniLadder steps={d.prod.steps} current={a.current} next={a.next} target={p.target} /> Fictional patient · {p.id} · Week {a.week}</p>
        <h1 className="a-dtitle" id="patient-action">{outcome?.title || (recorded ? 'Check the prescriber’s reply for Dana' : 'Dana’s dose request went out on its own')}</h1>
        <p className="a-stand">{recorded ? <>At the {dateLabel(0)} {electronic ? 'request' : 'fax'}, the desk estimated runout on <strong>{dateLabel(a.nextFillDay)}</strong> from the last dated fill.</> : <>Dana’s last fill suggests <strong>{a.nextFillDay} days of {d.prod.brand} left.</strong> The next strength needs a prescription.</>}</p>
        {recorded && phone ? <details className="a-method a-original-fax"><summary>Original {electronic ? 'request' : 'fax'} · {dateLabel(0)}</summary>{original}</details> : original}
      </section>
      <section className="a-stage-col a-stage-next" aria-label="Next step">
        {recorded ? <RequestHandoff p={p} handoff={desk.handoff} heading={heading} /> : (
          <div className="a-block a-next">
            <header><h3>Request sent automatically</h3><span>{dateLabel(0)}</span></header>
            <p className="a-shift-owner">Sent automatically <span>{dateLabel(0)}, no staff step</span></p>
            <p className="a-next-lead"><span className="a-wide-only">The system asked {p.prescriber.name} for a signed order on {dateLabel(0)}. </span>A technician steps in only if no reply arrives by <strong>{dateLabel(replyCheckDay(p))}</strong><span className="a-wide-only">, or if the reply needs a choice</span>.</p>
            <div className="a-next-act">
              {electronic ? <ElectronicRequest p={p} handoff={desk.handoff} /> : <button className="a-btn" onClick={mark}>{d.verb}</button>}
            </div>
            <p className="a-case-label a-next-then">When a reply arrives, staff check</p>
            <dl className="a-chart-notes a-next-checks">
              {handoffChecks(p).filter((c) => c.key !== 'plan').map((c) => <div key={c.key}><dt>{c.label}</dt><dd>{c.text}</dd></div>)}
            </dl>
          </div>
        )}
        <details className="a-method a-more">
          <summary>{recorded ? (electronic ? 'Chart at the time of the request' : 'Chart at the time of the fax') : 'Dose, side effects and supply'}</summary>
          {d.lines.length > 0 && <div className="a-say"><p className="a-label">{d.sayLabel}</p><ol>{d.lines.map((l) => <li key={l}>{l}</li>)}</ol></div>}
          <ClinicalDetail p={p} d={d} />
        </details>
        <nav className="a-next-links" aria-label="More about this case">
          <a href="#/desk">Open the full work list</a>
          {!recorded && <button className="a-text-btn" type="button" onClick={() => setElectronicDraft(!electronic)}>
            {electronic ? 'See the fax' : 'See the e-request'}
          </button>}
        </nav>
      </section>
    </article>
  );
}

export default function Today({ data, initial, handoff }) {
  const focused = initial === DANA_ID;
  const desk = useDesk(data, focused ? null : initial, handoff);
  const total = desk.all.length;
  const narrow = useNarrow();
  const priorityNote = 'Safety holds come first, then deadlines that could interrupt the next fill.';
  const onTrack = desk.all.filter((x) => x.analysis.action.kind === 'none').length;
  const sentAuto = desk.all.filter((x) => autoSent(x.analysis)).length;
  const lastRow = useRef(null);
  const detailAnchor = useRef(null);
  const openPatient = (button, id) => {
    lastRow.current = button;
    desk.open(id);
    if (isPhone()) return;
    const top = detailAnchor.current?.getBoundingClientRect().top;
    const threshold = document.querySelector('.a-mast')?.getBoundingClientRect().bottom ?? 0;
    if (top < threshold) detailAnchor.current.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  };
  const close = () => {
    desk.close();
    requestAnimationFrame(() => {
      const target = lastRow.current?.isConnected ? lastRow.current : document.querySelector('.a-row.on, .a-retail-empty button');
      target?.focus({ preventScroll: true });
    });
  };
  if (focused) return <DanaEncounter p={data.patients[DANA_ID]} data={data} desk={desk} />;
  return (
    <div className="a-desk">
      <header className="a-deskhead">
        <div>
          <h1>{headline(desk.left)}</h1>
          <p className="a-stand">Only the starts that need a person get a task here: {total - sentAuto - onTrack} of {total} synthetic patients in their first 12 weeks on a GLP-1. The rest ran on their own. {sentAuto} requests went out automatically and {onTrack} starts needed nothing.{!narrow && ' ' + priorityNote}</p>
          <details className="a-method">
            <summary>Where do these numbers come from?</summary>
            {narrow && <p>{priorityNote}</p>}
            <p>Each fictional case illustrates a different decision. Counts reflect the cases shown. A patient can have several barriers, and their frequency here says nothing about how common they are in a pharmacy.</p>
            <p>Fill dates, copays, insurance approvals and stock are invented for the exercise. The desk estimates supply from fills. A patient can confirm doses taken. The three-day fax lead is a proposed buffer for a prescriber reply. Each clinical rule links to its prescribing information in the work item.</p>
            <a href="#/pilot">See how the proposed pilot would compare fills with usual care.</a>
          </details>
        </div>
        <fieldset className="a-choice" role="radiogroup" aria-labelledby="action-timing-label">
          <legend id="action-timing-label">Action timing</legend>
          <div className="a-filter">
            {[{ key: 'all', label: 'All', n: desk.view.cohortTotal }, ...PRIORITY.map((g) => ({ key: g.key, label: g.label, n: desk.view.deadlines[g.key] }))].map((f) => (
              <label key={f.key} className={desk.filter === f.key ? 'on' : ''}>
                <input type="radio" name="timing" checked={desk.filter === f.key} onChange={() => desk.setFilter(f.key)} />
                {f.key !== 'all' && <i aria-hidden="true" className={`a-sq ${f.key}`} />}{f.label} <span>{f.n}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </header>
      <RetailChart desk={desk} narrow={narrow} />
      <div ref={detailAnchor} className="a-split">
        {!desk.view.visible.length && <div className="a-retail-empty"><h3>No patients match both filters</h3><button className="a-btn" onClick={() => desk.filter === 'all' ? desk.setBarrier('all') : desk.setFilter('all')}>{desk.filter === 'all' ? 'Clear barrier filter' : 'Show all action times'}</button></div>}
        <div className="a-list">
          {desk.groups.map((g) => (
            <section key={g.key} aria-label={g.label}>
              <h4 className="a-grouphead"><span>{g.label}</span><span>{g.hint}</span></h4>
              <ol>
                {g.rows.map((x) => {
                  const a = x.analysis;
                  const prod = data.products[x.product];
                  const deadline = a.action.by <= 0 ? 'today' : dateLabel(a.action.by);
                  const contact = desk.records[x.id];
                  const auto = autoSent(a) && !contact && !x.followupStatus;
                  const loggedAction = autoSent(a) ? 'reply recorded' : a.action.kind === 'fax' ? 'fax sent' : 'done';
                  const retailDone = contact?.resolved;
                  const rowDone = x.id !== DANA_ID && (contact?.next ? retailDone : desk.done[x.id]);
                  let rowStatus = x.followupStatus || (desk.done[x.id] ? loggedAction : auto ? 'sent automatically' : deadline);
                  if (contact?.next) rowStatus = retailDone ? 'barrier cleared' : contact.complete ? 'follow-up due' : 'still open';
                  return (
                    <li key={x.id}>
                      <button className={`a-row${desk.sel === x.id ? ' on' : ''}${rowDone ? ' done' : ''}`} onClick={(e) => openPatient(e.currentTarget, x.id)} aria-current={desk.sel === x.id}>
                        <span className="a-rowtop">
                          <strong>{x.name}</strong>
                          {a.action.by != null && <span className={`a-due ${a.priority}`}>{rowStatus}</span>}
                        </span>
                        <span className="a-rowmeta"><MiniLadder steps={prod.steps} current={a.current} next={a.next} target={x.target} />{x.followupStatus && 'Last fill · '}{prod.brand} {a.current}&nbsp;mg, week {a.week}</span>
                        <span className="a-rowact">{x.followupStatus && `${SHIFT_STAFF} · `}{contact?.next || (x.followupStatus ? a.action.title : autoTitle(a))}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
        {desk.p && <Detail key={desk.p.id} p={desk.p} data={data} desk={{ ...desk, close }} />}
      </div>
    </div>
  );
}
