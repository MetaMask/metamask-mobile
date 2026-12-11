import type { PerpsProviderType } from '@metamask/perps-controller';
import { PROVIDER_CONFIG } from '../constants/perpsConfig';

/**
 * Venue shown on the default-exchange row and preselected in its sheet. An
 * automatic persistence of Hyperliquid is not a user choice, so the row stays
 * on Hyperliquid until the user saves one.
 *
 * @param defaultProvider - Saved routing default, if the controller has one.
 * @param hasExplicitSelection - True after `setDefaultProvider` saved a choice.
 * @returns The venue the settings row and sheet should preselect.
 */
export function displayedDefaultExchange(
  defaultProvider: PerpsProviderType | null,
  hasExplicitSelection: boolean,
): PerpsProviderType {
  if (!hasExplicitSelection || !defaultProvider) {
    return PROVIDER_CONFIG.DefaultProvider;
  }
  return defaultProvider;
}
