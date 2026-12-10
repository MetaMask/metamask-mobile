import React, { useState } from 'react';
import { act, fireEvent } from '@testing-library/react-native';
import { TransactionType } from '@metamask/transaction-controller';

import I18n, { strings } from '../../../../../../../locales/i18n';
import { backgroundState } from '../../../../../../util/test/initial-root-state';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import { ConfirmationFirstFrameProvider } from '../../../context/confirmation-first-frame-context';
import { PerpsReceiveToSelectorsIDs } from '../../../ConfirmationView.testIds';
import { useTransactionMetadataRequest } from '../../../hooks/transactions/useTransactionMetadataRequest';
import {
  DEFAULT_PERPS_RECEIVE_DESTINATION,
  PerpsReceiveToRow,
  type PerpsReceiveDestination,
} from './perps-receive-to-row';

/**
 * Unit coverage, not a component-view test. The row is local UI on the deposit
 * confirmation: choosing a destination does not write Redux, call a controller,
 * or navigate. A view test would have to boot the pay-quote confirmation screen
 * for behavior this component does not own.
 */

jest.mock('react-native-device-info', () => ({
  getVersion: () => '99.0.0',
}));

jest.mock('../../../hooks/transactions/useTransactionMetadataRequest');
const mockUseLighterAccountState = jest.fn();
jest.mock('../../../hooks/pay/useLighterAccountState', () => ({
  useLighterAccountState: (options: unknown) =>
    mockUseLighterAccountState(options),
}));
const mockUsePerpsLiveAccount = jest.fn();
jest.mock('../../../../../UI/Perps/hooks/stream/usePerpsLiveAccount', () => ({
  usePerpsLiveAccount: () => mockUsePerpsLiveAccount(),
}));

const mockUseTransactionMetadataRequest = jest.mocked(
  useTransactionMetadataRequest,
);

const HOST_VIEW_TYPE: string = 'View';
const ORIGINAL_PROVIDER_ENV = process.env.MM_PERPS_LIGHTER_PROVIDER_ENABLED;
const ORIGINAL_LOCALE = I18n.locale;

type TestNode = ReturnType<ReturnType<typeof renderRow>['getByText']>;

function findParentView(node: TestNode | null): TestNode | null {
  let current = node?.parent ?? null;
  while (current && current.type !== HOST_VIEW_TYPE) {
    current = current.parent;
  }
  return current;
}

function findChildView(
  node: TestNode | string | undefined,
): TestNode | undefined {
  if (!node || typeof node === 'string') {
    return undefined;
  }
  if (node.type === HOST_VIEW_TYPE) {
    return node;
  }
  return node.children
    .map((child) => findChildView(child))
    .find((view): view is TestNode => view !== undefined);
}

function ControlledRow({
  initialDestination = DEFAULT_PERPS_RECEIVE_DESTINATION,
}: {
  initialDestination?: PerpsReceiveDestination;
}) {
  const [destination, setDestination] =
    useState<PerpsReceiveDestination>(initialDestination);
  return (
    <PerpsReceiveToRow
      destination={destination}
      onDestinationChange={setDestination}
    />
  );
}

function renderRow(
  remoteEnabled: boolean | undefined = true,
  transactionType: TransactionType = TransactionType.perpsDeposit,
  initialDestination: PerpsReceiveDestination = DEFAULT_PERPS_RECEIVE_DESTINATION,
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

  return renderWithProvider(
    <ControlledRow initialDestination={initialDestination} />,
    {
      state: {
        engine: {
          backgroundState: {
            ...backgroundState,
            PerpsController: {
              ...backgroundState.PerpsController,
              perpsBalances,
            },
            RemoteFeatureFlagController: {
              ...backgroundState.RemoteFeatureFlagController,
              remoteFeatureFlags,
            },
          },
        },
      },
    },
  );
}

describe('PerpsReceiveToRow', () => {
  beforeEach(() => {
    process.env.MM_PERPS_LIGHTER_PROVIDER_ENABLED = 'true';
    mockUseLighterAccountState.mockReturnValue({
      accountState: undefined,
      error: undefined,
      status: 'idle',
    });
    mockUsePerpsLiveAccount.mockReturnValue({
      account: { totalBalance: '50.389' },
      isInitialLoading: false,
    });
  });

  afterEach(() => {
    process.env.MM_PERPS_LIGHTER_PROVIDER_ENABLED = ORIGINAL_PROVIDER_ENV;
    I18n.locale = ORIGINAL_LOCALE;
  });

  it('formats the balance with the app locale fiat formatter', () => {
    I18n.locale = 'de-DE';

    const { getByLabelText, getByText } = renderRow(
      true,
      TransactionType.perpsDeposit,
      'hyperliquid',
    );

    expect(
      getByText('($50,38)', { includeHiddenElements: true }),
    ).toBeOnTheScreen();
    expect(
      getByLabelText(
        `${strings('confirm.label.to')}, ${strings(
          'confirm.perps_receive_to.hyperliquid',
        )}, $50,38`,
      ),
    ).toBeOnTheScreen();
  });

  it('selects Lighter in the sheet and updates the row label only', () => {
    const { getByLabelText, getByTestId, getByText, queryByTestId } =
      renderRow();

    expect(getByText(strings('confirm.label.to'))).toBeOnTheScreen();
    expect(
      getByLabelText(
        `${strings('confirm.label.to')}, ${strings(
          'confirm.perps_receive_to.hyperliquid',
        )}, $50.38`,
      ),
    ).toBeOnTheScreen();
    expect(
      getByText(strings('confirm.perps_receive_to.hyperliquid')),
    ).toBeOnTheScreen();
    // The visual balance line is accessibility-hidden so VoiceOver does not repeat it.
    expect(
      getByText('($50.38)', { includeHiddenElements: true }),
    ).toBeOnTheScreen();

    fireEvent.press(getByTestId(PerpsReceiveToSelectorsIDs.ROW));

    expect(getByTestId(PerpsReceiveToSelectorsIDs.SHEET)).toBeOnTheScreen();
    expect(
      getByText(strings('confirm.perps_receive_to.section')),
    ).toBeOnTheScreen();
    expect(
      getByText(strings('confirm.perps_receive_to.default')),
    ).toBeOnTheScreen();
    expect(
      getByText(
        strings('confirm.perps_receive_to.available', { amount: '$50.38' }),
      ),
    ).toBeOnTheScreen();
    expect(
      getByText(
        strings('confirm.perps_receive_to.available', { amount: '$12.34' }),
      ),
    ).toBeOnTheScreen();

    fireEvent.press(
      getByTestId(`${PerpsReceiveToSelectorsIDs.OPTION}-lighter`),
    );

    expect(queryByTestId(PerpsReceiveToSelectorsIDs.SHEET)).toBeNull();
    expect(
      getByText(strings('confirm.perps_receive_to.lighter')),
    ).toBeOnTheScreen();
    expect(
      getByText('($12.34)', { includeHiddenElements: true }),
    ).toBeOnTheScreen();
    expect(
      getByLabelText(
        `${strings('confirm.label.to')}, ${strings(
          'confirm.perps_receive_to.lighter',
        )}, $12.34`,
      ),
    ).toBeOnTheScreen();
  });

  it.each([
    [
      'hyperliquid',
      TransactionType.perpsDeposit,
      strings('confirm.perps_receive_to.hyperliquid'),
      '($50.38)',
    ],
    [
      'lighter',
      TransactionType.perpsLighterDeposit,
      strings('confirm.perps_receive_to.lighter'),
      '($12.34)',
    ],
  ] as const)(
    'renders %s label and fiat balance inline with spacing after the badged avatar',
    (destination, transactionType, expectedLabel, expectedBalance) => {
      const { getByText } = renderRow(true, transactionType, destination);

      const labelNode = getByText(expectedLabel);
      const balanceNode = getByText(expectedBalance, {
        includeHiddenElements: true,
      });

      const inlineGroupView = findParentView(labelNode);
      expect(findParentView(balanceNode) === inlineGroupView).toBe(true);
      expect(inlineGroupView).toHaveStyle({ flexDirection: 'row' });
      expect(labelNode.props.numberOfLines).toBe(1);

      const valueRowView = findParentView(inlineGroupView);
      expect(valueRowView).toHaveStyle({ flexDirection: 'row', gap: 8 });
      expect(findChildView(valueRowView?.children[0])).toHaveStyle({
        marginRight: 4,
      });
    },
  );

  it('renders nothing when the provider env is off', () => {
    process.env.MM_PERPS_LIGHTER_PROVIDER_ENABLED = 'false';

    const { queryByTestId } = renderRow();

    expect(queryByTestId(PerpsReceiveToSelectorsIDs.ROW)).toBeNull();
  });

  it('renders nothing when the provider feature flag is off', () => {
    const { queryByTestId } = renderRow(false);

    expect(queryByTestId(PerpsReceiveToSelectorsIDs.ROW)).toBeNull();
  });

  it('stays on screen after the deposit type switches to Lighter', () => {
    const { getByTestId } = renderRow(
      true,
      TransactionType.perpsLighterDeposit,
    );

    expect(getByTestId(PerpsReceiveToSelectorsIDs.ROW)).toBeOnTheScreen();
  });

  it('renders nothing when the transaction is not a perps deposit', () => {
    const { queryByTestId } = renderRow(true, TransactionType.simpleSend);

    expect(queryByTestId(PerpsReceiveToSelectorsIDs.ROW)).toBeNull();
  });

  it('renders nothing on a money account deposit without PerpsStreamProvider', () => {
    const { usePerpsLiveAccount } = jest.requireActual(
      '../../../../../UI/Perps/hooks/stream/usePerpsLiveAccount',
    );
    mockUsePerpsLiveAccount.mockImplementation(usePerpsLiveAccount);

    const { queryByTestId } = renderRow(
      true,
      TransactionType.moneyAccountDeposit,
    );

    expect(queryByTestId(PerpsReceiveToSelectorsIDs.ROW)).toBeNull();
  });

  it('shows Unavailable in the row and sheet option when Lighter balance is unavailable', () => {
    mockUseLighterAccountState.mockReturnValue({
      accountState: undefined,
      error: new Error('PROVIDER_NOT_FOUND'),
      status: 'unavailable',
    });

    const { getByTestId, getByText } = renderRow(
      true,
      TransactionType.perpsLighterDeposit,
      'lighter',
      {},
    );

    expect(
      getByText(`(${strings('transactions.unavailable')})`, {
        includeHiddenElements: true,
      }),
    ).toBeOnTheScreen();

    fireEvent.press(getByTestId(PerpsReceiveToSelectorsIDs.ROW));

    expect(getByText(strings('transactions.unavailable'))).toBeOnTheScreen();
  });

  it('defers Lighter fallback lookup until after the first frame when Hyperliquid is selected', () => {
    const frames: FrameRequestCallback[] = [];
    const rafSpy = jest
      .spyOn(global, 'requestAnimationFrame')
      .mockImplementation((callback) => {
        frames.push(callback);
        return frames.length;
      });
    jest.spyOn(global, 'cancelAnimationFrame').mockImplementation(jest.fn());

    try {
      mockUseTransactionMetadataRequest.mockReturnValue({
        id: 'tx-1',
        type: TransactionType.perpsDeposit,
      } as never);

      renderWithProvider(
        <ConfirmationFirstFrameProvider enabled transactionId="tx-1">
          <ControlledRow initialDestination="hyperliquid" />
        </ConfirmationFirstFrameProvider>,
        {
          state: {
            engine: {
              backgroundState: {
                ...backgroundState,
                PerpsController: {
                  ...backgroundState.PerpsController,
                  perpsBalances: {},
                },
                RemoteFeatureFlagController: {
                  ...backgroundState.RemoteFeatureFlagController,
                  remoteFeatureFlags: {
                    ...backgroundState.RemoteFeatureFlagController
                      .remoteFeatureFlags,
                    perpsLighterProviderEnabled: {
                      enabled: true,
                      minimumVersion: '0.0.0',
                    },
                  },
                },
              },
            },
          },
        },
      );

      expect(mockUseLighterAccountState).toHaveBeenLastCalledWith({
        enabled: false,
      });

      act(() => frames[0](16));
      expect(mockUseLighterAccountState).toHaveBeenLastCalledWith({
        enabled: false,
      });

      act(() => frames[1](32));
      expect(mockUseLighterAccountState).toHaveBeenLastCalledWith({
        enabled: true,
      });
    } finally {
      rafSpy.mockRestore();
      jest.restoreAllMocks();
    }
  });
});
