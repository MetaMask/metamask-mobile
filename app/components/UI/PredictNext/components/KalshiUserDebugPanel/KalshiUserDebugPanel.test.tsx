import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import Clipboard from '@react-native-clipboard/clipboard';

import Engine from '../../../../../core/Engine';
import type { PredictConfig } from '../../config/predictConfig';
import { KalshiUserDebugPanel } from './KalshiUserDebugPanel';
import { KalshiUserDebugTestIds as TestIds } from './KalshiUserDebugPanel.testIds';

jest.mock('../../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    controllerMessenger: {
      call: jest.fn(),
    },
  },
}));

const kalshiOn: PredictConfig = {
  enabled: true,
  venues: {
    polymarket: { enabled: false },
    kalshi: { enabled: true },
  },
  venueSelection: { enabled: false },
};

const mockState: { config: PredictConfig } = { config: kalshiOn };

jest.mock('react-redux', () => ({
  useSelector: (selector: (state: unknown) => unknown): unknown => selector({}),
}));

jest.mock('../../selectors/predictConfig', () => ({
  selectPredictConfig: (): PredictConfig => mockState.config,
}));

const messengerCall = Engine.controllerMessenger.call as jest.Mock;
const profileId = '2245ae33-2695-4bfe-be45-d01e38de0955';

const a2tWithProfileId = (sub: string): string =>
  `header.${Buffer.from(JSON.stringify({ sub })).toString('base64')}.signature`;

const renderPanel = (): ReturnType<typeof render> =>
  render(<KalshiUserDebugPanel />);

const devGlobal = globalThis as Record<string, unknown>;

describe('KalshiUserDebugPanel', () => {
  const originalDev = devGlobal.__DEV__;

  beforeEach(() => {
    jest.clearAllMocks();
    mockState.config = kalshiOn;
    devGlobal.__DEV__ = true;
  });

  afterAll(() => {
    devGlobal.__DEV__ = originalDev;
  });

  it('renders nothing on a release build', () => {
    devGlobal.__DEV__ = false;

    const view = renderPanel();

    expect(view.queryByTestId(TestIds.OPEN)).not.toBeOnTheScreen();
    expect(messengerCall).not.toHaveBeenCalled();
  });

  it('renders nothing when Kalshi authentication is off', () => {
    mockState.config = {
      ...kalshiOn,
      venues: {
        ...kalshiOn.venues,
        kalshi: { enabled: false },
      },
    };

    const view = renderPanel();

    expect(view.queryByTestId(TestIds.OPEN)).not.toBeOnTheScreen();
    expect(messengerCall).not.toHaveBeenCalled();
  });

  it('shows the profile ID and copies it', async () => {
    messengerCall.mockResolvedValue(a2tWithProfileId(profileId));

    const view = renderPanel();
    fireEvent.press(view.getByTestId(TestIds.OPEN));

    expect(await view.findByText(profileId)).toBeOnTheScreen();

    fireEvent.press(view.getByTestId(TestIds.COPY_PROFILE_ID));

    expect(Clipboard.setString).toHaveBeenCalledWith(profileId);
  });

  it('hides the copy button when the profile ID is unavailable', async () => {
    messengerCall.mockResolvedValue(undefined);

    const view = renderPanel();
    fireEvent.press(view.getByTestId(TestIds.OPEN));

    expect(await view.findByTestId(TestIds.PROFILE_ID)).toHaveTextContent('—');
    expect(view.queryByTestId(TestIds.COPY_PROFILE_ID)).not.toBeOnTheScreen();
  });
});
