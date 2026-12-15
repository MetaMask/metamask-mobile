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
jest.mock('../ApproveTransactionHeader', () => {
  const MockReact = jest.requireActual('react');
  return {
    __esModule: true,
    default: () => MockReact.createElement('View'),
  };
});

jest.mock('../../../../../../core/Engine', () => ({
  context: {
    AssetsContractController: {
      getERC20BalanceOf: jest.fn().mockResolvedValue(null),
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
