import React, { useMemo } from 'react';
import { Linking } from 'react-native';
import type { Spec } from '@json-render/core';
import {
  ActionProvider,
  Renderer,
  StateProvider,
  VisibilityProvider,
} from '@json-render/react-native';
import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../locales/i18n';
import ClipboardManager from '../../../../../../core/ClipboardManager';
import { yourBalanceRegistry } from '../../../../AssetOverview/Balance/sdui/registry';
import type { SduiBalanceState } from '../../../../AssetOverview/Balance/sdui/SduiBalance';
import { sduiPrimitivesRegistry } from '../../../../sdui/primitives.registry';
import { useTokenOverviewSduiSpec } from './useTokenOverviewSduiSpec';

const overviewRegistry = {
  ...yourBalanceRegistry,
  ...sduiPrimitivesRegistry,
};

interface SduiOverviewSectionsProps {
  spec: Spec;
  balanceState: SduiBalanceState;
  onCopyAddress?: () => void;
}

const SduiOverviewSections: React.FC<SduiOverviewSectionsProps> = ({
  spec,
  balanceState,
  onCopyAddress,
}) => {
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

  const handlers = useMemo(
    () => ({
      copyToClipboard: async (params: Record<string, unknown>) => {
        const text = typeof params?.text === 'string' ? params.text : '';
        if (!text) {
          return;
        }
        await ClipboardManager.setString(text);
        onCopyAddress?.();
        toast({
          title: strings(
            'account_details.token_contract_address_copied_to_clipboard',
          ),
          severity: ToastSeverity.Success,
          hasNoTimeout: false,
          showCloseButton: false,
        });
      },
      openUrl: async (params: Record<string, unknown>): Promise<void> => {
        const url = typeof params?.url === 'string' ? params.url : '';
        if (!url.startsWith('https://')) {
          return;
        }
        await Linking.openURL(url);
      },
    }),
    [onCopyAddress],
  );

  return (
    <StateProvider initialState={initialState}>
      <VisibilityProvider>
        <ActionProvider handlers={handlers}>
          <Renderer
            spec={spec}
            registry={overviewRegistry}
            includeStandard={false}
          />
        </ActionProvider>
      </VisibilityProvider>
    </StateProvider>
  );
};

interface SduiOverviewSectionsContainerProps {
  assetId: string | null | undefined;
  vsCurrency: string;
  balanceState: SduiBalanceState;
  onCopyAddress?: () => void;
  fallback: React.ReactNode;
}

export const SduiOverviewSectionsContainer: React.FC<
  SduiOverviewSectionsContainerProps
> = ({ assetId, vsCurrency, balanceState, onCopyAddress, fallback }) => {
  const { data: sduiSpec } = useTokenOverviewSduiSpec({
    assetId,
    vsCurrency,
    enabled: Boolean(assetId),
  });

  if (!sduiSpec) {
    return <>{fallback}</>;
  }

  return (
    <SduiOverviewSections
      spec={sduiSpec}
      balanceState={balanceState}
      onCopyAddress={onCopyAddress}
    />
  );
};

export default SduiOverviewSections;
