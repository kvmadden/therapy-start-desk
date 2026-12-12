# Therapy Start Desk

A GLP-1 start desk for the first 12 weeks of therapy, built on 32 synthetic patients. The fictional workflow shows routine requests as automated and brings exceptions to the pharmacist.

Case study: [kvmadden.com/glp1](https://kvmadden.com/glp1). Open the [interactive desk](https://kvmadden.com/therapy-start/desk/) directly.

## Explore the fictional demo

Use fictional information only. Do not enter real patient, prescriber or claim details. This is a workflow simulation, not a clinical decision tool.

- [Insight](https://kvmadden.com/therapy-start/desk/#/why) introduces the problem and the desk's approach.
- [Work list](https://kvmadden.com/therapy-start/desk/#/desk) shows the fictional cases. Filter by action timing or retail barrier and select a row to read its next action.
- [Example handoff](https://kvmadden.com/therapy-start/desk/#/desk?p=G-301) illustrates a simulated request and follow-up. Entries are stored in the current browser tab when session storage is available. No real prescription or request is sent.
- [Pilot](https://kvmadden.com/therapy-start/desk/#/pilot) describes the proposed evidence plan, not measured outcomes.

**The insight.** Money and supply were the leading reasons in one review of adults with overweight or obesity who discontinued injectable semaglutide or tirzepatide, without type 2 diabetes. In one health system's chart review of 288 people who stopped, 47.6% stopped for financial reasons (a denial, a coupon that ended, the cost) and 11.8% for shortage, against 14.6% for side effects ([Gasoyan et al., Obesity, December 2025](https://pubmed.ncbi.nlm.nih.gov/41039650/)). Each of those breaks has a date. Every step up is a new strength, so it needs a new prescription, often a new approval, sometimes stock the store does not carry. The prescriber and the plan each see part of that. In my experience the pharmacy often sees these breaks before the next fill. That is a hypothesis about the workflow, not a measured advantage.

**The tool.** A pharmacist's working desk for the first 12 weeks of GLP-1 therapy that turns each break into one action, dated before it hits: which of my new GLP-1 patients needs something today, and what exactly do I do?

The patients are synthetic. No real patient, prescriber or claim is used. Dose rules come from the FDA labels for Wegovy, Ozempic, Zepbound and Mounjaro ([docs/SOURCES.md](docs/SOURCES.md)).

![Next fill at risk or urgent follow-up for 22 of 32 fictional patients through Dec 15](docs/img/breaks.png)

![The work list: one patient's next action, a fax to the prescriber for the next strength](docs/img/today.png)

## What it does

- **Today.** Every patient in weeks 0 to 12, with one next action each: hold, fax the prescriber, call the patient, or nothing today. Holds come first, then each action by the last day it still works.
- **Dose step due.** Reads the label's ladder (Wegovy 0.25, 0.5, 1, 1.7, 2.4 mg, tirzepatide 2.5 mg steps), never steps up before 4 weeks on the current dose, and stops at the prescriber's target.
- **Days covered and refill gap.** Days supplied since the first fill, when the supply runs out, and the label's missed-dose rule (Wegovy: take it if the next dose is more than 2 days away. Ozempic: within 5 days. Tirzepatide: within 4 days). After two or more missed weeks, the Wegovy label says to restart lower, and the other labels leave it to the prescriber, so the desk asks.
- **Side effects and the tolerability decision.** Red flags (possible pancreatitis, gallbladder, fluid loss, thyroid cancer history, pregnancy) mean hold the next dose and call the prescriber today. Low sugars on insulin or a sulfonylurea mean ask about lowering that drug. Moderate stomach effects before a step mean ask to stay on the current dose 4 more weeks. Mild means continue with self-care.
- **Blockers before the next fill.** No prescription for the next strength, a prior authorization that names only the starting strength or ends first, a savings card that runs out, the next strength out of stock, and Medicare with weight as the only use, which Part D excludes and the Medicare GLP-1 Bridge may cover.
- **What to say.** Each call has a script, and each fax is written out. Tirzepatide patients on the pill hear the label's 4-week backup advice at the start and around each step.
- **Priority, not a pile.** Every patient always shows, grouped as cannot wait, this week (through Saturday), later, or on track, with the last day each action still works. On a thin staffing day the pharmacist filters to what cannot wait and knows exactly how long everything else can.
- **Discrete-time competing-risks hazard engine (`src/engine/persistenceHazard.js`).** Models fill-by-fill continuation and Aalen-Johansen cause-specific cumulative incidence across Weeks 0 to 12 (Fills 1 to 3) using multinomial log-odds multipliers for starter-strength prior authorization locks, savings-card exhaustion cliffs, cold-chain stockout lag, unaddressed moderate stomach effects before a dose step, and insulin or sulfonylurea hypoglycemia risk, anchored to published discontinuation shares ([Gasoyan et al., Obesity, December 2025](https://pubmed.ncbi.nlm.nih.gov/41039650/)) and zero-copay clinic reference persistence ([Samuels et al., Diabetes, Obesity and Metabolism, 2025](https://doi.org/10.1111/dom.70004)). Includes `rankByExpectedContinuityLift` to order outreach by modeled reduction in next-fill break risk per pharmacist minute while keeping clinical red-flag holds pinned at rank 1.
- **For employers.** A proposed $30 per paid month, three-month service for commercially insured members of self-insured employers already covering GLP-1s for weight. Start with 120 hours of baseline replay, time study and signed terms, about $11,614 within the existing budget. A separate 92-store test would need $226,574 net after fees, about $325,934 gross before collections. The calculator distinguishes reclassified drug spend from savings and compares dated pharmacy cash flows with the employer's incremental spend.

The pharmacist never changes a dose. Every dose decision is a request to the prescriber, unless a collaborative practice agreement says otherwise.

![Filtered to what cannot wait: a hold for possible pancreatitis](docs/img/today-now.png)

## What's checked

GitHub CI installs locked dependencies, builds the synthetic data and production bundle, and runs the test suite on Node 20 and 22. These checks do not establish clinical validity or verify the hosted demo.

- **Label schedules and missed-dose windows** match each label section (`tests/labels.test.js`).
- **Rules.** Step timing, early refills carried forward, holds ahead of everything, slow-down only on moderate effects, low sugars only with insulin or a sulfonylurea, the Wegovy restart rule and its absence on the other labels, the tirzepatide contraceptive advice, the Part D weight exclusion (`tests/desk.test.js`).
- **Competing-risks persistence hazard and marginal lift ranker** preserve proper multinomial probabilities, Aalen-Johansen cumulative incidence identities, monotonic blocker multipliers, and clinical-hold pinning ahead of any probabilistic score (`tests/persistence-hazard.test.js`).
- **Every action names its rule**, and every clinical rule links to the label or CMS page it came from.
- **Every fax asks.** None changes a dose.
- **No outcome claims.** A guard test fails if the README, docs or app present an outcome number as the desk's result.
- **Plain prose.** A guard test fails on local paths, em dashes, or semicolons in docs and in anything the desk writes.

## Proposed evidence plan

There is no outcome evidence yet. Neither the desk nor the planning arithmetic is clinically validated.

**Step 1, months 1 to 3.** Reserve 120 hours within existing budget, about $11,614 at the loaded pharmacist rate, with Finance checking actual staffing mix. Replay approved employer or PBM claims using the same week-24 maintenance, 30-day gap and missing-outcome rules as the proposed test. Measure baseline, within-store correlation and volume. Time four stores and central delivery, at least 10 observations per task and channel, including retries, missed contacts and intake. Reprice measured labor and secure conditional renewal terms, coverage-program fit, price, term, spend cap and signed eligible volume.

Stop at the hours cap if data or time-study coverage is insufficient. Stop for fewer than 30 eligible starts per store over six months, power below 80% at an eight-point true effect, fewer than six potentially fixable failures per 100 starts, unsigned terms, negative dated pharmacy NPV in base or 10% higher labor, or workload beyond staffed capacity or wait limits.

**Separate test funding if step 1 passes.** Setup $150,000, central delivery $130,000 and store labor $45,934, less $99,360 fees, require $226,574 net through month 16. Gross cost is $325,934 before fees. Without renewal the modeled NPV is negative $215,014. These are hypothetical planning costs, not employer data.

1. Match and randomize 92 stores, 46 per arm, keeping usual counseling in both arms. Months 5 to 10 enroll five eligible starts per store per month, 1,380 per arm. At 80% service-arm take-up, 1,104 enroll for three paid months each, 3,312 paid months. Last billing is month 12.
2. Analyze all eligible starts by first-fill store assignment, including refusals, store switches and prescriber stops. Assess qualifying maintenance at week 24 with no supply gap over 30 days. Prespecify drug, indication and formulation rules using FDA labeling. This is not a Medicare Star Ratings measure.
3. Wait for complete claims at month 16 or redate rollout. Six points of observed lift is the continuation bar, including under adverse missingness. Use actual net drug-spend differences plus fees against the signed employer cap. The illustrative cap is $150 per eligible start. With two extra net fills per additional success, six points would mean $193,600 added employer spend, or $140.29 per eligible start, including fees.
4. Continue only with safety and wait guardrails, contracted volumes and nonnegative dated pharmacy NPV using actual pilot cash and signed renewal prices, both at base labor and 10% higher labor. Stop on a wait or safety breach or a negative 80% one-sided lower bound. Otherwise hold rollout and change the test or terms. A pharmacy program lead would own decisions with Finance sign-off.

**Size and interpretation.** At an assumed 40% baseline, 30 eligible starts per store and within-store correlation 0.02, the design effect is 1.58 and standard error 2.36 points near the bar. A true six-point lift clears the six-point observed bar 50% of the time. At a true eight-point lift, this is 80.1%, or 78.4% at 24 informative starts per store. These are normal approximations for the lift threshold alone. The full continuation probability is unknown.

**Gated rollout.** 100 stores at month 17 for new starts, then recheck before adding 400 in month 23. Five paid starts per store per month needs 6.25 eligible at 80% take-up, above the test's five eligible. The signed eligible-start commitments are 7,500 and 37,500 a year, with 4,050 and 30,000 in the respective added stores. At $30 the 100-store stage still loses about $804 per steady month. Peak modeled funding is $259,134. The 36-month NPV is positive $348,914 only if the assumed staged rollout occurs. Payback is month 28.

The proposed wait limits are median no more than two minutes worse than usual care and peak-hour 90th percentile no more than five minutes worse. Any red flag without same-day prescriber contact stops enrollment for clinical review. Every dose decision stays with the prescriber.

## What it can't do

- **It has no outcome evidence yet.** The pilot is how to get it.
- **It does not prescribe.** Without a collaborative practice agreement, every step is a prescriber request, which adds days.
- **Its timing rules are planning rules.** A prescriber is assumed to answer a fax within 2 business days, and check-ins a few days after each step are pharmacist practice, not a label rule. The pilot measures both.
- **It uses bundled fictional records.** The demo represents fills, prescriptions on file, prior authorization, stock and reported side effects. It does not read a live pharmacy system, labs, weights or clinic notes.
- **It covers four injectables.** Not oral semaglutide, orforglipron or compounded products.
- **It does not grade severity for the pharmacist.** Mild, moderate and severe come from the conversation, and the pharmacist's judgment stays in charge.
- **The employer case assumes no medical savings.** Prime's matched observational study found no medical-cost offset at three years. The $28.45 per paid month proxy at six points only reclassifies prior drug spend. It does not establish willingness to pay. The dated pharmacy floor is $25.98, or $27.37 at 10% higher labor. Renewal requires signed terms and an incremental-spend cap.

## Run it

```bash
npm install
npm run build   # builds the synthetic patients' data, then the app
npm run dev     # prints a local address, open it
npm test        # label rules, desk rules, the guards
```

## Stack

React and Vite, plain JavaScript, Vitest. The engine in `src/engine` has no dependencies. It shares its layout and guard tests with [Stars Desk](https://github.com/kvmadden/stars-desk).

## Copyright

Copyright Kevin Madden. All rights reserved. Shared for viewing as portfolio work. No license is granted to use, copy or modify.
