import React, { useState } from 'react';
import { fireEvent } from '@testing-library/react-native';
import type { ExchangeAccountStatusState } from '@metamask/perps-controller';
import { TransactionType } from '@metamask/transaction-controller';

import I18n, { strings } from '../../../../../../../locales/i18n';
import { backgroundState } from '../../../../../../util/test/initial-root-state';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import { PerpsWithdrawFromSelectorsIDs } from '../../../ConfirmationView.testIds';
import { useTransactionMetadataRequest } from '../../../hooks/transactions/useTransactionMetadataRequest';
import {
  DEFAULT_PERPS_WITHDRAW_SOURCE,
  PerpsWithdrawFromRow,
  type PerpsWithdrawSource,
} from './perps-withdraw-from-row';

/**
 * Unit coverage, not a component-view test. The row is local UI on the
 * withdraw confirmation: choosing a source does not write Redux, call a
 * controller, or navigate. A view test would have to boot the pay-quote
 * confirmation screen for behavior this component does not own.
 */

jest.mock('react-native-device-info', () => ({
  getVersion: () => '99.0.0',
}));

jest.mock('../../../hooks/transactions/useTransactionMetadataRequest');
const mockUsePerpsLiveAccount = jest.fn();
jest.mock('../../../../../UI/Perps/hooks/stream/usePerpsLiveAccount', () => ({
  usePerpsLiveAccount: () => mockUsePerpsLiveAccount(),
}));

const mockUseTransactionMetadataRequest = jest.mocked(
  useTransactionMetadataRequest,
);

const ORIGINAL_PROVIDER_ENV = process.env.MM_PERPS_LIGHTER_PROVIDER_ENABLED;
const ORIGINAL_LOCALE = I18n.locale;
const UNAVAILABLE_LIGHTER_STATUS: { lighter: ExchangeAccountStatusState } = {
  lighter: {
    accountAddress: '0xabc',
    error: 'PROVIDER_NOT_FOUND',
    status: 'error',
  },
};

function ControlledRow() {
  const [source, setSource] = useState<PerpsWithdrawSource>(
    DEFAULT_PERPS_WITHDRAW_SOURCE,
  );
  return <PerpsWithdrawFromRow source={source} onSourceChange={setSource} />;
}

function renderRow(
  remoteEnabled: boolean | undefined = true,
  transactionType: TransactionType = TransactionType.perpsWithdraw,
  perpsBalances: Record<
    string,
    { lastUpdated: number; totalBalance: string; unrealizedPnl: string }
  > = {
    lighter: {
      totalBalance: '12.349',
      unrealizedPnl: '0',
      lastUpdated: 1,
    },
  },
  exchangeAccountStatuses: { lighter?: ExchangeAccountStatusState } = {},
) {
  mockUseTransactionMetadataRequest.mockReturnValue({
    id: 'tx-1',
    type: transactionType,
  } as never);

  const remoteFeatureFlags = {
    ...backgroundState.RemoteFeatureFlagController.remoteFeatureFlags,
    ...(remoteEnabled === undefined
      ? {}
      : {
          perpsLighterProviderEnabled: {
            enabled: remoteEnabled,
            minimumVersion: '0.0.0',
          },
        }),
  };

  return renderWithProvider(<ControlledRow />, {
    state: {
      engine: {
        backgroundState: {
          ...backgroundState,
          PerpsController: {
            ...backgroundState.PerpsController,
            exchangeAccountStatuses,
            perpsBalances,
          },
          RemoteFeatureFlagController: {
            ...backgroundState.RemoteFeatureFlagController,
            remoteFeatureFlags,
          },
        },
      },
    },
  });
}

describe('PerpsWithdrawFromRow', () => {
  beforeEach(() => {
    process.env.MM_PERPS_LIGHTER_PROVIDER_ENABLED = 'true';
    mockUsePerpsLiveAccount.mockReturnValue({
      account: { totalBalance: '50.389' },
      isInitialLoading: false,
    });
  });

  afterEach(() => {
    process.env.MM_PERPS_LIGHTER_PROVIDER_ENABLED = ORIGINAL_PROVIDER_ENV;
    I18n.locale = ORIGINAL_LOCALE;
  });

  it('formats the sheet option balances with the app locale fiat formatter', () => {
    I18n.locale = 'de-DE';

    const { getByTestId, getByText } = renderRow();

    fireEvent.press(getByTestId(PerpsWithdrawFromSelectorsIDs.ROW));

    expect(
      getByText(
        strings('confirm.perps_withdraw_from.available', {
          amount: '$50,38',
        }),
      ),
    ).toBeOnTheScreen();
    expect(
      getByText(
        strings('confirm.perps_withdraw_from.available', {
          amount: '$12,34',
        }),
      ),
    ).toBeOnTheScreen();
  });

  it('does not show a balance on the From row', () => {
    I18n.locale = 'de-DE';

    const { getByLabelText, queryByText } = renderRow();

    expect(queryByText('($50,38)', { includeHiddenElements: true })).toBeNull();
    expect(
      getByLabelText(
        `${strings('confirm.label.from')}, ${strings(
          'confirm.perps_withdraw_from.hyperliquid',
        )}`,
      ),
    ).toBeOnTheScreen();
  });

  it('selects Lighter in the sheet and updates the row label without showing a balance', () => {
    const {
      getByLabelText,
      getByTestId,
      getByText,
      queryByTestId,
      queryByText,
    } = renderRow();

    expect(getByText(strings('confirm.label.from'))).toBeOnTheScreen();
    expect(
      getByLabelText(
        `${strings('confirm.label.from')}, ${strings(
          'confirm.perps_withdraw_from.hyperliquid',
        )}`,
      ),
    ).toBeOnTheScreen();
    expect(
      getByText(strings('confirm.perps_withdraw_from.hyperliquid')),
    ).toBeOnTheScreen();
    expect(queryByText('($50.38)', { includeHiddenElements: true })).toBeNull();

    fireEvent.press(getByTestId(PerpsWithdrawFromSelectorsIDs.ROW));

    expect(getByTestId(PerpsWithdrawFromSelectorsIDs.SHEET)).toBeOnTheScreen();
    expect(
      getByText(strings('confirm.perps_withdraw_from.section')),
    ).toBeOnTheScreen();
    expect(
      getByText(strings('confirm.perps_withdraw_from.default')),
    ).toBeOnTheScreen();
    expect(
      getByText(
        strings('confirm.perps_withdraw_from.available', {
          amount: '$50.38',
        }),
      ),
    ).toBeOnTheScreen();
    expect(
      getByText(
        strings('confirm.perps_withdraw_from.available', {
          amount: '$12.34',
        }),
      ),
    ).toBeOnTheScreen();

    fireEvent.press(
      getByTestId(`${PerpsWithdrawFromSelectorsIDs.OPTION}-lighter`),
    );

    expect(queryByTestId(PerpsWithdrawFromSelectorsIDs.SHEET)).toBeNull();
    expect(
      getByText(strings('confirm.perps_withdraw_from.lighter')),
    ).toBeOnTheScreen();
    expect(queryByText('($12.34)', { includeHiddenElements: true })).toBeNull();
    expect(
      getByLabelText(
        `${strings('confirm.label.from')}, ${strings(
          'confirm.perps_withdraw_from.lighter',
        )}`,
      ),
    ).toBeOnTheScreen();
  });

  it('renders nothing when the provider env is off', () => {
    process.env.MM_PERPS_LIGHTER_PROVIDER_ENABLED = 'false';

    const { queryByTestId } = renderRow();

    expect(queryByTestId(PerpsWithdrawFromSelectorsIDs.ROW)).toBeNull();
  });

  it('renders nothing when the provider feature flag is off', () => {
    const { queryByTestId } = renderRow(false);

    expect(queryByTestId(PerpsWithdrawFromSelectorsIDs.ROW)).toBeNull();
  });

  it('stays on screen after the withdraw type switches to Lighter without showing a balance', () => {
    const { getByTestId, queryByText } = renderRow(
      true,
      TransactionType.perpsLighterWithdraw,
    );

    expect(getByTestId(PerpsWithdrawFromSelectorsIDs.ROW)).toBeOnTheScreen();
    expect(queryByText('($50.38)', { includeHiddenElements: true })).toBeNull();
    expect(queryByText('($12.34)', { includeHiddenElements: true })).toBeNull();
  });

  it('renders nothing when the transaction is not a perps withdraw', () => {
    const { queryByTestId } = renderRow(true, TransactionType.perpsDeposit);

    expect(queryByTestId(PerpsWithdrawFromSelectorsIDs.ROW)).toBeNull();
  });

  it('renders nothing on a money account withdraw without PerpsStreamProvider', () => {
    const { usePerpsLiveAccount } = jest.requireActual(
      '../../../../../UI/Perps/hooks/stream/usePerpsLiveAccount',
    );
    mockUsePerpsLiveAccount.mockImplementation(usePerpsLiveAccount);

    const { queryByTestId } = renderRow(
      true,
      TransactionType.moneyAccountWithdraw,
    );

    expect(queryByTestId(PerpsWithdrawFromSelectorsIDs.ROW)).toBeNull();
  });

  it('shows Unavailable in the Lighter sheet option when the Lighter balance is unavailable', () => {
    const { getByTestId, getByText } = renderRow(
      true,
      TransactionType.perpsLighterWithdraw,
      {},
      UNAVAILABLE_LIGHTER_STATUS,
    );

    fireEvent.press(getByTestId(PerpsWithdrawFromSelectorsIDs.ROW));

    expect(getByText(strings('transactions.unavailable'))).toBeOnTheScreen();
  });

  it('shows only the Lighter label on the From row after selecting an unavailable Lighter source', () => {
    const { getByLabelText, getByTestId } = renderRow(
      true,
      TransactionType.perpsLighterWithdraw,
      {},
      UNAVAILABLE_LIGHTER_STATUS,
    );
    fireEvent.press(getByTestId(PerpsWithdrawFromSelectorsIDs.ROW));

    fireEvent.press(
      getByTestId(`${PerpsWithdrawFromSelectorsIDs.OPTION}-lighter`),
    );

    expect(
      getByLabelText(
        `${strings('confirm.label.from')}, ${strings(
          'confirm.perps_withdraw_from.lighter',
        )}`,
      ),
    ).toBeOnTheScreen();
  });
});
