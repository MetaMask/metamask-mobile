import type { VaultCompositionResponse } from '@metamask/money-account-api-data-service';
import { strings } from '../../../../../locales/i18n';

const VERSION_PATTERN = /^v\d+$/i;
type VaultCompositionComponent = VaultCompositionResponse['components'][number];

const formatProtocolName = (protocol: string): string =>
  protocol
    .split('_')
    .map((part) =>
      VERSION_PATTERN.test(part)
        ? part.toLowerCase()
        : `${part.charAt(0).toUpperCase()}${part.slice(1).toLowerCase()}`,
    )
    .join(' ');

/**
 * Returns the primary asset symbol for a vault component.
 *
 * @param component - Vault composition component from the API.
 * @returns The first asset symbol.
 */
export const getVaultCompositionPrimaryAssetSymbol = (
  component: VaultCompositionComponent,
): string => {
  const assetSymbol = component.assets[0]?.asset_symbol;
  if (!assetSymbol) {
    throw new Error(
      'Cannot format vault composition component without an asset symbol',
    );
  }

  return assetSymbol;
};

/**
 * Formats a vault component protocol for display.
 *
 * @param protocol - Vault component protocol.
 * @returns A localized or human-readable protocol name.
 */
export const formatVaultCompositionProtocolName = (
  protocol: VaultCompositionComponent['protocol'],
): string =>
  protocol === 'liquidity_buffer'
    ? strings('money.earnings.cash_reserve')
    : formatProtocolName(protocol);

/**
 * Formats a vault component protocol and first asset for display.
 *
 * @param component - Vault composition component from the API.
 * @returns A protocol-and-asset label separated by a middle dot.
 */
export const formatVaultCompositionLabel = (
  component: VaultCompositionComponent,
): string =>
  `${formatVaultCompositionProtocolName(component.protocol)} · ${getVaultCompositionPrimaryAssetSymbol(component)}`;
