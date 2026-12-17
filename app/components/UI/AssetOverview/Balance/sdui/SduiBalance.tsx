import React, { useMemo } from 'react';
import type { Spec } from '@json-render/core';
import {
  ActionProvider,
  Renderer,
  StateProvider,
  VisibilityProvider,
} from '@json-render/react-native';
import type { TextColor } from '../../../../../component-library/components/Texts/Text';
import type { TokenI } from '../../../Tokens/types';
import { yourBalanceRegistry } from './registry';
import { useYourBalanceSduiSpec } from './useYourBalanceSduiSpec';

export interface SduiBalanceState {
  asset?: TokenI;
  tokenName: string;
  mainBalance: string;
  secondaryBalance?: string;
  priceChange?: string;
  priceChangeColor?: TextColor;
  privacyMode: boolean;
  hideTitleHeading?: boolean;
}

interface SduiBalanceProps {
  spec: Spec;
  balanceState: SduiBalanceState;
}

const SduiBalance: React.FC<SduiBalanceProps> = ({ spec, balanceState }) => {
  const initialState = useMemo(
    () => ({
      asset: balanceState.asset,
      tokenName: balanceState.tokenName,
      mainBalance: balanceState.mainBalance,
      secondaryBalance: balanceState.secondaryBalance ?? '',
      priceChange: balanceState.priceChange ?? '',
      priceChangeColor: balanceState.priceChangeColor,
      privacyMode: balanceState.privacyMode,
      hideTitleHeading: Boolean(balanceState.hideTitleHeading),
    }),
    [balanceState],
  );

  return (
    <StateProvider initialState={initialState}>
      <VisibilityProvider>
        <ActionProvider handlers={{}}>
          <Renderer
            spec={spec}
            registry={yourBalanceRegistry}
            includeStandard={false}
          />
        </ActionProvider>
      </VisibilityProvider>
    </StateProvider>
  );
};

interface SduiBalanceContainerProps {
  assetId: string | undefined;
  balanceState: SduiBalanceState;
  fallback: React.ReactNode;
}

export const SduiBalanceContainer: React.FC<SduiBalanceContainerProps> = ({
  assetId,
  balanceState,
  fallback,
}) => {
  const { data: sduiSpec } = useYourBalanceSduiSpec({
    assetId,
    enabled: Boolean(assetId),
  });

  if (!sduiSpec) {
    return <>{fallback}</>;
  }

  return <SduiBalance spec={sduiSpec} balanceState={balanceState} />;
};

export default SduiBalance;
