import React from 'react';
import { TabEmptyState } from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';

interface Props {
  onRetry: () => Promise<unknown>;
}

export function ErrorState({ onRetry }: Props) {
  return (
    <TabEmptyState
      description={strings('collectibles.packs.load_error')}
      actionButtonText={strings('collectibles.retry')}
      onAction={() => {
        onRetry().catch(() => undefined);
      }}
      className="px-6 py-10"
    />
  );
}
