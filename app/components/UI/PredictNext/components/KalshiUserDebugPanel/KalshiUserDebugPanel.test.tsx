import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import Clipboard from '@react-native-clipboard/clipboard';

import Engine from '../../../../../core/Engine';
import type { PredictConfig } from '../../config/predictConfig';
import { KalshiUserDebugPanel } from './KalshiUserDebugPanel';
import { KalshiUserDebugTestIds as TestIds } from './KalshiUserDebugPanel.testIds';

const mockGetStatus = jest.fn();
const mockClient = { getStatus: mockGetStatus };

jest.mock('../../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    controllerMessenger: {
      call: jest.fn(),
    },
    context: {
      VendorOnboardingController: {
        state: {
          vendors: { kalshi: { step: { id: 'terms' }, status: 'none' } },
        },
      },
    },
  },
}));

jest.mock('../../walletActivation/createKalshiActivationClient', () => ({
  createKalshiActivationClient: () => mockClient,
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

jest.mock('../../../../../util/environment', () => ({
  ...jest.requireActual('../../../../../util/environment'),
  isFlaskBuild: false,
  isBetaBuild: false,
}));
const mockEnvironment = jest.requireMock<{
  isFlaskBuild: boolean;
  isBetaBuild: boolean;
}>('../../../../../util/environment');

const messengerCall = Engine.controllerMessenger.call as jest.Mock;
const profileId = '2245ae33-2695-4bfe-be45-d01e38de0955';

const a2tWithProfileId = (sub: string): string =>
  `header.${Buffer.from(JSON.stringify({ sub })).toString('base64')}.signature`;

const renderPanel = (): ReturnType<typeof render> =>
  render(<KalshiUserDebugPanel />);

const devGlobal = globalThis as Record<string, unknown>;

describe('KalshiUserDebugPanel', () => {
  const originalDev = devGlobal.__DEV__;
  const originalEnvironment = process.env.METAMASK_ENVIRONMENT;
  const originalBuildType = process.env.METAMASK_BUILD_TYPE;

  beforeEach(() => {
    jest.clearAllMocks();
    mockGetStatus.mockResolvedValue({ state: 'none' });
    mockState.config = kalshiOn;
    mockEnvironment.isFlaskBuild = false;
    mockEnvironment.isBetaBuild = false;
    devGlobal.__DEV__ = true;
    process.env.METAMASK_ENVIRONMENT = 'test';
    process.env.METAMASK_BUILD_TYPE = originalBuildType;
  });

  afterAll(() => {
    devGlobal.__DEV__ = originalDev;
    process.env.METAMASK_ENVIRONMENT = originalEnvironment;
    process.env.METAMASK_BUILD_TYPE = originalBuildType;
  });

  it('renders nothing on a production build', () => {
    process.env.METAMASK_ENVIRONMENT = 'production';

    const view = renderPanel();

    expect(view.queryByTestId(TestIds.OPEN)).not.toBeOnTheScreen();
    expect(messengerCall).not.toHaveBeenCalled();
  });

  it.each(['rc', 'exp', 'dev'])(
    'shows the button on a %s build without __DEV__',
    (environment) => {
      devGlobal.__DEV__ = false;
      process.env.METAMASK_ENVIRONMENT = environment;

      const view = renderPanel();

      expect(view.getByTestId(TestIds.OPEN)).toBeOnTheScreen();
    },
  );

  it('renders nothing on a beta build', () => {
    mockEnvironment.isBetaBuild = true;
    process.env.METAMASK_ENVIRONMENT = 'beta';

    const view = renderPanel();

    expect(view.queryByTestId(TestIds.OPEN)).not.toBeOnTheScreen();
  });

  it('renders nothing on a Flask build', () => {
    mockEnvironment.isFlaskBuild = true;
    process.env.METAMASK_ENVIRONMENT = 'dev';
    process.env.METAMASK_BUILD_TYPE = 'flask';

    const view = renderPanel();

    expect(view.queryByTestId(TestIds.OPEN)).not.toBeOnTheScreen();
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

  it('shows the Kalshi venue state and the saved KYC step', async () => {
    messengerCall.mockResolvedValue(a2tWithProfileId(profileId));
    mockGetStatus.mockResolvedValue({
      state: 'approved',
      intentStatus: 'approved',
      balanceDollars: '12.34',
    });

    const view = renderPanel();
    fireEvent.press(view.getByTestId(TestIds.OPEN));

    expect(await view.findByTestId(TestIds.VENUE_STATE)).toHaveTextContent(
      'approved · intent approved · balance $12.34',
    );
    expect(view.getByTestId(TestIds.KYC_STEP)).toHaveTextContent(
      'terms / none',
    );
    expect(mockGetStatus).toHaveBeenCalledTimes(1);
  });

  it('shows a venue status failure inline', async () => {
    messengerCall.mockResolvedValue(a2tWithProfileId(profileId));
    mockGetStatus.mockRejectedValue(new Error('boom'));

    const view = renderPanel();
    fireEvent.press(view.getByTestId(TestIds.OPEN));

    expect(await view.findByTestId(TestIds.VENUE_STATE)).toHaveTextContent(
      'error: boom',
    );
  });
});
