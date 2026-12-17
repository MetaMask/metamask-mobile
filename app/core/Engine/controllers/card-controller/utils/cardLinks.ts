import { CardProviderIds } from '../provider-types';
import type { CardLink } from '../types';

export const latestByUpdatedAt = (links: CardLink[]): CardLink | null =>
  links.reduce<CardLink | null>(
    (best, link) =>
      best === null || link.updatedAt > best.updatedAt ? link : best,
    null,
  );

/** `active` wins over `onboarding`; `closed` rows are ignored; ties go to the newest row. */
export const pickRoutableCardLink = (
  links: CardLink[] | null | undefined,
): CardLink | null =>
  latestByUpdatedAt(links?.filter((l) => l.status === 'active') ?? []) ??
  latestByUpdatedAt(links?.filter((l) => l.status === 'onboarding') ?? []);

/**
 * US migration routing. Any open Immersve link beats an active Baanx link,
 * including a newer one. Closed rows are ignored.
 */
export const pickUsMigrationLink = (
  links: CardLink[] | null | undefined,
): CardLink | null => {
  const open = links?.filter((link) => link.status !== 'closed') ?? [];
  const immersve = open.filter(
    (link) => link.provider === CardProviderIds.Immersve,
  );
  return (
    latestByUpdatedAt(immersve.filter((link) => link.status === 'active')) ??
    latestByUpdatedAt(
      immersve.filter((link) => link.status === 'onboarding'),
    ) ??
    latestByUpdatedAt(
      open.filter((link) => link.provider === CardProviderIds.Baanx),
    )
  );
};
