// Piecewise discrete-time multinomial competing-risks persistence and titration hazard model
// across Weeks 0 to 12 (Fills 1 to 3), paired with a marginal continuity-lift outreach ranker.
// All mitigation fractions and outreach durations are deterministic planning assumptions over
// synthetic patients and published discontinuation benchmarks, not measured clinical outcomes.

import { analyze } from './desk.js';

export const PUBLISHED_PERSISTENCE_BENCHMARKS = Object.freeze({
  gasoyan2025Title: 'Gasoyan et al., Obesity, December 2025',
  gasoyan2025Url: 'https://pubmed.ncbi.nlm.nih.gov/41039650/',
  gasoyan2025CohortSize: 288,
  gasoyan2025DiscontinuationShares: Object.freeze({
    financial: 47.6,
    sideEffects: 14.6,
    shortage: 11.8,
    unknown: 11.1,
    other: 10.8,
    switchedToCompounded: 2.4,
    unsatisfactoryWeightLoss: 1.7,
  }),
  samuels2025Title: 'Samuels et al., Diabetes, Obesity and Metabolism, 2025',
  samuels2025Url: 'https://doi.org/10.1111/dom.70004',
  samuels2025CohortSize: 2306,
  samuels2025ZeroCopay12WeekDiscontinuation: 0.14,
  samuels2025ZeroCopay12WeekPersistence: 0.86,
  bhi2024Title: 'Blue Health Intelligence GLP-1 Persistence Issue Brief, May 2024',
  bhi2024Url: 'https://www.bcbs.com/sites/default/files/BHI_Issue_Brief_GLP1_Trends.pdf',
});

const FILL_3_UNBLOCKED_PERSISTENCE = 0.86 / (0.94 * 0.955);

export const COMPETING_CAUSES = Object.freeze([
  'financial',
  'paperwork',
  'supply',
  'tolerability',
  'background',
]);

// Baseline unblocked break rates across Fills 1..3 reproduce 86.0% 12-week persistence
// (14.0% discontinuation) from the $0-copay reference curve when active blockers are absent.
export const DEFAULT_HAZARD_MODEL = Object.freeze({
  fills: Object.freeze([1, 2, 3]),
  unblockedBreakRateByFill: Object.freeze({
    1: 0.06,
    2: 0.045,
    3: 1 - FILL_3_UNBLOCKED_PERSISTENCE,
  }),
  unblockedCauseWeights: Object.freeze({
    financial: 0.18,
    paperwork: 0.14,
    supply: 0.14,
    tolerability: 0.30,
    background: 0.24,
  }),
  logOddsMultipliers: Object.freeze({
    starterPaLock: 2.20,
    missingStepRx: 1.75,
    voucherCliffBase: 1.95,
    voucherCliffPerDollarAbove75: 0.0018,
    voucherCliffMaxCopayUsd: 1000,
    medicareWeightExclusion: 2.35,
    coldChainStockoutBase: 1.85,
    coldChainStockoutPerLagDay: 0.06,
    supplyGapPerDay: 0.09,
    refillSlippage: 0.55,
    unaddressedModerateGiOnStep: 1.90,
    mildGiSymptoms: 0.25,
    hypoglycemiaProphylactic: 0.65,
    hypoglycemiaSymptomatic: 2.05,
    earlyCheckinUnconfirmed: 0.35,
    periproceduralPauseConfusion: 0.35,
  }),
});

// Assumed planning durations (minutes) for pharmacist outreach channels.
export const DEFAULT_OUTREACH_MINUTES = Object.freeze({
  hold: 12,
  'other-drug': 7,
  restart: 8,
  reassess: 7,
  slow: 6,
  lower: 6,
  step: 5,
  renew: 4,
  pa: 9,
  bridge: 8,
  cost: 7,
  stock: 6,
  procedure: 5,
  refill: 4,
  checkin: 5,
  none: 0,
});

// Assumed planning fractions of blocker log-odds mitigated when pharmacy action occurs on time.
export const ASSUMED_MITIGATION_FRACTIONS = Object.freeze({
  starterPaLock: 0.72,
  missingStepRx: 0.82,
  voucherCliff: 0.55,
  medicareWeightExclusion: 0.65,
  coldChainStockout: 0.78,
  supplyGap: 0.68,
  refillSlippage: 0.75,
  unaddressedModerateGiOnStep: 0.76,
  mildGiSymptoms: 0.50,
  hypoglycemiaSymptomaticToProphylactic: 0.75,
  earlyCheckinUnconfirmed: 0.70,
  periproceduralPauseConfusion: 0.75,
});

function clampFillNumber(fillNumber) {
  const n = Number(fillNumber);
  if (!Number.isFinite(n)) return 1;
  return Math.min(3, Math.max(1, Math.trunc(n)));
}

function baselineLogOddsByCause(fillNumber, model = DEFAULT_HAZARD_MODEL) {
  const f = clampFillNumber(fillNumber);
  const q0 = model.unblockedBreakRateByFill[f];
  const p0 = 1 - q0;
  const out = {};
  for (const cause of COMPETING_CAUSES) {
    const h0 = q0 * model.unblockedCauseWeights[cause];
    out[cause] = Math.log(h0 / p0);
  }
  return out;
}

/**
 * Evaluates discrete-time multinomial competing-risks transition probabilities
 * at fill transition `fillNumber` (1: Week 4, 2: Week 8, 3: Week 12).
 */
export function evaluateFillTransitionHazard(fillNumber, covariates = {}, model = DEFAULT_HAZARD_MODEL) {
  const f = clampFillNumber(fillNumber);
  const alpha = baselineLogOddsByCause(f, model);
  const b = model.logOddsMultipliers;

  const paScale = Number(covariates.starterPaLockScale ?? (covariates.starterPaLock ? 1 : 0));
  const rxScale = Number(covariates.missingStepRxScale ?? (covariates.missingStepRx ? 1 : 0));
  const voucherScale = Number(covariates.voucherCliffScale ?? (covariates.voucherCliff ? 1 : 0));
  const medicareScale = Number(
    covariates.medicareWeightExclusionScale ?? (covariates.medicareWeightExclusion ? 1 : 0),
  );
  const stockoutScale = Number(covariates.coldChainStockoutScale ?? (covariates.coldChainStockout ? 1 : 0));
  const refillScale = Number(covariates.refillSlippageScale ?? (covariates.refillSlippage ? 1 : 0));
  const modGiScale = Number(
    covariates.unaddressedModerateGiOnStepScale ?? (covariates.unaddressedModerateGiOnStep ? 1 : 0),
  );
  const mildGiScale = Number(covariates.mildGiSymptomsScale ?? (covariates.mildGiSymptoms ? 1 : 0));
  const checkinScale = Number(
    covariates.earlyCheckinUnconfirmedScale ?? (covariates.earlyCheckinUnconfirmed ? 1 : 0),
  );
  const procScale = Number(
    covariates.periproceduralPauseConfusionScale ?? (covariates.periproceduralPauseConfusion ? 1 : 0),
  );

  const copayUsd = Math.min(
    b.voucherCliffMaxCopayUsd,
    Math.max(0, Number(covariates.copayWithoutCardUsd || 0)),
  );
  const copayExcess = Math.max(0, copayUsd - 75);
  const stockLagDays = Math.min(21, Math.max(0, Number(covariates.stockLagDays || 0)));
  const supplyGapDays = Math.min(28, Math.max(0, Number(covariates.supplyGapDays || 0)));

  let hypoLogOdds = 0;
  if (typeof covariates.hypoglycemiaLogOddsOverride === 'number') {
    hypoLogOdds = covariates.hypoglycemiaLogOddsOverride;
  } else if (covariates.hypoglycemiaCoMedRisk === 'symptomatic') {
    hypoLogOdds = b.hypoglycemiaSymptomatic;
  } else if (covariates.hypoglycemiaCoMedRisk === 'prophylactic') {
    hypoLogOdds = b.hypoglycemiaProphylactic;
  }

  const eta = {
    financial:
      alpha.financial +
      voucherScale * (b.voucherCliffBase + b.voucherCliffPerDollarAbove75 * copayExcess) +
      medicareScale * b.medicareWeightExclusion,
    paperwork:
      alpha.paperwork +
      paScale * b.starterPaLock +
      rxScale * b.missingStepRx,
    supply:
      alpha.supply +
      stockoutScale * (b.coldChainStockoutBase + b.coldChainStockoutPerLagDay * stockLagDays) +
      b.supplyGapPerDay * supplyGapDays +
      refillScale * b.refillSlippage,
    tolerability:
      alpha.tolerability +
      modGiScale * b.unaddressedModerateGiOnStep +
      mildGiScale * b.mildGiSymptoms +
      hypoLogOdds +
      checkinScale * b.earlyCheckinUnconfirmed,
    background:
      alpha.background +
      procScale * b.periproceduralPauseConfusion,
  };

  const expEta = {};
  let sumExp = 0;
  for (const cause of COMPETING_CAUSES) {
    const val = Math.exp(eta[cause]);
    expEta[cause] = val;
    sumExp += val;
  }

  const denom = 1 + sumExp;
  const continuationProb = 1 / denom;
  const causeHazards = {};
  let breakProb = 0;
  for (const cause of COMPETING_CAUSES) {
    const h = expEta[cause] / denom;
    causeHazards[cause] = h;
    breakProb += h;
  }

  let dominantCause = COMPETING_CAUSES[0];
  for (const cause of COMPETING_CAUSES) {
    if (causeHazards[cause] > causeHazards[dominantCause]) {
      dominantCause = cause;
    }
  }

  return {
    fillNumber: f,
    weekBoundary: f * 4,
    continuationProb,
    breakProb,
    causeHazards,
    linearPredictors: eta,
    dominantCause,
  };
}

/**
 * Projects piecewise survival S(k) and exact Aalen-Johansen cause-specific
 * cumulative incidence CIF_c(k) across Fills 1..3 (Weeks 4, 8, 12).
 */
export function projectPersistenceTrajectory(covariatesOrByFill = {}, model = DEFAULT_HAZARD_MODEL) {
  let survival = 1.0;
  const cumulativeIncidence = {
    financial: 0,
    paperwork: 0,
    supply: 0,
    tolerability: 0,
    background: 0,
  };
  const steps = [];

  for (const fillNumber of model.fills) {
    const cov =
      covariatesOrByFill && typeof covariatesOrByFill[fillNumber] === 'object'
        ? covariatesOrByFill[fillNumber]
        : covariatesOrByFill;
    const tr = evaluateFillTransitionHazard(fillNumber, cov, model);
    for (const cause of COMPETING_CAUSES) {
      cumulativeIncidence[cause] += survival * tr.causeHazards[cause];
    }
    survival *= tr.continuationProb;
    steps.push({
      fillNumber,
      weekBoundary: tr.weekBoundary,
      conditionalContinuationProb: tr.continuationProb,
      conditionalBreakProb: tr.breakProb,
      causeHazards: tr.causeHazards,
      cumulativePersistence: survival,
      cumulativeDiscontinuation: 1 - survival,
      cumulativeIncidence: { ...cumulativeIncidence },
    });
  }

  return {
    steps,
    cumulativePersistenceWeek12: survival,
    cumulativeDiscontinuationWeek12: 1 - survival,
    cumulativeIncidenceWeek12: { ...cumulativeIncidence },
  };
}

export function extractPatientCovariates(patient, analysisInput = null) {
  const a = analysisInput || analyze(patient, 0);
  const hasBlocker = (key) => a.blockers.some((b) => b.key === key);
  const hasCoMed = (patient.meds || []).some((m) => m === 'insulin' || m === 'sulfonylurea');
  const actionType = a.action.type || a.action.kind;

  return {
    starterPaLock: hasBlocker('pa'),
    missingStepRx: hasBlocker('no-rx'),
    voucherCliff: hasBlocker('card'),
    copayWithoutCardUsd: patient.card?.copayWithout || 0,
    medicareWeightExclusion: hasBlocker('bridge'),
    coldChainStockout: hasBlocker('stock'),
    stockLagDays: hasBlocker('stock') ? 4 : 0,
    supplyGapDays: a.coverage.gapDays || 0,
    refillSlippage: actionType === 'refill',
    unaddressedModerateGiOnStep: ['slow', 'lower', 'reassess'].includes(a.tolerability.call),
    mildGiSymptoms: Boolean(a.tolerability.selfCare),
    hypoglycemiaCoMedRisk:
      a.tolerability.call === 'other-drug' ? 'symptomatic' : hasCoMed ? 'prophylactic' : 'none',
    earlyCheckinUnconfirmed: actionType === 'checkin',
    periproceduralPauseConfusion: actionType === 'procedure',
  };
}

function buildMitigatedCovariates(baseCov, analysis, today, mitigation = ASSUMED_MITIGATION_FRACTIONS) {
  const kind = analysis.action.kind;
  const type = analysis.action.type || kind;
  if (kind === 'none' || kind === 'hold') {
    return { ...baseCov };
  }

  // On-time execution receives full planning mitigation, and overdue execution retains 75% of that effect.
  const timeliness = analysis.action.by != null && analysis.action.by < today ? 0.75 : 1.0;
  const next = { ...baseCov };

  if (type === 'pa' && baseCov.starterPaLock) {
    next.starterPaLockScale = 1 - timeliness * mitigation.starterPaLock;
  }
  if ((type === 'step' || type === 'renew') && baseCov.missingStepRx) {
    next.missingStepRxScale = 1 - timeliness * mitigation.missingStepRx;
  }
  if (type === 'cost' && baseCov.voucherCliff) {
    next.voucherCliffScale = 1 - timeliness * mitigation.voucherCliff;
  }
  if (type === 'bridge' && baseCov.medicareWeightExclusion) {
    next.medicareWeightExclusionScale = 1 - timeliness * mitigation.medicareWeightExclusion;
  }
  if (type === 'stock' && baseCov.coldChainStockout) {
    next.coldChainStockoutScale = 1 - timeliness * mitigation.coldChainStockout;
  }
  if (type === 'restart') {
    next.supplyGapDays = baseCov.supplyGapDays * (1 - timeliness * mitigation.supplyGap);
    if (baseCov.missingStepRx) {
      next.missingStepRxScale = 1 - timeliness * 0.5 * mitigation.missingStepRx;
    }
  }
  if (type === 'refill') {
    next.refillSlippageScale = 1 - timeliness * mitigation.refillSlippage;
    next.supplyGapDays = baseCov.supplyGapDays * (1 - timeliness * mitigation.supplyGap);
  }
  if ((type === 'slow' || type === 'lower' || type === 'reassess') && baseCov.unaddressedModerateGiOnStep) {
    next.unaddressedModerateGiOnStepScale = 1 - timeliness * mitigation.unaddressedModerateGiOnStep;
  }
  if (type === 'other-drug' && baseCov.hypoglycemiaCoMedRisk === 'symptomatic') {
    const symp = DEFAULT_HAZARD_MODEL.logOddsMultipliers.hypoglycemiaSymptomatic;
    const proph = DEFAULT_HAZARD_MODEL.logOddsMultipliers.hypoglycemiaProphylactic;
    next.hypoglycemiaLogOddsOverride =
      symp - timeliness * mitigation.hypoglycemiaSymptomaticToProphylactic * (symp - proph);
  }
  if (type === 'checkin') {
    next.earlyCheckinUnconfirmedScale = 1 - timeliness * mitigation.earlyCheckinUnconfirmed;
    if (baseCov.mildGiSymptoms) {
      next.mildGiSymptomsScale = 1 - timeliness * mitigation.mildGiSymptoms;
    }
  }
  if (type === 'procedure' && baseCov.periproceduralPauseConfusion) {
    next.periproceduralPauseConfusionScale = 1 - timeliness * mitigation.periproceduralPauseConfusion;
  }

  return next;
}

/**
 * Computes next-fill break hazard, 12-week trajectory, and marginal continuity lift
 * per pharmacist outreach minute for a single synthetic patient.
 */
export function estimatePatientPersistence(patient, today = 0, options = {}) {
  const model = options.model || DEFAULT_HAZARD_MODEL;
  const outreachMinutesMap = {
    ...DEFAULT_OUTREACH_MINUTES,
    ...(options.outreachMinutesByAction || {}),
  };
  const mitigation = {
    ...ASSUMED_MITIGATION_FRACTIONS,
    ...(options.mitigationFractions || {}),
  };

  const analysis = options.analysis || analyze(patient, today);
  const currentFillIndex = clampFillNumber((patient.fills || []).length);
  const clinicalHold = analysis.action.kind === 'hold';
  const actionKey = analysis.action.type || analysis.action.kind;
  const outreachMinutes = Math.max(0, Number(outreachMinutesMap[actionKey] ?? outreachMinutesMap[analysis.action.kind] ?? 6));

  const covariates = extractPatientCovariates(patient, analysis);
  const unmitigatedNextFill = evaluateFillTransitionHazard(currentFillIndex, covariates, model);
  const trajectory = projectPersistenceTrajectory(covariates, model);

  if (clinicalHold) {
    return {
      id: patient.id,
      analysis,
      clinicalHold: true,
      priorityTier: 'clinical-hold-pinned',
      currentFillIndex,
      nextFillBreakProb: unmitigatedNextFill.breakProb,
      mitigatedNextFillBreakProb: unmitigatedNextFill.breakProb,
      expectedBreakRiskReduction: 0,
      outreachMinutes,
      liftPerMinute: 0,
      dominantCause: 'clinical-safety-hold',
      causeHazards: unmitigatedNextFill.causeHazards,
      trajectory,
      rationale: `Clinical safety hold pinned first (${analysis.action.title}). Probabilistic continuation scoring does not override red-flag safety.`,
    };
  }

  const mitigatedCovariates = buildMitigatedCovariates(covariates, analysis, today, mitigation);
  const mitigatedNextFill = evaluateFillTransitionHazard(currentFillIndex, mitigatedCovariates, model);
  const expectedBreakRiskReduction = Math.max(0, unmitigatedNextFill.breakProb - mitigatedNextFill.breakProb);
  const liftPerMinute = outreachMinutes > 0 ? expectedBreakRiskReduction / outreachMinutes : 0;
  const priorityTier = analysis.action.kind === 'none' ? 'on-track' : 'marginal-lift-ranked';

  return {
    id: patient.id,
    analysis,
    clinicalHold: false,
    priorityTier,
    currentFillIndex,
    nextFillBreakProb: unmitigatedNextFill.breakProb,
    mitigatedNextFillBreakProb: mitigatedNextFill.breakProb,
    expectedBreakRiskReduction,
    outreachMinutes,
    liftPerMinute,
    dominantCause: unmitigatedNextFill.dominantCause,
    causeHazards: unmitigatedNextFill.causeHazards,
    trajectory,
    rationale:
      analysis.action.kind === 'none'
        ? 'On track with active prescription and no next-fill blocker.'
        : `Modeled next-fill break risk drops from ${(unmitigatedNextFill.breakProb * 100).toFixed(1)}% to ${(mitigatedNextFill.breakProb * 100).toFixed(1)}% across a ${outreachMinutes}-minute outreach assumption.`,
  };
}

/**
 * Ranks a cohort of patients by expected next-fill break-risk reduction per outreach minute,
 * while strictly pinning red-flag clinical holds at absolute rank #1..#H ahead of any score.
 */
export function rankByExpectedContinuityLift(patients, today = 0, options = {}) {
  const evaluated = patients.map((p) => estimatePatientPersistence(p, today, options));

  evaluated.sort((a, b) => {
    if (a.clinicalHold !== b.clinicalHold) return a.clinicalHold ? -1 : 1;
    if (a.clinicalHold && b.clinicalHold) {
      const byDiff = (a.analysis.action.by ?? Infinity) - (b.analysis.action.by ?? Infinity);
      return byDiff !== 0 ? byDiff : String(a.id).localeCompare(String(b.id));
    }

    const activeA = a.analysis.action.kind !== 'none';
    const activeB = b.analysis.action.kind !== 'none';
    if (activeA !== activeB) return activeA ? -1 : 1;

    if (Math.abs(b.liftPerMinute - a.liftPerMinute) > 1e-12) {
      return b.liftPerMinute - a.liftPerMinute;
    }
    if (Math.abs(b.expectedBreakRiskReduction - a.expectedBreakRiskReduction) > 1e-12) {
      return b.expectedBreakRiskReduction - a.expectedBreakRiskReduction;
    }
    const byDiff = (a.analysis.action.by ?? Infinity) - (b.analysis.action.by ?? Infinity);
    if (byDiff !== 0) return byDiff;
    return String(a.id).localeCompare(String(b.id));
  });

  return evaluated.map((entry, idx) => ({
    ...entry,
    rank: idx + 1,
  }));
}
