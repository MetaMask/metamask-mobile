import React from 'react';
import type { AvatarTokenSize } from '@metamask/design-system-react-native';
import { getNativeTokenAddress } from '@metamask/assets-controllers';
import { toHex } from '@metamask/controller-utils';
import { KnownCaipNamespace, parseCaipAssetType } from '@metamask/utils';
import type { Asset } from '@metamask/assets-controller';
import QuickBuyTokenIcon from '../QuickBuy/components/QuickBuyTokenIcon';

export function TokenIconAdapter({
  token,
  size,
}: {
  token: Asset;
  size?: AvatarTokenSize;
}) {
  const { id, metadata } = token;
  const { chain, chainId, assetNamespace, assetReference } =
    parseCaipAssetType(id);

  if (chain.namespace !== KnownCaipNamespace.Eip155) {
    return (
      <QuickBuyTokenIcon
        token={{ ...metadata, address: id, chainId }}
        size={size}
      />
    );
  }

  const hexChainId = toHex(chain.reference);
  const native =
    metadata.type === 'native' ||
    assetNamespace === 'slip44' ||
    assetNamespace === 'native';
  const address = native ? getNativeTokenAddress(hexChainId) : assetReference;

  return (
    <QuickBuyTokenIcon
      token={{ ...metadata, address, chainId: hexChainId }}
      size={size}
    />
  );
}
