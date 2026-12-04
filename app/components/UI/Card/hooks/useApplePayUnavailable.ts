import { useSelector } from 'react-redux';
import { selectCardSelectedCountry } from '../../../../selectors/cardController';
import { selectCardApplePayUnavailableCountries } from '../../../../selectors/featureFlagController/card';
import { selectApplePayUnavailablePreview } from '../../../../core/redux/slices/card';

/**
 * True when Apple Pay is not available for this user's Card region.
 *
 * Apple Pay is not offered in every Card market, so screens gate the
 * Apple Pay-only entry points and the wallet copy on this. Resolution is the
 * remote `cardApplePayUnavailableCountries` list matched against the card
 * country the user selected, or the developer-options preview that forces
 * the unavailable state for design review.
 *
 * Without a selected card country the hook keeps Apple Pay available, so
 * screens reached before a country is picked are unchanged.
 */
export function useApplePayUnavailable(): boolean {
  const unavailableCountries = useSelector(
    selectCardApplePayUnavailableCountries,
  );
  const selectedCountry = useSelector(selectCardSelectedCountry);
  const isPreview = useSelector(selectApplePayUnavailablePreview);

  return (
    Boolean(isPreview) ||
    (selectedCountry != null &&
      unavailableCountries.includes(selectedCountry.toUpperCase()))
  );
}
