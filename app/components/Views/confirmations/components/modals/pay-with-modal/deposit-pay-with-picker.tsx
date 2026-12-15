import React, { useEffect, useMemo, useRef, useState } from 'react';
import { isStrictHexString, type CaipAssetType } from '@metamask/utils';
import { useNetworkTier } from '../../../../../../hooks/useNetworkTier';
import { getHardwareTier } from '../../../../../../util/deviceCapability';
import { PayWithModal } from '../../../../../UI/PayWith/PayWithModal';
import type { SheetRef } from '../../../../../UI/Collectibles/components/Sheet';
import { useSendTokens } from '../../../hooks/send/useSendTokens';
import {
  isHighlightedItemInAssetList,
  isHighlightedItemOutsideAssetList,
  type AssetType,
  type TokenListItem,
} from '../../../types/token';
import { isSameAssetId } from '../../../../../../util/transactions/payment-token';

interface Props {
  title: string;
  fullPicker: React.ReactElement;
  filterTokens: (tokens: AssetType[]) => TokenListItem[];
  getAssetId: (token: AssetType) => CaipAssetType;
  selectedAssetId?: CaipAssetType;
  onCancel: () => void;
  onSelect: (token: AssetType) => void;
}

export function DepositPayWithPicker({
  title,
  fullPicker,
  filterTokens,
  getAssetId,
  selectedAssetId,
  onCancel,
  onSelect,
}: Props) {
  const sheet = useRef<SheetRef>(null);
  const selection = useRef<AssetType | undefined>(undefined);
  const tokens = useSendTokens({ includeNoBalance: true });
  const hardwareTier = getHardwareTier();
  const networkTier = useNetworkTier();
  const items = useMemo(() => filterTokens(tokens), [filterTokens, tokens]);
  const entries = useMemo(
    () =>
      items.flatMap((token) => {
        if (
          isHighlightedItemInAssetList(token) ||
          isHighlightedItemOutsideAssetList(token) ||
          !isStrictHexString(token.chainId)
        ) {
          return [];
        }

        return [
          {
            token,
            option: {
              id: getAssetId(token),
              address: token.address,
              chainId: token.chainId,
              decimals: token.decimals,
              image: token.image,
              name: token.name,
              symbol: token.symbol,
              balance: token.balance,
              tokenFiatAmount: token.balanceInSelectedCurrencyAmount,
              disabled: token.disabled,
              disabledMessage: token.disabledMessage,
            },
          },
        ];
      }),
    [getAssetId, items],
  );

  // Keep the picker stable for this visit even if balances refresh.
  const [showSharedPicker] = useState(() => {
    const limit =
      hardwareTier === 'LOW' || networkTier === 'SLOW_CELLULAR' ? 4 : 8;
    return (
      networkTier !== 'NONE' &&
      entries.length > 0 &&
      entries.length <= limit &&
      entries.length === items.length &&
      entries.every(
        ({ option }) => option.chainId === entries[0].option.chainId,
      )
    );
  });

  useEffect(() => {
    if (showSharedPicker) {
      sheet.current?.present();
    }
  }, [showSharedPicker]);

  if (!showSharedPicker) {
    return fullPicker;
  }

  const selectedOption = entries.find(({ option }) =>
    isSameAssetId(option.id, selectedAssetId),
  )?.option;

  return (
    <PayWithModal
      ref={sheet}
      title={title}
      options={entries.map(({ option }) => option)}
      selectedOptionId={selectedOption?.id ?? null}
      onSelect={(id) => {
        selection.current = entries.find(
          ({ option }) => option.id === id,
        )?.token;
      }}
      onDismiss={() => {
        const token = selection.current;
        selection.current = undefined;
        if (token) {
          onSelect(token);
        } else {
          onCancel();
        }
      }}
    />
  );
}
