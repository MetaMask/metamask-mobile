import React from 'react';
import { useSelector } from 'react-redux';
import type { PerpsProviderType } from '@metamask/perps-controller';
import { strings } from '../../../../../../locales/i18n';
import { selectSelectedAccountGroupEvmInternalAccount } from '../../../../../selectors/multichainAccounts/accountTreeController';
import { ActivityDetailsSelectorsIDs } from '../../ActivityDetails.testIds';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): reuse Perps explorer hook until shared perps utilities are extracted.
import { usePerpsBlockExplorerUrl } from '../../../../UI/Perps/hooks';
import { ActivityDetailsWebviewButton } from '../../components/ActivityDetailsFooter';
import { useActivityBlockExplorer } from '../../hooks/useActivityBlockExplorer';

export function ActivityDetailsPerpsExplorerButton({
  providerId,
  transactionTarget,
}: Readonly<{
  providerId?: PerpsProviderType;
  transactionTarget?: { chainId: string; hash: string };
}>): React.JSX.Element {
  const selectedAccount = useSelector(
    selectSelectedAccountGroupEvmInternalAccount,
  );
  const { getExplorerUrl } = usePerpsBlockExplorerUrl();
  const directLink = useActivityBlockExplorer(
    transactionTarget?.chainId,
    transactionTarget?.hash,
  );
  const explorerUrl =
    directLink?.url ??
    (selectedAccount?.address && (!transactionTarget || providerId)
      ? (getExplorerUrl(selectedAccount.address, providerId) ?? undefined)
      : undefined);

  return (
    <ActivityDetailsWebviewButton
      label={strings('activity_details.view_on_block_explorer')}
      testID={ActivityDetailsSelectorsIDs.BLOCK_EXPLORER_BUTTON}
      title={directLink?.title}
      url={explorerUrl}
    />
  );
}
