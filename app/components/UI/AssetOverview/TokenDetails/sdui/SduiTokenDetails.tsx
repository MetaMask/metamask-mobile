import React, { useMemo } from 'react';
import type { Spec } from '@json-render/core';
import {
  ActionProvider,
  Renderer,
  StateProvider,
  VisibilityProvider,
} from '@json-render/react-native';
import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import ClipboardManager from '../../../../../core/ClipboardManager';
import { tokenDetailsRegistry } from './registry';

import { useTokenDetailsSduiSpec } from './useTokenDetailsSduiSpec';

interface SduiTokenDetailsProps {
  spec: Spec;
  onCopyAddress?: () => void;
}

const SduiTokenDetails: React.FC<SduiTokenDetailsProps> = ({
  spec,
  onCopyAddress,
}) => {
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
    }),
    [onCopyAddress],
  );

  return (
    <StateProvider initialState={{}}>
      <VisibilityProvider>
        <ActionProvider handlers={handlers}>
          <Renderer
            spec={spec}
            registry={tokenDetailsRegistry}
            includeStandard={false}
          />
        </ActionProvider>
      </VisibilityProvider>
    </StateProvider>
  );
};

interface SduiTokenDetailsContainerProps {
  assetId: string | undefined;
  vsCurrency: string;
  onCopyAddress?: () => void;
  fallback: React.ReactNode;
}

export const SduiTokenDetailsContainer: React.FC<
  SduiTokenDetailsContainerProps
> = ({ assetId, vsCurrency, onCopyAddress, fallback }) => {
  const { data: sduiSpec } = useTokenDetailsSduiSpec({
    assetId,
    vsCurrency,
    enabled: Boolean(assetId),
  });

  if (!sduiSpec) {
    return <>{fallback}</>;
  }

  return <SduiTokenDetails spec={sduiSpec} onCopyAddress={onCopyAddress} />;
};

export default SduiTokenDetails;
