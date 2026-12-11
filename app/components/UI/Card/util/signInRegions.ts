import type { Region } from '../types';

/**
 * Countries that stay on Card sign-in even when the provider turns off
 * sign-up. Existing cardholders can still log in.
 */
const CARD_SIGN_IN_ONLY_COUNTRIES: readonly string[] = ['US'];

/**
 * Countries offered on Card sign-in.
 *
 * A country is live when it is on the Immersve country list, Baanx
 * registration settings allow sign-up, or it is on the sign-in-only list.
 * The Immersve feature gate is ignored, so a country stays selectable for
 * existing cardholders when that gate is off.
 *
 * @param regions - Registration-settings countries.
 * @param immersveCountries - Country keys from `cardImmersveCountries`.
 * @returns The live countries, in the same order as `regions`.
 */
export const filterCardSignInRegions = (
  regions: Region[],
  immersveCountries: readonly string[],
): Region[] =>
  regions.filter(
    (region) =>
      immersveCountries.includes(region.key) ||
      region.canSignUp === true ||
      CARD_SIGN_IN_ONLY_COUNTRIES.includes(region.key),
  );
