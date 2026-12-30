import type { CaipChainId } from '@metamask/utils';
import type { Hex } from '@metamask/byte-utils';
import Engine from '../../../../core/Engine';
import Logger from '../../../../util/Logger';
import { store } from '../../../../store';
import { getTokensControllerAllTokens } from '../../../../selectors/assets/assets-migration';
import { selectSelectedInternalAccountByScope } from '../../../../selectors/multichainAccounts/accounts';
import { toAssetId } from '../../Bridge/hooks/useAssetMetadata/utils';
import { safeToChecksumAddress } from '../../../../util/address';
import { toEvmCaipChainId } from '@metamask/multichain-network-controller';
import type { CardFundingToken } from '../types';
import { safeFormatChainIdToHex } from './safeFormatChainIdToHex';
import { isEvmChain } from '../constants';

export async function ensureCardFundingTokensImported(
  tokens: (CardFundingToken | null | undefined)[],
  ensureNetworkExists: (caipChainId: string) => Promise<string>,
): Promise<void> {
  const seen = new Set<string>();

  for (const token of tokens) {
    if (
      !token?.address ||
      token.decimals == null ||
      !token.symbol ||
      !token.caipChainId ||
      !isEvmChain(token.caipChainId)
    ) {
      continue;
    }

    const hexChainId = safeFormatChainIdToHex(token.caipChainId) as Hex;
    const dedupeKey = `${hexChainId}-${token.address.toLowerCase()}`;
    if (seen.has(dedupeKey)) {
      continue;
    }
    seen.add(dedupeKey);

    const allTokens = getTokensControllerAllTokens(store.getState());
    const accountTokens = Object.values(allTokens?.[hexChainId] ?? {}).flat();
    const alreadyTracked = accountTokens.some(
      (t) => t.address?.toLowerCase() === token.address?.toLowerCase(),
    );
    if (alreadyTracked) {
      continue;
    }

    try {
      await ensureNetworkExists(token.caipChainId);

      // Vault shares sit in the Money Account, not in this wallet. Importing
      // them would list the raw vault token next to the user's own assets.
      if (token.isMoneyAccountEntry) {
        continue;
      }

      const selectedAccount = selectSelectedInternalAccountByScope(
        store.getState(),
      )(token.caipChainId as CaipChainId);

      if (!selectedAccount?.id) {
        continue;
      }

      // toAssetId embeds the address verbatim and AssetsController stores
      // normalized (checksummed) ids, so the CAIP id built here must be
      // checksummed too or it won't match ids built by other call sites.
      const checksummedAddress =
        safeToChecksumAddress(token.address) ?? token.address;
      const caipChainId = toEvmCaipChainId(hexChainId);
      const caipAssetType = toAssetId(checksummedAddress, caipChainId);

      if (!caipAssetType) {
        continue;
      }

      await Engine.context.AssetsController.addCustomAsset(
        selectedAccount.id,
        caipAssetType,
        {
          address: checksummedAddress,
          decimals: token.decimals,
          name: token.name ?? token.symbol,
          symbol: token.symbol,
          chainId: hexChainId,
        },
      );
    } catch (error) {
      Logger.error(error as Error, {
        tags: { feature: 'card' },
        context: {
          name: 'ensureCardFundingTokensImported',
          data: { chainId: hexChainId, address: token.address },
        },
      });
    }
  }
}
