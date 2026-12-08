import React from 'react';

// Who would pay and how to prove it first. Matches the reviewed business case: the chain first,
// Medicare plans for diabetes GLP-1s second, a PBM fee third. No outcome is claimed.
const ext = { target: '_blank', rel: 'noreferrer' };

const BUYERS = [
  {
    title: 'The pharmacy chain',
    why: 'It keeps new starts filling at retail as weight-loss coverage thins and fills move to manufacturer direct and mail. Fills run near break-even under cost-based pay, so rules carry the routine checks and staff work only the flagged gaps.',
    source: 'A large chain’s earnings call, May 2026',
  },
  {
    title: 'Medicare plans, diabetes GLP-1s only',
    why: 'The triple-weighted diabetes adherence Star measure counts Ozempic and Mounjaro. It does not count Wegovy or Zepbound.',
    source: 'PQA diabetes adherence measure',
  },
  {
    title: 'A PBM service fee',
    why: 'Evernorth already pays network pharmacies a fee for GLP-1 support. This path is weaker, since PBMs run their own mail pharmacies and sell on lower GLP-1 spend.',
    source: 'Evernorth EnReachRx, May 2025',
  },
];

const CODES = [
  'On time to the intended next dose',
  'Prescriber hold, which counts as a success',
  'Gap: no next-strength prescription',
  'Gap: approval missing or rejected',
  'Gap: savings card rejected',
  'Gap: out of stock',
  'Gap: side effect reported',
  'No further fill here, destination unknown',
];

const STOPS = [
  'Most gaps trace to coverage or price, which the desk cannot change',
  'Most gaps have no recorded cause, so the problem cannot be sized honestly',
  'Most patients who stop cannot be told apart from moves to mail or manufacturer direct',
];

const OWNER = [
  ['Who works the flags', 'A technician clears missing prescriptions, approvals, card rejects and stock. A pharmacist takes the side-effect replies that need judgment.'],
  ['What it costs', 'Labor is checks due times flag rate times minutes per flag. The flag rate and the minutes are unknown until step 1 and step 2 measure them.'],
  ['What counts as success', 'A planned hold is a success, never a missed step. Every dose decision stays with the prescriber.'],
];

export default function Pilot() {
  return (
    <div className="page pilot">
      <section className="hero small">
        <p className="eyebrow">Proposed test, no outcome evidence yet</p>
        <h1>Who pays, and <span className="hl">how to prove it first.</span></h1>
        <p className="lede">Start with records the pharmacy already keeps. A short store test comes only if the records show gaps the Day 18 check could catch.</p>
      </section>

      <section className="step1" aria-label="Step 1">
        <div className="s1head">
          <p className="a-label">Step 1 · Records pull, no patient contact</p>
          <h2>Count on-time step-up fills, gap days, and whether each stall had a cause the check could catch</h2>
        </div>
        <p className="sub">One drug first, 12 months of new starts, with commercial, Medicare and cash patients kept apart. Each step-up gets one code:</p>
        <ul className="plist s1codes">{CODES.map((l) => <li key={l}>{l}</li>)}</ul>
        <details>
          <summary>When the replay stops</summary>
          <p className="sub">Stop if any of these holds:</p>
          <ul className="plist">{STOPS.map((l) => <li key={l}>{l}</li>)}</ul>
          <p className="sub">The same pull also estimates the flag rate: how often a rule would have flagged a gap.</p>
        </details>
      </section>

      <section className="step1" aria-label="Step 2">
        <div className="s1head">
          <p className="a-label">Step 2 · Short store test, only if step 1 passes</p>
          <h2>Follow new starts from the first fill to the second, against comparison stores</h2>
        </div>
        <p className="sub s1half">Measure the flag rate and minutes per flagged gap, by role.</p>
        <p className="sub s1half">Assign by store or queue, not by patient, so staff habits do not leak across groups. Size the test before launch.</p>
        <p className="sub">Whether to scale after the test, from matched-store lift through payer margin to three-year payback, is worked out in <a href="https://kvmadden.com/scale/" {...ext}>Pilot-to-Scale Desk</a>.</p>
      </section>

      <section aria-labelledby="buyers-title">
        <h2 id="buyers-title">Three possible buyers, strongest first</h2>
        <div className="pcards three">
          {BUYERS.map((b, i) => (
            <article key={b.title} className="mcard">
              <h3>{i + 1}. {b.title}</h3>
              <p className="sub">{b.why}</p>
              <p className="a-note">{b.url ? <a href={b.url} {...ext}>{b.source}</a> : b.source}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="checked" aria-label="Questions an owner will ask">
        <h2>What an owner will ask</h2>
        <dl className="a-chart-notes a-owner">{OWNER.map(([q, a]) => <div key={q}><dt>{q}</dt><dd>{a}</dd></div>)}</dl>
        <p className="a-note"><strong>Not claimed:</strong> medical savings. A 3-year study found no medical offset (Prime Therapeutics, 2026). Nothing here has been tested in a store. The desk runs on fictional patients.</p>
      </section>
    </div>
  );
}
