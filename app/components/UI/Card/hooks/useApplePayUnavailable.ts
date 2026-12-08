import { useSelector } from 'react-redux';
import { selectCardSelectedCountry } from '../../../../selectors/cardController';
import { selectCardApplePayUnavailableCountries } from '../../../../selectors/featureFlagController/card';

/**
 * True when Apple Pay is not available for this user's Card region.
 *
 * Apple Pay is not offered in every Card market, so screens gate the
 * Apple Pay-only entry points and the wallet copy on this. Resolution is the
 * remote `cardApplePayUnavailableCountries` list matched against the country
 * wallet provisioning itself resolves against — `walletProvisioning.countryCode`
 * (Immersve `regionCode`, Baanx residence). Screens that hold Card Home data
 * pass that country so the gate cannot disagree with the provisioning flag
 * when the two country signals differ.
 *
 * When no provisioning country is known — `walletProvisioning` is absent, or
 * the screen runs before a card exists (ChooseYourCard) — the hook falls back
 * to the card country the user selected.
 *
 * Without any known country the hook keeps Apple Pay available, so screens
 * reached before a country is picked are unchanged.
 */
export function useApplePayUnavailable(
  provisioningCountry?: string | null,
): boolean {
  const unavailableCountries = useSelector(
    selectCardApplePayUnavailableCountries,
  );
  const selectedCountry = useSelector(selectCardSelectedCountry);

  const country =
    provisioningCountry != null && provisioningCountry.length > 0
      ? provisioningCountry
      : selectedCountry;

  return (
    country != null && unavailableCountries.includes(country.toUpperCase())
  );
}
