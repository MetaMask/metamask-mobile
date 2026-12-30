import React from 'react';
import { useSelector } from 'react-redux';
import { Box, FontWeight, Text } from '@metamask/design-system-react-native';
import type { PerpsProviderType } from '@metamask/perps-controller';
import PerpsProviderLogos from '../../../../UI/Perps/components/PerpsProviderLogos';
import { PROVIDER_DISPLAY_INFO } from '../../../../UI/Perps/components/PerpsProviderSelector/PerpsProviderSelector.constants';
import { strings } from '../../../../../../locales/i18n';
import { selectSelectedAccountGroupEvmInternalAccount } from '../../../../../selectors/multichainAccounts/accountTreeController';
import { ActivityDetailsSelectorsIDs } from '../../ActivityDetails.testIds';
import { ActivityDetailsStatus } from '../../components/ActivityDetailsStatus';
import {
  ActivityDetailRow,
  ActivityDetailSection,
} from '../../components/ActivityDetailsLayout';
import { ActivityDetailsAccountValue } from '../../components/ActivityDetailsAccountValue';
import { ActivityDetailsPayNetworkRow } from '../../components/ActivityDetailsPayNetworkRow';
import {
  formatPerpsTransactionDate,
  type PerpsActivityListItem,
} from './ActivityDetailsPerps.utils';

export function ActivityDetailsPerpsVenueRow({
  providerId,
}: Readonly<{
  providerId?: PerpsProviderType;
}>): React.JSX.Element | null {
  if (!providerId) {
    return null;
  }

  return (
    <ActivityDetailRow
      label={strings('perps.trade_on.label')}
      value={
        <Box className="flex-row items-center gap-2">
          <PerpsProviderLogos providerIds={[providerId]} isDecorative />
          <Text fontWeight={FontWeight.Medium}>
            {PROVIDER_DISPLAY_INFO[providerId].name}
          </Text>
        </Box>
      }
    />
  );
}

/**
 * Metadata block for a perps deposit/withdrawal.
 *
 * @param props.item - Row to render metadata for.
 * @param props.isDeposit - Whether the row is a deposit; drives the Network row,
 * see {@link ActivityDetailsPayNetworkRow}.
 * @param props.providerId - Venue that reported the ledger entry, when known.
 * @returns The status, date, venue, account and network rows.
 */
export function ActivityDetailsPerpsMetadata({
  item,
  isDeposit,
  providerId,
}: Readonly<{
  item: PerpsActivityListItem;
  isDeposit: boolean;
  providerId?: PerpsProviderType;
}>): React.JSX.Element {
  const selectedAccount = useSelector(
    selectSelectedAccountGroupEvmInternalAccount,
  );

  return (
    <ActivityDetailSection>
      <ActivityDetailRow
        label={strings('activity_details.status')}
        value={<ActivityDetailsStatus status={item.status} />}
        testID={ActivityDetailsSelectorsIDs.STATUS_ROW}
      />
      <ActivityDetailRow
        label={strings('activity_details.date')}
        value={formatPerpsTransactionDate(item.timestamp)}
        testID={ActivityDetailsSelectorsIDs.DATE_ROW}
      />
      <ActivityDetailsPerpsVenueRow providerId={providerId} />
      <ActivityDetailRow
        label={strings('activity_details.account')}
        value={
          selectedAccount?.address ? (
            <ActivityDetailsAccountValue
              address={selectedAccount.address}
              chainId={item.chainId}
            />
          ) : undefined
        }
        testID={ActivityDetailsSelectorsIDs.ACCOUNT_ROW}
      />
      <ActivityDetailsPayNetworkRow item={item} isDeposit={isDeposit} />
    </ActivityDetailSection>
  );
}
