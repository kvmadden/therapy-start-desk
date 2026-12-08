// One screen for sharing: Dana's automatic dose request fax beside the next shift's check on the reply.
// Reached with ?showcase=1. Fictional patient, nothing saved.
import React, { useEffect } from 'react';
import { FaxSheet, HandoffStatus, handoffChecks } from './Today.jsx';
import { DANA_ID, detailOf } from './deskState.js';
import { newEntry } from './danaHandoff.js';

// True when the page address asks for the showcase, in the query or after a hash route.
export function showcaseRequested(search = '', hash = '') {
  const inHash = hash.includes('?') ? hash.slice(hash.indexOf('?') + 1) : '';
  return [search, inHash].some((q) => new URLSearchParams(q).get('showcase') === '1');
}

// A fixed demo time keeps every capture identical.
export const showcaseEntry = (data) => newEntry(data.patients[DANA_ID], data.store.today, `${data.store.today}T18:20:00.000Z`);

// The checks that answer the two questions that matter: did the prescriber reply, and did the next fill happen.
export const SHOWCASE_CHECKS = ['reply', 'dispensing', 'pickup'];

const FONTS = ['500 44px Newsreader', '500 20px Newsreader', '400 16px "Libre Franklin"', '600 16px "Libre Franklin"', '400 15px "IBM Plex Mono"', '500 15px "IBM Plex Mono"'];

export default function Showcase({ data }) {
  const p = data.patients[DANA_ID];
  const entry = showcaseEntry(data);
  const d = detailOf(p, data, {});
  const checks = handoffChecks(p).filter((c) => SHOWCASE_CHECKS.includes(c.key));
  useEffect(() => {
    let live = true;
    const fonts = document.fonts;
    const loaded = fonts ? Promise.all(FONTS.map((f) => fonts.load(f).catch(() => null))).then(() => fonts.ready) : Promise.resolve();
    loaded.then(() => requestAnimationFrame(() => requestAnimationFrame(() => {
      if (live) document.documentElement.dataset.showcaseReady = '1';
    })));
    return () => {
      live = false;
      delete document.documentElement.dataset.showcaseReady;
    };
  }, []);
  return (
    <div className="a-stage a-showcase">
      <section className="a-stage-col" aria-labelledby="showcase-title">
        <p className="a-kicker a-stage-step">Today · Sent automatically</p>
        <h1 className="a-dtitle" id="showcase-title">Dana’s dose request went out on its own</h1>
        <p className="a-stand">Dana’s last fill suggests <strong>{d.a.nextFillDay} days of {d.prod.brand} left.</strong> No prescription is on file for the next strength.</p>
        <FaxSheet fax={d.fax} sent="auto" />
      </section>
      <section className="a-stage-col a-stage-next" aria-labelledby="showcase-next">
        <p className="a-kicker a-stage-step">Next shift · Only if no reply</p>
        <div className="a-block a-handoff">
          <header><h3 id="showcase-next">Next-shift check</h3><span>Staff record · {entry.caseId}</span></header>
          <HandoffStatus entry={entry} />
          <dl className="a-chart-notes a-showcase-checks">
            {checks.map((c) => <div key={c.key}><dt>{c.label}</dt><dd>{c.text}</dd></div>)}
          </dl>
        </div>
      </section>
    </div>
  );
}
