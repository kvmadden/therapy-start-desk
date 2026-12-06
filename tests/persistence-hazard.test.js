import { describe, it, expect } from 'vitest';
import { buildPatients } from '../src/engine/patients.js';
import { analyze } from '../src/engine/desk.js';
import {
  PUBLISHED_PERSISTENCE_BENCHMARKS,
  DEFAULT_HAZARD_MODEL,
  evaluateFillTransitionHazard,
  projectPersistenceTrajectory,
  estimatePatientPersistence,
  rankByExpectedContinuityLift,
} from '../src/engine/persistenceHazard.js';

describe('piecewise discrete-time competing-risks persistence hazard engine', () => {
  it('anchors published discontinuation shares and 12-week reference persistence with verified URLs', () => {
    const shares = PUBLISHED_PERSISTENCE_BENCHMARKS.gasoyan2025DiscontinuationShares;
    const totalPct = Object.values(shares).reduce((acc, v) => acc + v, 0);
    expect(Math.round(totalPct * 10) / 10).toBe(100.0);
    expect(shares.financial).toBe(47.6);
    expect(shares.sideEffects).toBe(14.6);
    expect(shares.shortage).toBe(11.8);
    expect(PUBLISHED_PERSISTENCE_BENCHMARKS.gasoyan2025Url).toBe('https://pubmed.ncbi.nlm.nih.gov/41039650/');
    expect(PUBLISHED_PERSISTENCE_BENCHMARKS.samuels2025ZeroCopay12WeekDiscontinuation).toBe(0.14);
    expect(PUBLISHED_PERSISTENCE_BENCHMARKS.samuels2025Url).toBe('https://doi.org/10.1111/dom.70004');
    expect(DEFAULT_HAZARD_MODEL.fills).toEqual([1, 2, 3]);
  });

  it('reproduces the Samuels 2025 unblocked 12-week persistence baseline and Aalen-Johansen CIF identity', () => {
    const trajectory = projectPersistenceTrajectory({});
    expect(trajectory.steps).toHaveLength(3);
    expect(trajectory.cumulativePersistenceWeek12).toBeCloseTo(0.86, 2);
    expect(trajectory.cumulativeDiscontinuationWeek12).toBeCloseTo(0.14, 2);

    for (const step of trajectory.steps) {
      expect(step.fillNumber).toBeGreaterThanOrEqual(1);
      expect(step.fillNumber).toBeLessThanOrEqual(3);
      const cifSum = Object.values(step.cumulativeIncidence).reduce((a, b) => a + b, 0);
      expect(step.cumulativePersistence + cifSum).toBeCloseTo(1.0, 10);
    }
  });

  it('preserves proper competing-risks probabilities under extreme stacked blockers', () => {
    const stacked = evaluateFillTransitionHazard(1, {
      starterPaLock: true,
      missingStepRx: true,
      voucherCliff: true,
      copayWithoutCardUsd: 950,
      medicareWeightExclusion: true,
      coldChainStockout: true,
      supplyGapDays: 14,
      unaddressedModerateGiOnStep: true,
      hypoglycemiaCoMedRisk: 'symptomatic',
    });

    expect(stacked.continuationProb).toBeGreaterThan(0);
    expect(stacked.continuationProb).toBeLessThan(1);
    expect(stacked.breakProb).toBeGreaterThan(0.5);
    expect(stacked.breakProb).toBeLessThan(1);
    const causeSum = Object.values(stacked.causeHazards).reduce((a, b) => a + b, 0);
    expect(causeSum).toBeCloseTo(stacked.breakProb, 12);
    expect(stacked.continuationProb + causeSum).toBeCloseTo(1.0, 12);
  });

  it('applies monotonic cause-specific hazard multipliers for each clinical and operational blocker', () => {
    const clean = evaluateFillTransitionHazard(1, {});

    const paLocked = evaluateFillTransitionHazard(1, { starterPaLock: true });
    expect(paLocked.causeHazards.paperwork).toBeGreaterThan(clean.causeHazards.paperwork * 3);
    expect(paLocked.continuationProb).toBeLessThan(clean.continuationProb);

    const voucher250 = evaluateFillTransitionHazard(2, { voucherCliff: true, copayWithoutCardUsd: 250 });
    const voucher650 = evaluateFillTransitionHazard(2, { voucherCliff: true, copayWithoutCardUsd: 650 });
    expect(voucher250.causeHazards.financial).toBeGreaterThan(clean.causeHazards.financial * 3);
    expect(voucher650.causeHazards.financial).toBeGreaterThan(voucher250.causeHazards.financial);

    const stockout = evaluateFillTransitionHazard(2, { coldChainStockout: true, stockLagDays: 6 });
    expect(stockout.causeHazards.supply).toBeGreaterThan(clean.causeHazards.supply * 3);

    const giStep = evaluateFillTransitionHazard(1, { unaddressedModerateGiOnStep: true });
    expect(giStep.causeHazards.tolerability).toBeGreaterThan(clean.causeHazards.tolerability * 3);

    const prophylacticCoMed = evaluateFillTransitionHazard(2, { hypoglycemiaCoMedRisk: 'prophylactic' });
    const symptomaticHypo = evaluateFillTransitionHazard(2, { hypoglycemiaCoMedRisk: 'symptomatic' });
    expect(prophylacticCoMed.causeHazards.tolerability).toBeGreaterThan(clean.causeHazards.tolerability);
    expect(symptomaticHypo.causeHazards.tolerability).toBeGreaterThan(prophylacticCoMed.causeHazards.tolerability);
  });

  it('evaluates all 32 synthetic patients cleanly and suspends continuation lift on red-flag holds', () => {
    const patients = buildPatients();
    expect(patients).toHaveLength(32);

    const estimates = patients.map((p) => estimatePatientPersistence(p, 0));
    const holds = estimates.filter((e) => e.clinicalHold);
    expect(holds.length).toBeGreaterThanOrEqual(2);

    for (const h of holds) {
      expect(h.expectedBreakRiskReduction).toBe(0);
      expect(h.liftPerMinute).toBe(0);
      expect(h.priorityTier).toBe('clinical-hold-pinned');
    }

    const strings = [];
    const collect = (v) => {
      if (typeof v === 'string') strings.push(v);
      else if (v && typeof v === 'object') Object.values(v).forEach(collect);
    };
    estimates.forEach(collect);
    for (const s of strings) {
      expect(s).not.toMatch(/;|—/);
    }
  });

  it('pins red-flag clinical holds at absolute rank #1 ahead of any probabilistic lift score', () => {
    const patients = buildPatients();
    const ranked = rankByExpectedContinuityLift(patients, 0);
    expect(ranked).toHaveLength(patients.length);

    const holdIndices = ranked
      .map((row, idx) => (row.clinicalHold ? idx : -1))
      .filter((idx) => idx >= 0);
    expect(holdIndices.length).toBeGreaterThanOrEqual(2);
    for (let i = 0; i < holdIndices.length; i += 1) {
      expect(holdIndices[i]).toBe(i);
      expect(ranked[i].rank).toBe(i + 1);
      expect(ranked[i].analysis.action.kind).toBe('hold');
    }

    // Even against a synthetic extreme probabilistic lift candidate, a clinical hold stays #1.
    const holdPatient = patients.find((p) => analyze(p, 0).action.kind === 'hold');
    const extremeLiftPatient = {
      ...patients.find((p) => p.tag === 'pa'),
      id: 'G-999',
      card: { through: 1, copayWithout: 900 },
      stock: { 5: 'out' },
    };
    const headToHead = rankByExpectedContinuityLift([extremeLiftPatient, holdPatient], 0, {
      outreachMinutesByAction: { pa: 0.5, hold: 25 },
    });
    expect(headToHead[0].id).toBe(holdPatient.id);
    expect(headToHead[0].clinicalHold).toBe(true);
    expect(headToHead[0].rank).toBe(1);
    expect(headToHead[1].id).toBe('G-999');
    expect(headToHead[1].expectedBreakRiskReduction).toBeGreaterThan(0);
  });

  it('orders actionable non-hold patients by expected continuity lift per outreach minute and places on-track last', () => {
    const patients = buildPatients();
    const ranked = rankByExpectedContinuityLift(patients, 0);

    const actionable = ranked.filter((r) => !r.clinicalHold && r.analysis.action.kind !== 'none');
    const idle = ranked.filter((r) => !r.clinicalHold && r.analysis.action.kind === 'none');
    expect(actionable.length).toBeGreaterThan(10);
    expect(idle.length).toBeGreaterThan(0);

    for (let i = 1; i < actionable.length; i += 1) {
      expect(actionable[i - 1].liftPerMinute).toBeGreaterThanOrEqual(actionable[i].liftPerMinute - 1e-12);
    }
    for (const row of idle) {
      expect(row.expectedBreakRiskReduction).toBe(0);
      expect(row.liftPerMinute).toBe(0);
      expect(row.rank).toBeGreaterThan(actionable[actionable.length - 1].rank);
    }

    // Doubling outreach minutes for PA actions halves their liftPerMinute exactly.
    const paPatient = patients.find((p) => analyze(p, 0).action.type === 'pa');
    const baseEst = estimatePatientPersistence(paPatient, 0, { outreachMinutesByAction: { pa: 6 } });
    const slowEst = estimatePatientPersistence(paPatient, 0, { outreachMinutesByAction: { pa: 12 } });
    expect(slowEst.liftPerMinute).toBeCloseTo(baseEst.liftPerMinute / 2, 10);
  });
});
