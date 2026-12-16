export interface PriceTicks {
  /** Tick values inside the domain, ascending. */
  values: number[];
  /** Distance between two ticks. `0` when the domain is a single value. */
  step: number;
  /** Fraction digits needed to tell neighboring ticks apart. */
  fractionDigits: number;
}

export interface GeneratePriceTicksOptions {
  minCount?: number;
  maxCount?: number;
}

const NICE_MULTIPLIERS = [1, 2, 5] as const;
const EMPTY_TICKS: PriceTicks = { values: [], step: 0, fractionDigits: 0 };

/** Every 1/2/5 × 10ⁿ step from just above `rawStep`, largest first. */
function candidateSteps(rawStep: number): number[] {
  const exponent = Math.floor(Math.log10(rawStep));
  const steps: number[] = [];
  for (let e = exponent + 1; e >= exponent - 1; e--) {
    for (let i = NICE_MULTIPLIERS.length - 1; i >= 0; i--) {
      steps.push(NICE_MULTIPLIERS[i] * 10 ** e);
    }
  }
  return steps;
}

const fractionDigitsForStep = (step: number): number =>
  Math.max(0, -Math.floor(Math.log10(step) + 1e-9));

function ticksForStep(min: number, max: number, step: number): number[] {
  // Index-based so repeated float addition never drifts off the 1/2/5 grid.
  const first = Math.ceil(min / step - 1e-9);
  const last = Math.floor(max / step + 1e-9);
  const digits = fractionDigitsForStep(step);
  const values: number[] = [];
  for (let index = first; index <= last; index++) {
    values.push(Number((index * step).toFixed(digits)));
  }
  return values;
}

/**
 * Round-number price levels between `min` and `max` for a chart's y-axis.
 * Steps are 1, 2 or 5 × 10ⁿ. Picks the widest step that yields between
 * `minCount` and `maxCount` ticks. When no step lands in that range, returns
 * the step with the most ticks that still stays within `maxCount`.
 */
export function generatePriceTicks(
  min: number,
  max: number,
  { minCount = 4, maxCount = 6 }: GeneratePriceTicksOptions = {},
): PriceTicks {
  if (!Number.isFinite(min) || !Number.isFinite(max) || max < min) {
    return EMPTY_TICKS;
  }
  if (max === min) {
    return { values: [min], step: 0, fractionDigits: 0 };
  }

  const steps = candidateSteps((max - min) / Math.max(maxCount - 1, 1));
  let fallback: { values: number[]; step: number } | undefined;
  for (const step of steps) {
    const values = ticksForStep(min, max, step);
    if (values.length > maxCount) break;
    if (values.length >= minCount) {
      return { values, step, fractionDigits: fractionDigitsForStep(step) };
    }
    if (values.length > 0) fallback = { values, step };
  }

  if (!fallback) return EMPTY_TICKS;
  return {
    ...fallback,
    fractionDigits: fractionDigitsForStep(fallback.step),
  };
}
