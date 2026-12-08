// The opening story: why people stop, when each break hits, and who sees it first.
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { REASONS, REASONS_SOURCE, SEES, SEES_NOTE, WHO } from './content.js';
import { useChartWidth, useNarrow, useFinePointer } from './bits.jsx';
import { dateLabel } from './format.js';
import { breakPoints, BREAK_LANES, DANA_REQUEST, timelineTiming } from './deskState.js';

// Chart 1: why people stop, annotated in place.
const DAY18_CHECKS = ['Next-strength Rx', 'Approval', 'Savings card', 'Stock', 'Side-effect question to the patient'];

function Day18Line() {
  const at = (d) => `${(d / 28) * 100}%`;
  return (
    <figure className="a-fig a-d18">
      <figcaption className="a-figtitle">The first 28 days of a new GLP-1 start</figcaption>
      <div className="a-d18line" role="img" aria-label="Day 0, first dose. Day 18, automatic check. Day 28, step up to the next dose. Day 18 to Day 28 leaves 10 days to fix a gap.">
        <div className="a-d18brace" style={{ left: at(18), right: 0 }}><span>10 days to fix a gap</span></div>
        <div className="a-d18track" />
        {[
          { d: 0, k: 'start', t: 'First dose' },
          { d: 18, k: 'check', t: 'Automatic check' },
          { d: 28, k: 'end', t: 'Step up to the next\u00a0dose' },
        ].map((m) => (
          <div key={m.d} className={`a-d18mark ${m.k}`} style={{ left: at(m.d) }}>
            <span className="a-d18dot" />
            <b>Day {m.d}</b>
            <small>{m.t}</small>
          </div>
        ))}
      </div>
      <p className="a-d18lab">Checked automatically on Day 18</p>
      <ul className="a-d18chips">
        {DAY18_CHECKS.map((c, i) => <li key={c} className={i === DAY18_CHECKS.length - 1 ? 'ask' : ''}>{c}</li>)}
      </ul>
    </figure>
  );
}

function ReasonsChart() {
  const narrow = useNarrow();
  const [box, W] = useChartWidth(narrow ? 358 : 720);
  const L = 0;
  const R = narrow ? 56 : 160;
  const rowH = narrow ? 52 : 64;
  const T = 34;
  const H = T + REASONS.length * rowH + 4;
  const x = (v) => L + (v / 50) * (W - L - R);
  const tone = { money: 'money', supply: 'supply', clinical: 'clinical', quiet: 'quiet' };
  return (
    <figure className="a-fig" ref={box}>
      <figcaption className="a-figtitle">One study of 288 patients who stopped treatment within the first year</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="a-reasons" role="img" aria-label={`Reasons for stopping: ${REASONS.map((r) => `${r.label}: ${r.pct}%`).join(', ')}`}>
        {[0, 10, 20, 30, 40, 50].map((t) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={T - 8} y2={H} className="a-grid" />
            <text x={x(t)} y={T - 16} className="a-tick" textAnchor={t === 0 ? 'start' : 'middle'}>{t}{t === 50 ? '%' : ''}</text>
          </g>
        ))}
        {REASONS.map((r, i) => {
          const y = T + i * rowH;
          return (
            <g key={r.label} className={`a-bar ${tone[r.kind]}`}>
              <text x={L} y={y + 16} className="a-blabel">{r.label}</text>
              <rect x={L} y={y + 24} width={x(r.pct) - L} height={narrow ? 16 : 20} />
              <text x={x(r.pct) + 8} y={y + 24 + (narrow ? 13 : 15)} className="a-bval">{r.pct}%</text>
            </g>
          );
        })}
        {!narrow && (
          <g className="a-brace">
            <path d={`M ${W - 92} ${T + 24} h 10 v ${rowH + 20} h -10 M ${W - 82} ${T + 24 + (rowH + 20) / 2} h 8`} />
            <text x={W - 66} y={T + 24 + (rowH + 20) / 2 - 4}>59.4%</text>
            <text x={W - 66} y={T + 24 + (rowH + 20) / 2 + 14} className="small">together</text>
          </g>
        )}
      </svg>
    </figure>
  );
}

// Same-day dots stack as a small beeswarm: up to three to a column on desktop, three down on a phone,
// so no two dots share a spot. Each dot's click area starts as a 44-unit square inside its lane,
// then any two that overlap are split at their midpoint, so no click area covers another dot's.
function layoutDots(pts, x, yOf, laneH, narrow) {
  const step = narrow ? 13 : 16;
  const rows = narrow ? [0, 1, 2] : [0, -1, 1];
  const half = narrow ? 22 : 28;
  const out = [];
  BREAK_LANES.forEach((ln, i) => {
    const seen = {};
    const top = narrow ? yOf(i) - 12 : yOf(i) - laneH / 2;
    const bottom = narrow ? yOf(i) + 38 : yOf(i) + laneH / 2;
    const here = pts.filter((q) => q.b.key === ln.key).sort((m, n) => m.b.day - n.b.day);
    const dots = here.map((q) => {
      const d = q.b.day;
      const k = (seen[d] = (seen[d] || 0) + 1) - 1;
      const cx = x(d) + Math.floor(k / rows.length) * step;
      const cy = yOf(i) + rows[k % rows.length] * step;
      return { q, ln, cx, cy, hit: { x0: cx - half, x1: cx + half, y0: Math.max(top, cy - half), y1: Math.min(bottom, cy + half) } };
    });
    for (let a = 0; a < dots.length; a += 1) {
      for (let b = a + 1; b < dots.length; b += 1) {
        const A = dots[a].hit;
        const B = dots[b].hit;
        if (A.x0 >= B.x1 || B.x0 >= A.x1 || A.y0 >= B.y1 || B.y0 >= A.y1) continue;
        const dx = dots[b].cx - dots[a].cx;
        const dy = dots[b].cy - dots[a].cy;
        if (Math.abs(dx) >= Math.abs(dy)) {
          const m = (dots[a].cx + dots[b].cx) / 2;
          if (dx >= 0) { A.x1 = Math.min(A.x1, m); B.x0 = Math.max(B.x0, m); } else { A.x0 = Math.max(A.x0, m); B.x1 = Math.min(B.x1, m); }
        } else {
          const m = (dots[a].cy + dots[b].cy) / 2;
          if (dy >= 0) { A.y1 = Math.min(A.y1, m); B.y0 = Math.max(B.y0, m); } else { A.y0 = Math.max(A.y0, m); B.y1 = Math.min(B.y1, m); }
        }
      }
    }
    out.push(...dots);
  });
  return out;
}

function TimelineTip({ id, mark }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const tip = ref.current;
    const plot = tip.parentElement;
    const circle = mark.link.querySelector('circle');
    const mast = document.querySelector('.a-mast');
    const position = () => {
      const dot = circle.getBoundingClientRect();
      const bounds = plot.getBoundingClientRect();
      const box = tip.getBoundingClientRect();
      const ceiling = Math.max(0, mast.getBoundingClientRect().bottom);
      const bottom = document.documentElement.clientHeight;
      const above = dot.top - box.height - 8;
      const top = above >= ceiling ? above : dot.bottom + 8;
      const left = Math.max(bounds.left, Math.min(dot.left + dot.width / 2 - box.width / 2, bounds.right - box.width));
      tip.style.left = `${left - bounds.left}px`;
      tip.style.top = `${top - bounds.top}px`;
      tip.style.visibility = dot.bottom <= ceiling || dot.top >= bottom || top + box.height > bottom ? 'hidden' : 'visible';
    };
    position();
    const sizes = new ResizeObserver(position);
    for (const element of [plot, tip, mast]) sizes.observe(element);
    window.addEventListener('scroll', position, { passive: true });
    return () => {
      sizes.disconnect();
      window.removeEventListener('scroll', position);
    };
  }, [mark]);
  return (
    <div id={id} className="a-tip" ref={ref} role="tooltip">
      <strong>{mark.q.p.name}</strong>
      <span>{timelineTiming(mark.q)}</span> {mark.q.p.analysis.action.title}
    </div>
  );
}

// Chart 2: each patient's next break by the day it hits.
function BreakStrip({ data, go }) {
  const narrow = useNarrow();
  // In a dense touch layout, use full-size dated links beside the static plot.
  const fine = useFinePointer() && !narrow;
  const [hover, setHover] = useState(null);
  const [focus, setFocus] = useState(null);
  const active = fine && (hover || focus);
  const tipId = useId();
  useEffect(() => {
    if (!fine) { setHover(null); setFocus(null); }
  }, [fine]);
  useEffect(() => {
    if (!active) return;
    const dismiss = event => {
      if (event.key === 'Escape') { setHover(null); setFocus(null); }
    };
    document.addEventListener('keydown', dismiss);
    return () => document.removeEventListener('keydown', dismiss);
  }, [active]);
  const pts = breakPoints(data);
  const total = data.order.length;
  const unplotted = total - pts.length;
  const horizon = Math.max(14, ...pts.map(({ b }) => Math.ceil(b.day / 7) * 7));
  const weekTicks = Array.from({ length: horizon / 7 + 1 }, (_, week) => week * 7);
  const [box, W] = useChartWidth(narrow ? 358 : 1256);
  const laneH = narrow ? 66 : 52;
  const L = narrow ? 0 : 384;
  const R = narrow ? 24 : 48;
  const T = 30;
  const H = T + BREAK_LANES.length * laneH + 8;
  const x = (d) => L + 12 + (d / horizon) * (W - L - R - 24);
  const yOf = (i) => T + i * laneH + laneH / 2 + (narrow ? 10 : 0);
  const placed = layoutDots(pts, x, yOf, laneH, narrow);
  return (
    <figure className="a-fig wide">
      <figcaption className="a-figtitle">{pts.length} of {total} synthetic patients have a follow-up on this timeline</figcaption>
      <div className="a-plot" ref={box} onMouseLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} className="a-strip" role={fine ? 'group' : 'img'} aria-label={`Next fill at risk or urgent follow-up over the next ${horizon} days`}>
          {weekTicks.map((d) => (
            <g key={d}>
              <line x1={x(d)} x2={x(d)} y1={T - 6} y2={H} className="a-grid" />
              <text x={x(d)} y={T - 14} className="a-tick" textAnchor={d === horizon ? 'end' : d === 0 ? 'start' : 'middle'}>{d === 0 ? (narrow ? 'Today' : `Today, ${dateLabel(0)}`) : dateLabel(d)}</text>
            </g>
          ))}
          {BREAK_LANES.map((ln, i) => {
            const n = pts.filter((q) => q.b.key === ln.key).length;
            return (
              <g key={ln.key}>
                <line x1={narrow ? 0 : L} x2={W - R + 12} y1={yOf(i)} y2={yOf(i)} className="a-lane" />
                {narrow ? <text x={0} y={yOf(i) - 16} className="a-lanel">{ln.label}</text> : <text x={L - 24} y={yOf(i) + 5} className="a-lanel" textAnchor="end">{ln.label}</text>}
                <text x={W} y={yOf(i) + 5} className="a-count" textAnchor="end">{n}</text>
              </g>
            );
          })}
          {placed.map(({ q, ln, cx, cy, hit }) => (fine ? (
            <a key={q.p.id} className={`a-dot ${ln.kind}`} href={`#/desk?p=${q.p.id}`}
              aria-label={`Open ${q.p.name}’s work item`}
              aria-describedby={active && active.q.p.id === q.p.id ? tipId : `${tipId}-${q.p.id}`}
              onMouseEnter={event => setHover({ q, link: event.currentTarget })}
              onFocus={event => { setHover(null); setFocus({ q, link: event.currentTarget }); }}
              onBlur={() => setFocus(null)}>
              <desc id={`${tipId}-${q.p.id}`}>{timelineTiming(q)} {q.p.analysis.action.title}</desc>
              <rect x={hit.x0} y={hit.y0} width={hit.x1 - hit.x0} height={hit.y1 - hit.y0} className="hit" />
              <circle cx={cx} cy={cy} r={narrow ? 6 : 7} />
            </a>
          ) : (
            <circle key={q.p.id} className={`a-dot still ${ln.kind}`} cx={cx} cy={cy} r={narrow ? 6 : 7} />
          )))}
        </svg>
        {active && <TimelineTip id={tipId} mark={active} />}
      </div>
      <div className="a-timeline-notes">
        <dl className="a-chart-notes">
          <div><dt>Today <span>({dateLabel(0)})</span></dt><dd>Urgent calls and existing gaps.</dd></div>
          <div><dt>Next fill</dt><dd>Later dates show the fill at risk. A call or fax may be due earlier.</dd></div>
        </dl>
        <div className="a-chart-access">
          {fine ? <p>Select a dot to open its work item.</p> : <details className="a-followups">
            <summary>View {pts.length} dated follow-ups</summary>
            <ul>{pts.map(q => (
              <li key={q.p.id}><a href={`#/desk?p=${q.p.id}`}>
                <strong>{q.p.name}</strong>{timelineTiming(q)} {q.p.analysis.action.title}
              </a></li>
            ))}</ul>
          </details>}
          <p>{unplotted} {unplotted === 1 ? 'patient has' : 'patients have'} no follow-up plotted. The work list includes routine check-ins and procedure reminders.</p>
          <button className="a-link a-open" onClick={() => go('desk')}>Open the work list →</button>
        </div>
      </div>
    </figure>
  );
}

function Harvey({ s, decorative = false }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" className={`a-hv ${s}`} aria-hidden={decorative || undefined} aria-label={decorative ? undefined : s === 'yes' ? 'Sees it' : s === 'maybe' ? 'Sometimes' : 'Does not see it'}>
      <circle cx="8" cy="8" r="6.5" />
      {s === 'maybe' && <path d="M8 1.5 A6.5 6.5 0 0 1 8 14.5 Z" />}
    </svg>
  );
}

function WhoSees() {
  return (
    <figure className="a-visibility">
      <div className="a-table" role="table" aria-label="Who sees each break before the patient stops">
        <div className="a-tr a-th" role="row">
          <span role="columnheader">Break</span>
          {WHO.map((w) => <span key={w} role="columnheader" className={w === 'Pharmacy' ? 'hot' : ''}>{w}</span>)}
        </div>
        {BREAK_LANES.filter((b) => SEES[b.key]).map((b) => (
          <div className="a-tr" role="row" key={b.key}>
            <span role="rowheader" className="a-rh">{b.label}</span>
            {SEES[b.key].map((s, i) => (
              <span role="cell" key={i} className={i === 2 ? 'hot' : ''}>
                <Harvey s={s} />
                {SEES_NOTE[b.key][i] && <small>{SEES_NOTE[b.key][i]}</small>}
              </span>
            ))}
          </div>
        ))}
      </div>
      <figcaption>
        <ul className="a-key" aria-label="Visibility key">
          <li><Harvey s="yes" decorative />Sees it in routine work</li>
          <li><Harvey s="maybe" decorative />Sometimes sees it</li>
          <li><Harvey s="no" decorative />Does not see it</li>
        </ul>
        <p>Kevin Madden’s assessment, based on more than 15 years in pharmacy. Visibility was not measured.</p>
      </figcaption>
    </figure>
  );
}

export default function Insight({ data, go }) {
  return (
    <div className="a-insight">
      <section className="a-lead">
        <header className="a-leadhead">
          <p className="a-kicker">The Day 18 check</p>
          <h1>Check every new GLP-1 start at <em>Day 18</em>, ten days before the dose steps up.</h1>
        </header>
        <div className="a-leadtext">
          <p className="a-stand a-keep">The system checks each start automatically. A technician clears the routine gaps it flags, a pharmacist takes the clinical calls, and the prescriber still makes every dose call.</p>
          <p className="a-stand">Dose step-ups are where starts slip. In one obesity clinic where the drug was free, only 23% of semaglutide patients reached 2.4 mg and 28% of tirzepatide patients reached 15 mg (<a href="https://pubmed.ncbi.nlm.nih.gov/40762026/" target="_blank" rel="noreferrer">Samuels 2025</a>).</p>
          <p className="a-stand">In Dana’s fictional case, the system flags a missing prescription for her next strength. The request goes to her prescriber on its own.</p>
          <a className="a-btn" href={DANA_REQUEST}>Open Dana’s refill request</a>
        </div>
        <Day18Line />
        <div className="a-study-source a-leadsource">
          <p>Doses step up every 4 weeks on the label. Wegovy injection restarts at a lower dose after 2 missed doses in a row. The prescriber decides every step.</p>
          <a href="https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=ee06186f-2aa3-4990-a760-757579d8f77b" target="_blank" rel="noreferrer">DailyMed, Wegovy label</a>
        </div>
      </section>
      <section className="a-chapter">
        <p className="a-num">2</p>
        <h2>When could a flagged issue interrupt the next fill?</h2>
        <p className="a-stand narrow">A dose increase can require a new prescription or another approval. The days supplied on the last fill give the pharmacist a date to work back from.</p>
        <BreakStrip data={data} go={go} />
      </section>
      <section className="a-chapter a-chapter-split">
        <div className="a-chapter-text">
          <p className="a-num">3</p>
          <h2>Which barriers can the pharmacy <em>spot early?</em></h2>
          <p className="a-stand narrow">The pharmacy can check its prescription file, rejected claims and shelf stock. Understanding side effects or an unaffordable copay takes a conversation with the patient.</p>
          <div className="a-study-source">
            <p>{REASONS_SOURCE.text} The study cannot estimate how often starters quit, and it does not list a missing prescription as a reason. The pilot’s claims replay would count those first.</p>
            <a href={REASONS_SOURCE.url} target="_blank" rel="noreferrer">{REASONS_SOURCE.title}</a>
          </div>
        </div>
        <ReasonsChart />
        <WhoSees />
      </section>
      <section className="a-chapter a-close">
        <h2>Would earlier follow-up help patients stay on treatment?</h2>
        <p className="a-stand narrow">The <a href="#/pilot">proposed pilot</a> starts with records the pharmacy already keeps: on-time step-up fills, gap days, and whether each stall had a cause the Day 18 check could catch. A short store test comes only if it does.</p>
        <div className="a-ctas">
          <button className="a-btn" onClick={() => go('desk')}>Open today's work list</button>
          <button className="a-link" onClick={() => go('pilot')}>Who would pay, and how to prove it →</button>
        </div>
      </section>
    </div>
  );
}
