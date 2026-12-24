import React from 'react';
import { fireEvent } from '@testing-library/react-native';
import { strings } from '../../../../../../../locales/i18n';
import NotificationManager from '../../../../../../core/NotificationManager';
import WatchAssetRequest from '.';
import { AssetWatcherSelectorsIDs } from './AssetWatcher.testIds';
import { backgroundState } from '../../../../../../util/test/initial-root-state';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';

jest.mock('../../../../../../core/NotificationManager', () => ({
  showSimpleNotification: jest.fn(),
}));

// Mock ApproveTransactionHeader to avoid deep render tree accessing Engine.context
let mockCapturedHeaderProps: Record<string, unknown> | undefined;
jest.mock('../ApproveTransactionHeader', () => {
  const MockReact = jest.requireActual('react');
  return {
    __esModule: true,
    default: (props: Record<string, unknown>) => {
      mockCapturedHeaderProps = props;
      return MockReact.createElement('View');
    },
  };
});

const mockGetERC20BalanceOf = jest.fn().mockResolvedValue(null);
jest.mock('../../../../../../core/Engine', () => ({
  context: {
    AssetsContractController: {
      getERC20BalanceOf: mockGetERC20BalanceOf,
    },
  },
}));

const initialState = {
  settings: {},
  engine: {
    backgroundState,
  },
};

describe('WatchAssetRequest', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCapturedHeaderProps = undefined;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('should render correctly', () => {
    const { getByTestId } = renderWithProvider(
      <WatchAssetRequest
        onConfirm={jest.fn()}
        suggestedAssetMeta={{
          asset: {
            address: '0x0000000000000000000000000000000000000002',
            symbol: 'TKN',
            decimals: 0,
          },
          interactingAddress: '0x0000000000000000000000000000000000000001',
        }}
      />,
      { state: initialState },
    );

    expect(getByTestId(AssetWatcherSelectorsIDs.CONTAINER)).toBeOnTheScreen();
  });

  it('shows the dapp-selected network and its balance when the request carries them', () => {
    const { getByTestId } = renderWithProvider(
      <WatchAssetRequest
        suggestedAssetMeta={{
          asset: {
            address: '0x0000000000000000000000000000000000000002',
            symbol: 'TKN',
            decimals: 0,
          },
          interactingAddress: '0x0000000000000000000000000000000000000001',
          chainId: '0x1234',
          networkClientId: 'custom-network-client-id',
        }}
      />,
      { state: initialState },
    );
    expect(getByTestId(AssetWatcherSelectorsIDs.CONTAINER)).toBeOnTheScreen();
    // The header shows the dapp chain, not the globally active one.
    expect(mockCapturedHeaderProps?.chainId).toBe('0x1234');
    // The header balance is queried on the dapp network client, not the
    // globally active one.
    expect(mockCapturedHeaderProps?.networkClientId).toBe(
      'custom-network-client-id',
    );
    // The balance is queried on the dapp network, not the global one.
    expect(mockGetERC20BalanceOf).toHaveBeenCalledWith(
      '0x0000000000000000000000000000000000000002',
      '0x0000000000000000000000000000000000000001',
      'custom-network-client-id',
    );
  });

  it('defers the import notification until after confirmation and dismissal', async () => {
    jest.useFakeTimers();
    const onConfirm = jest.fn().mockResolvedValue(undefined);
    const { getByText, unmount } = renderWithProvider(
      <WatchAssetRequest
        onConfirm={onConfirm}
        suggestedAssetMeta={{
          asset: {
            address: '0x0000000000000000000000000000000000000002',
            symbol: 'TKN',
            decimals: 0,
          },
          interactingAddress: '0x0000000000000000000000000000000000000001',
        }}
      />,
      { state: initialState },
    );

    fireEvent.press(getByText(strings('watch_asset_request.add')));
    await Promise.resolve();
    unmount();

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(NotificationManager.showSimpleNotification).not.toHaveBeenCalled();
    jest.runOnlyPendingTimers();
    expect(NotificationManager.showSimpleNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        title: strings('wallet.token_toast.token_imported_title'),
      }),
    );
  });
});
