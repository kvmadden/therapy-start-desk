import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CASH, COHORT, FLOOR, TARGET, REQUIRED_PROGRAM, LIFT, CEILING_PARTS, MEDICARE, PILOT, REPLAY, STRESS_FLOOR, datedRows, laborPerMember, wasteMath, power, cashScenario } from '../src/engine/employerCase.js';
import { ANCHORS, COVERAGE } from '../src/engine/payer.js';
import Plans from '../src/ui/Plans.jsx';
import Pilot from '../src/ui/Pilot.jsx';
const r2 = (x) => Math.round(x * 100) / 100;
const r1 = (x) => Math.round(x * 10) / 10;
const text = (el) => renderToStaticMarkup(React.createElement(el)).replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');

describe('eligible, enrolled and billed denominators', () => {
  it('bills only enrolled starts while measuring all eligible starts', () => {
    expect(COHORT.eligiblePerArm).toBe(1380);
    expect(COHORT.enrolled).toBe(1104);
    expect(COHORT.paidMonths).toBe(3312);
    expect(COHORT.fees).toBe(99360);
    expect(COHORT.extraSuccesses).toBe(82.8);
    expect(r2(COHORT.spendPerEligible)).toBe(140.29);
  });
  it('converts ITT value into a paid-month proxy at 80% uptake', () => {
    const w = wasteMath({ price: TARGET, liftPts: 6 });
    expect(r2(w.valuePerEligible)).toBe(68.29);
    expect(r2(w.maxFee)).toBe(28.45);
    expect(r2(w.maxFee * PILOT.uptake * 3)).toBe(68.29);
    expect([FLOOR, TARGET, REQUIRED_PROGRAM].map((price) => r2(wasteMath({ price, liftPts: 0 }).liftNeeded))).toEqual([5.48, 6.33, 13.71]);
  });
  it('does not invent value with no effect, and flags the high-price gap', () => {
    expect(wasteMath({ price: TARGET, liftPts: 0 }).maxFee).toBe(0);
    expect(100 * CEILING_PARTS.notReaching * CEILING_PARTS.storeFixable).toBe(LIFT.ceiling);
    expect(wasteMath({ price: REQUIRED_PROGRAM, liftPts: 0 }).liftNeeded).toBeGreaterThan(LIFT.ceiling);
  });
});

describe('dated cash instead of a steady-state shortcut', () => {
  it('includes all billable months and no revenue after the cohort finishes', () => {
    expect(datedRows.filter((r) => r.pilotPaid > 0).map((r) => r.month)).toEqual([5,6,7,8,9,10,11,12]);
    expect(datedRows.filter((r) => r.month >= 13 && r.month <= 16).every((r) => r.paid === 0)).toBe(true);
    expect(datedRows[16].renewalPaid).toBe(500);
    expect(datedRows[22].renewalPaid).toBe(3500);
  });
  it('reproduces the cohort funding gap and distinguishes gross and net', () => {
    expect(r2(laborPerMember())).toBe(13.87);
    expect(Math.round(REPLAY.budget)).toBe(11614);
    expect(Math.round(COHORT.grossCost)).toBe(325934);
    const c = cashScenario(TARGET);
    expect(Math.round(c.cashToDecision)).toBe(226574);
    expect(Math.round(c.noRenewalNpv)).toBe(-215014);
    expect(Math.round(COHORT.grossCost - COHORT.fees)).toBe(Math.round(c.cashToDecision));
  });
  it('finds the first viable cent, and fails one cent below it', () => {
    expect(FLOOR).toBe(25.98);
    expect(STRESS_FLOOR).toBe(27.37);
    expect(cashScenario(FLOOR).npv3yr).toBeGreaterThanOrEqual(0);
    expect(cashScenario(FLOOR - .01).npv3yr).toBeLessThan(0);
    expect(cashScenario(STRESS_FLOOR, laborPerMember() * 1.1).npv3yr).toBeGreaterThanOrEqual(0);
  });
  it('keeps the unviable price and the staged cash risks visible', () => {
    expect(Math.round(cashScenario(12).npv3yr)).toBe(-1212501);
    expect(cashScenario(12).paybackMonth).toBeNull();
    const c = cashScenario(TARGET);
    expect(Math.round(c.npv3yr)).toBe(348914);
    expect(c.paybackMonth).toBe(28);
    expect(Math.round(c.peakFunding)).toBe(259134);
    expect(Math.round(c.monthlyAt100)).toBe(-804);
    expect(Math.round(cashScenario(TARGET, laborPerMember() * (1 + CASH.laborStress)).npv3yr)).toBe(228606);
  });
});

describe('the proposed continuation bar', () => {
  it('a true six-point effect clears the six-point bar only half the time', () => {
    const p = power();
    expect(PILOT.scaleBar).toBe(.06);
    expect(PILOT.outcomeWeek).toBe(24);
    expect(PILOT.stores).toBe(2 * PILOT.perArm);
    expect(p.n).toBe(1380);
    expect(r2(p.de)).toBe(1.58);
    expect(r2(100 * p.se)).toBe(2.36);
    expect(r1(100 * p.pScale)).toBe(50);
    expect(r1(100 * p.pStop)).toBe(4.5);
  });
  it('at eight true points the full and thinner information cases differ', () => {
    expect(r1(100 * power({ ...PILOT, target: .48 }).pScale)).toBe(80.1);
    expect(r1(100 * power({ ...PILOT, target: .48, perStore: 24 }).pScale)).toBe(78.4);
    expect(power({ ...PILOT, target: PILOT.baseline }).pScale).toBeLessThan(.01);
  });
  it('does not conflate the Medicare alternative and employer cohort', () => {
    expect(MEDICARE.extraAdherent).toBe(15);
    expect(MEDICARE.measureDenominator).toBe(25000);
    expect(MEDICARE.d08Points).toBe(100 * MEDICARE.extraAdherent / MEDICARE.measureDenominator);
  });
});

describe('rendered employer and test explanations', () => {
  const plans = text(Plans);
  const pilot = text(Pilot);
  it('shows funding and denominators and no savings claim', () => {
    for (const s of ['$11,614', '$226,574', '$325,934', '$25.98', '$28.45', '$140', '$348,914', 'Month 28', '80%', 'reclassified drug spend per eligible start, not savings', '24%', '57% to 53%', '49% to 41%', 'Employer-paid, commercially insured members only']) expect(plans, s).toContain(s);
    for (const x of [...ANCHORS, ...COVERAGE]) expect(x.url, x.key).toMatch(/^https:\/\//);
  });
  it('keeps market billing units separate from the hypothetical paid-month fee', () => {
    const anchor = ANCHORS.find((x) => x.key === 'broker');
    expect(anchor.unit).toBe('reported monthly program cost');
    expect(anchor.unit).not.toMatch(/per employee|per participant/);
    expect(anchor.text).toContain('different service and billing base');
  });
  it('states the basis of the proposal and its limits at the point of use', () => {
    for (const s of ['How the proposal is priced', '$6,829', '25,000', 'two fills on different dates', 'private-industry average', '29,234 distinct', 'no contract-specific bonus estimate']) expect(plans, s).toContain(s);
    expect(plans).not.toContain('0.177');
  });
  it('matches the reviewed business case: records pull first, the chain as first buyer, no employer test', () => {
    for (const s of ['Records pull, no patient contact', 'on-time step-up fills', 'Short store test', 'comparison stores', 'minutes per flagged gap', 'The pharmacy chain', 'Medicare plans, diabetes GLP-1s only', 'Ozempic and Mounjaro', 'not count Wegovy or Zepbound', 'A PBM service fee', 'Not claimed:', 'medical savings']) expect(pilot, s).toContain(s);
    expect(pilot.indexOf('The pharmacy chain')).toBeLessThan(pilot.indexOf('Medicare plans'));
    expect(pilot.indexOf('Medicare plans')).toBeLessThan(pilot.indexOf('A PBM service fee'));
    for (const s of ['$226,574', '92 stores', '$30 a month', 'employer’s statement', 'Fund the test separately', 'not a Medicare Star Ratings measure', 'Week-24 outcome']) expect(pilot, s).not.toContain(s);
  });
  it('does not retain the retired economics, power claim or savings pitch', () => {
    for (const s of ['$25.39', 'about $23', '7.9', '17.1-point lift', '80.1% chance to Scale', '4 points or more', 'waste alone covers', 'stop paying for doses', 'week 12 rate']) expect(plans + pilot, s).not.toContain(s);
  });
});

describe('the estimate against the fee, said plainly', () => {
  it('says the six-point estimate sits under the $30 fee, with the model figures', async () => {
    const { feeLine } = await import('../src/ui/Plans.jsx');
    expect(TARGET).toBe(30);
    expect(feeLine()).toBe('At $30 a month the value must exceed the fee. The current estimate is $28.45, so the pilot tests whether it clears.');
    expect(text(Plans)).toContain(feeLine());
  });
});
