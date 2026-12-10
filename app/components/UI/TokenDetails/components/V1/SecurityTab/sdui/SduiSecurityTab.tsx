import React, { useMemo } from 'react';
import type { Spec } from '@json-render/core';
import {
  ActionProvider,
  Renderer,
  StateProvider,
  VisibilityProvider,
} from '@json-render/react-native';
import type { SecurityRowKey } from '../SecurityTab.types';
import { tokenSecurityRegistry } from './registry';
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
    }),
    [onExplain, onOpenContractDetails, onExplainAttribution],
  );

  return (
    <StateProvider initialState={{}}>
      <VisibilityProvider>
        <ActionProvider handlers={handlers}>
          <Renderer
            spec={spec}
            registry={tokenSecurityRegistry}
            includeStandard={false}
          />
        </ActionProvider>
      </VisibilityProvider>
    </StateProvider>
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
