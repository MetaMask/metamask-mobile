import React, { useMemo } from 'react';
import { Linking } from 'react-native';
import type { Spec } from '@json-render/core';
import {
  ActionProvider,
  Renderer,
  StateProvider,
  VisibilityProvider,
  type ComponentRegistry,
} from '@json-render/react-native';
import {
  Box,
  toast,
  ToastSeverity,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';
import ClipboardManager from '../../../core/ClipboardManager';
import { sduiPrimitivesRegistry } from './primitives.registry';

type ActionHandler = (params: Record<string, unknown>) => void | Promise<void>;

export interface SduiSurfaceProps {
  spec: Spec;
  initialState?: Record<string, unknown>;
  extraRegistry?: ComponentRegistry;
  handlers?: Record<string, ActionHandler>;
  onCopy?: () => void;
  className?: string;
  testID?: string;
}

const EMPTY_STATE: Record<string, unknown> = {};

export const SduiSurface: React.FC<SduiSurfaceProps> = ({
  spec,
  initialState = EMPTY_STATE,
  extraRegistry,
  handlers: extraHandlers,
  onCopy,
  className,
  testID,
}) => {
  const registry = useMemo(
    () =>
      extraRegistry
        ? { ...extraRegistry, ...sduiPrimitivesRegistry }
        : sduiPrimitivesRegistry,
    [extraRegistry],
  );

  const handlers = useMemo<Record<string, ActionHandler>>(
    () => ({
      copyToClipboard: async (params: Record<string, unknown>) => {
        const text = typeof params?.text === 'string' ? params.text : '';
        if (!text) {
          return;
        }
        await ClipboardManager.setString(text);
        onCopy?.();
        toast({
          title: strings(
            'account_details.token_contract_address_copied_to_clipboard',
          ),
          severity: ToastSeverity.Success,
          hasNoTimeout: false,
          showCloseButton: false,
        });
      },
      openUrl: async (params: Record<string, unknown>) => {
        const url = typeof params?.url === 'string' ? params.url : '';
        if (!url.startsWith('https://')) {
          return;
        }
        await Linking.openURL(url);
      },
      ...extraHandlers,
    }),
    [onCopy, extraHandlers],
  );

  return (
    <Box className={className} testID={testID}>
      <StateProvider initialState={initialState}>
        <VisibilityProvider>
          <ActionProvider handlers={handlers}>
            <Renderer spec={spec} registry={registry} includeStandard={false} />
          </ActionProvider>
        </VisibilityProvider>
      </StateProvider>
    </Box>
  );
};

export default SduiSurface;
