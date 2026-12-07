import React, { useEffect, useState } from 'react';
import Today from './ui/Today.jsx';
import Insight from './ui/Insight.jsx';
import Plans from './ui/Plans.jsx';
import EmployerStatement from './ui/EmployerStatement.jsx';
import Pilot from './ui/Pilot.jsx';
import Showcase, { showcaseRequested } from './ui/Showcase.jsx';
import { setToday } from './ui/format.js';
import { DANA_ID, TABS } from './ui/deskState.js';
import { useDanaHandoff } from './ui/danaHandoff.js';
import data from './data/desk.json';

setToday(data.store.today);

// ?showcase=1 holds until the reader follows a link. A hash route can also carry it.
const START_HASH = window.location.hash;

const readRoute = () => {
  const [t, q] = window.location.hash.replace(/^#\/?/, '').split('?');
  const tab = t === 'today' ? 'desk' : TABS.some((x) => x.key === t) ? t : 'why';
  const params = new URLSearchParams(q);
  const showcase = showcaseRequested('', window.location.hash) || (showcaseRequested(window.location.search) && window.location.hash === START_HASH);
  return { tab: showcase ? 'desk' : tab, patient: params.get('p'), report: tab === 'plans' && params.get('section') === 'report', showcase };
};

function Masthead({ tab, note }) {
  return (
    <header className="a-mast">
      <div className="a-mast-in">
        <a className="a-title" href="#/why">Therapy Start Desk</a>
        <nav className="a-nav" aria-label="Sections">
          {TABS.map((t) => <a key={t.key} href={`#/${t.key}`} className={tab === t.key ? 'on' : ''} aria-current={tab === t.key ? 'page' : undefined}>{t.label}</a>)}
        </nav>
        {note && <p className="a-mast-note">{note}</p>}
      </div>
    </header>
  );
}

export default function App() {
  const handoff = useDanaHandoff(data);
  const [{ tab, patient, report, showcase }, setRoute] = useState(readRoute());
  useEffect(() => {
    const on = () => { setRoute(readRoute()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  useEffect(() => {
    const brand = document.querySelector('meta[property="og:title"]').content;
    document.title = `${brand} · ${report ? 'Employer service statement' : TABS.find((section) => section.key === tab).label}`;
  }, [tab, report]);

  const go = (t, p) => { window.location.hash = `/${t}${p ? `?p=${p}` : ''}`; };
  if (showcase) return (
    <div className="app is-stage">
      <Masthead tab={tab} note="Fictional patient. Synthetic data." />
      <main><Showcase data={data} /></main>
    </div>
  );
  // Dana's request is one screen, so the footer gives way to a short note in the masthead.
  const stage = tab === 'desk' && patient === DANA_ID;
  return (
    <div className={stage ? 'app is-stage' : 'app'}>
      <Masthead tab={tab} note={stage ? 'Fictional patient. Synthetic data.' : null} />
      <main key={tab}>
        {tab === 'why' && <Insight data={data} go={go} />}
        {tab === 'desk' && <Today key={patient || 'list'} data={data} initial={patient} handoff={handoff} />}
        {tab === 'plans' && <div className="a-carry">{report ? <EmployerStatement /> : <Plans />}</div>}
        {tab === 'pilot' && <div className="a-carry"><Pilot /></div>}
      </main>
      {!stage && <footer className="a-foot">
        <div className="a-foot-author">
          <div><strong>Kevin Madden</strong><p>Independent portfolio work</p></div>
          <a href="#/pilot">See the pilot design</a>
        </div>
        <dl className="a-foot-notes">
          <div><dt>Data and independence</dt><dd>Built on personal time and equipment, using only public or synthetic data. Not affiliated with or sponsored by any employer.</dd></div>
          <div><dt>Dose rules</dt><dd>From the FDA labels for Wegovy, Ozempic, Zepbound and Mounjaro. Every dose decision goes to the prescriber.</dd></div>
        </dl>
      </footer>}
    </div>
  );
}
