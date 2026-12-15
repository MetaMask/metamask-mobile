/**
 * A whole-percent number as text without the `%`, keeping an open Market's
 * extremes distinct from a certain outcome (<1, >99).
 */
export const formatPercentValue = (percent?: number): string | undefined => {
  if (percent === undefined || !Number.isFinite(percent)) {
    return undefined;
  }
  if (percent > 0 && percent < 1) {
    return '<1';
  }
  if (percent > 99 && percent < 100) {
    return '>99';
  }
  return `${Math.round(percent)}`;
};

/** Like {@link formatPercentValue}, with the `%` unit. */
export const formatPercent = (percent?: number): string | undefined => {
  const value = formatPercentValue(percent);
  return value === undefined ? undefined : `${value}%`;
};
