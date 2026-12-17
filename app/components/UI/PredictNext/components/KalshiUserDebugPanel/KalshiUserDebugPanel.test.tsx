import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import Clipboard from '@react-native-clipboard/clipboard';

import Engine from '../../../../../core/Engine';
import type { PredictConfig } from '../../config/predictConfig';
import { KalshiUserDebugPanel } from './KalshiUserDebugPanel';
import { KalshiUserDebugTestIds as TestIds } from './KalshiUserDebugPanel.testIds';

const mockGetStatus = jest.fn();
const mockClient = { getStatus: mockGetStatus };
const mockGetStep = jest.fn();
const mockGetIdosRelayBaseUrl = jest.fn();

jest.mock(
  '../../../../../core/Engine/controllers/kyc/kyc-service-init',
  (): { getIdosRelayBaseUrl: () => string } => ({
    getIdosRelayBaseUrl: (): string => mockGetIdosRelayBaseUrl(),
  }),
);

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
      KycService: {
        getStep: (...args: unknown[]): unknown => mockGetStep(...args),
      },
    },
  },
}));

jest.mock('../../walletActivation/createKalshiActivationClient', () => ({
  createKalshiActivationClient: (): typeof mockClient => mockClient,
}));

const kalshiOn: PredictConfig = {
  enabled: true,
  venues: {
    polymarket: { enabled: false },
    kalshi: { enabled: true },
  },
  venueSelection: { enabled: false },
};

const mockState: {
  config: PredictConfig;
  kalshiStatus: string | null;
} = {
  config: kalshiOn,
  kalshiStatus: 'approved',
};

jest.mock('react-redux', () => ({
  useSelector: (selector: (state: unknown) => unknown): unknown => selector({}),
}));

jest.mock('../../selectors/predictConfig', () => ({
  selectPredictConfig: (): PredictConfig => mockState.config,
}));

jest.mock('../../../KYC/Kalshi/kalshiFlow', () => ({
  KALSHI_VENDOR: 'kalshi',
  selectKalshiFlow: (): { status: string } | undefined =>
    mockState.kalshiStatus === null
      ? undefined
      : { status: mockState.kalshiStatus },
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
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    mockGetStatus.mockResolvedValue({ state: 'none' });
    mockGetStep.mockResolvedValue({
      step: { id: 'decision' },
      status: 'approved',
      sessionId: 'sess-123',
      reasons: [],
    });
    mockGetIdosRelayBaseUrl.mockReturnValue(
      'https://relay.staging.idos.network',
    );
    mockState.config = kalshiOn;
    mockState.kalshiStatus = 'approved';
    devGlobal.__DEV__ = true;
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
    });
  });

  afterAll(() => {
    devGlobal.__DEV__ = originalDev;
    global.fetch = originalFetch;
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

  it('calls the staging relay kalshi_step_up endpoint on dev', async () => {
    mockGetIdosRelayBaseUrl.mockReturnValue(
      'https://relay.staging.idos.network',
    );

    const view = renderPanel();
    fireEvent.press(view.getByTestId(TestIds.STEP_UP));

    expect(await view.findByTestId(TestIds.STEP_UP_STATUS)).toHaveTextContent(
      'HTTP 200 OK',
    );
    expect(mockGetStep).toHaveBeenCalledWith('kalshi');
    expect(global.fetch).toHaveBeenCalledWith(
      'https://relay.staging.idos.network/sandbox/kyc/sess-123/kalshi_step_up',
      { method: 'POST' },
    );
  });

  it('calls the playground relay kalshi_step_up endpoint on uat', async () => {
    mockGetIdosRelayBaseUrl.mockReturnValue(
      'https://relay.playground.idos.network',
    );

    const view = renderPanel();
    fireEvent.press(view.getByTestId(TestIds.STEP_UP));

    expect(await view.findByTestId(TestIds.STEP_UP_STATUS)).toHaveTextContent(
      'HTTP 200 OK',
    );
    expect(global.fetch).toHaveBeenCalledWith(
      'https://relay.playground.idos.network/sandbox/kyc/sess-123/kalshi_step_up',
      { method: 'POST' },
    );
  });

  it('shows no session ID when kyc-api returns null sessionId', async () => {
    mockGetStep.mockResolvedValue({
      step: { id: 'terms' },
      status: 'none',
      sessionId: null,
      reasons: [],
    });

    const view = renderPanel();
    fireEvent.press(view.getByTestId(TestIds.STEP_UP));

    expect(await view.findByTestId(TestIds.STEP_UP_STATUS)).toHaveTextContent(
      'no session ID',
    );
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('disables the step-up button when Kalshi status is not approved', () => {
    mockState.kalshiStatus = 'pending';

    const view = renderPanel();
    const button = view.getByTestId(TestIds.STEP_UP);

    expect(button).toBeDisabled();
    expect(button).toHaveTextContent('Kalshi step-up (requires approved user)');
    fireEvent.press(button);
    expect(mockGetStep).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
