import React, { useMemo } from 'react';
import { Linking } from 'react-native';
import type { Spec } from '@json-render/core';
import {
  ActionProvider,
  Renderer,
  StateProvider,
  VisibilityProvider,
} from '@json-render/react-native';
import { Box } from '@metamask/design-system-react-native';
import ClipboardManager from '../../../../../../../core/ClipboardManager';
import { sduiPrimitivesRegistry } from '../../../../../sdui/primitives.registry';
import { SecurityTabSelectors } from '../SecurityTab.testIds';
import type { SecurityRowKey } from '../SecurityTab.types';
import { useTokenSecuritySduiSpec } from './useTokenSecuritySduiSpec';

interface SduiSecurityTabProps {
  spec: Spec;
  onExplain: (rowKey: SecurityRowKey) => void;
  onOpenContractDetails: () => void;
  onExplainAttribution: () => void;
}

const SduiSecurityTab: React.FC<SduiSecurityTabProps> = ({
  spec,
  onExplain,
  onOpenContractDetails,
  onExplainAttribution,
}) => {
  const handlers = useMemo(
    () => ({
      explainRow: (params: Record<string, unknown>) => {
        if (typeof params?.rowKey === 'string') {
          onExplain(params.rowKey as SecurityRowKey);
        }
      },
      openContractDetails: () => {
        onOpenContractDetails();
      },
      explainAttribution: () => {
        onExplainAttribution();
      },
      copyToClipboard: async (
        params: Record<string, unknown>,
      ): Promise<void> => {
        const text = typeof params?.text === 'string' ? params.text : '';
        if (!text) {
          return;
        }
        await ClipboardManager.setString(text);
      },
      openUrl: async (params: Record<string, unknown>): Promise<void> => {
        const url = typeof params?.url === 'string' ? params.url : '';
        if (!url.startsWith('https://')) {
          return;
        }
        await Linking.openURL(url);
      },
    }),
    [onExplain, onOpenContractDetails, onExplainAttribution],
  );

  return (
    <Box className="px-4 pb-6 pt-4" testID={SecurityTabSelectors.TAB}>
      <StateProvider initialState={{}}>
        <VisibilityProvider>
          <ActionProvider handlers={handlers}>
            <Renderer
              spec={spec}
              registry={sduiPrimitivesRegistry}
              includeStandard={false}
            />
          </ActionProvider>
        </VisibilityProvider>
      </StateProvider>
    </Box>
  );
};

interface SduiSecurityTabContainerProps {
  assetId: string | null | undefined;
  onExplain: (rowKey: SecurityRowKey) => void;
  onOpenContractDetails: () => void;
  onExplainAttribution: () => void;
  fallback: React.ReactNode;
}

export const SduiSecurityTabContainer: React.FC<
  SduiSecurityTabContainerProps
> = ({
  assetId,
  onExplain,
  onOpenContractDetails,
  onExplainAttribution,
  fallback,
}) => {
  const { data: sduiSpec } = useTokenSecuritySduiSpec({
    assetId,
    enabled: Boolean(assetId),
  });

  if (!sduiSpec) {
    return <>{fallback}</>;
  }

  return (
    <SduiSecurityTab
      spec={sduiSpec}
      onExplain={onExplain}
      onOpenContractDetails={onOpenContractDetails}
      onExplainAttribution={onExplainAttribution}
    />
  );
};

export default SduiSecurityTab;
