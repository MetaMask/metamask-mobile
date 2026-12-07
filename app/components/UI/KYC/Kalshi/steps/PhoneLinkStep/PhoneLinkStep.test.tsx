import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import { KycApiError } from '@metamask/kyc-controller';
import Engine from '../../../../../../core/Engine';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import { KalshiOnboardingTestIds } from '../../KalshiOnboarding.testIds';
import PhoneLinkStep from './PhoneLinkStep';

jest.mock('../../../../../../util/Logger', () => ({
  __esModule: true,
  default: { log: jest.fn(), error: jest.fn() },
}));

jest.mock('../../../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      VendorOnboardingController: {
        refreshStep: jest.fn(),
        sendPhoneOtp: jest.fn(),
        verifyPhoneOtp: jest.fn(),
      },
    },
  },
}));

const flow = Engine.context.VendorOnboardingController as unknown as Record<
  string,
  jest.Mock
>;

const render = () => renderWithProvider(<PhoneLinkStep onBack={jest.fn()} />);

type Screen = ReturnType<typeof render>;

const primary = (screen: Screen) =>
  screen.getByTestId(KalshiOnboardingTestIds.PRIMARY);

const typeInto = (screen: Screen, value: string) =>
  fireEvent.changeText(
    screen.getByTestId(KalshiOnboardingTestIds.INPUT),
    value,
  );

async function reachPhoneCode() {
  const screen = render();
  typeInto(screen, '+18888888888');
  fireEvent.press(primary(screen));
  await screen.findByText('Check your phone');
  return screen;
}

describe('PhoneLinkStep', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    flow.sendPhoneOtp.mockResolvedValue('kalshi_phone_link');
    flow.verifyPhoneOtp.mockResolvedValue('sumsub');
  });

  it('does not send an empty number', () => {
    const screen = render();

    expect(screen.getByText('Your phone')).toBeOnTheScreen();
    expect(primary(screen)).toBeDisabled();
  });

  it('sends the number, then verifies its code', async () => {
    const screen = await reachPhoneCode();
    expect(flow.sendPhoneOtp).toHaveBeenCalledWith({
      vendor: 'kalshi',
      phoneNumber: '+18888888888',
    });

    typeInto(screen, ' 888888 ');
    fireEvent.press(primary(screen));

    await waitFor(() =>
      expect(flow.verifyPhoneOtp).toHaveBeenCalledWith({
        vendor: 'kalshi',
        code: '888888',
      }),
    );
  });

  it('goes back to the phone field to use another number', async () => {
    const screen = await reachPhoneCode();

    fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.SECONDARY));

    expect(await screen.findByText('Your phone')).toBeOnTheScreen();
    expect(screen.queryByDisplayValue('+18888888888')).toBeNull();
  });

  it('says so when the number already has a Kalshi account', async () => {
    flow.sendPhoneOtp.mockRejectedValue(
      new KycApiError(400, 'exists', 'kalshi_account_exists'),
    );
    const screen = render();
    typeInto(screen, '+18888888888');

    fireEvent.press(primary(screen));

    const error = await screen.findByTestId(KalshiOnboardingTestIds.ERROR);
    expect(error.props.children).toMatchInlineSnapshot(
      `"This phone number already has a Kalshi account. Linking an existing account isn’t supported yet."`,
    );
    expect(screen.getByText('Your phone')).toBeOnTheScreen();
  });
});
