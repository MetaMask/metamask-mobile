/**
 * 16px horizontal inset for glass headers.
 *
 * MMDS headers default to `px-2`. Callers also pass layout classes such as
 * `min-h-14 h-auto`, and those have to stay. `px-4` is last so it wins over a
 * caller `px-*`.
 *
 * @param classNames - Caller classes to keep, in merge order (later classes
 * win on conflicts, for example the deprecated `twClassName` then `className`).
 * @returns The merged Tailwind class string.
 */
export const glassHeaderClassName = (
  ...classNames: (string | undefined)[]
): string => [...classNames, 'px-4'].filter(Boolean).join(' ');
