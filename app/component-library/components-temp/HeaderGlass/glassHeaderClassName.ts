/**
 * 16px horizontal inset for glass headers.
 *
 * `px-4` is the default and goes first, so caller classes come after it. That
 * lets a caller's `px-*` in `twClassName` or `className` override it, the same
 * as any other MMDS class. The result is passed as `className`, which
 * `HeaderBase` applies after the `px-2` that `HeaderStandard` adds, so the
 * 16px default still beats that.
 *
 * @param classNames - Caller classes to keep, in merge order (later classes
 * win on conflicts, for example the deprecated `twClassName` then `className`).
 * @returns The merged Tailwind class string.
 */
export const glassHeaderClassName = (
  ...classNames: (string | undefined)[]
): string => ['px-4', ...classNames].filter(Boolean).join(' ');
