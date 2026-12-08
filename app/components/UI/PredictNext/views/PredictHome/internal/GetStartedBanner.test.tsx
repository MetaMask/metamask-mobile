import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import type { KycStepStatus } from '@metamask/kyc-controller';
import Engine from '../../../../../../core/Engine';
import Logger from '../../../../../../util/Logger';
import { strings } from '../../../../../../../locales/i18n';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import { PredictNextRoutes } from '../../../navigation/routes';
import { PredictHomeTestIds } from '../PredictHome.testIds';
import { GetStartedBanner } from './GetStartedBanner';

const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { useEffect } = require('react');
  return {
    ...jest.requireActual('@react-navigation/native'),
    useNavigation: () => ({ navigate: mockNavigate }),
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});

jest.mock('../../../../../../util/Logger', () => ({
  __esModule: true,
  default: { log: jest.fn(), error: jest.fn() },
}));

jest.mock('../../../../../../core/Engine', () => ({
  context: { VendorOnboardingController: { refreshStep: jest.fn() } },
}));

// The Rive hero needs a navigator and the native runtime.
jest.mock(
  '../../../../Money/components/MoneyVbaHomeCard/MoneyVbaHomeCardHeroAnimation',
  () => () => null,
);

const refreshStep = Engine.context.VendorOnboardingController
  .refreshStep as unknown as jest.Mock;

const render = (status?: KycStepStatus | null, reasons: string[] = []) =>
  renderWithProvider(<GetStartedBanner />, {
    state: {
      engine: {
        backgroundState: {
          VendorOnboardingController: {
            vendors: status ? { kalshi: { status, reasons } } : {},
          },
        },
      },
    },
  });

const copy = (
  key: string,
  field: 'title' | 'description' | 'action',
  params?: Record<string, string | number>,
) => strings(`predict_next.get_started_banner.${key}.${field}`, params);

describe('GetStartedBanner', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    refreshStep.mockResolvedValue('terms');
  });

  it('asks kyc-api for the step when it shows', async () => {
    render();

    await waitFor(() =>
      expect(refreshStep).toHaveBeenCalledWith({ vendor: 'kalshi' }),
    );
    expect(refreshStep).toHaveBeenCalledTimes(1);
  });

  it('invites the user to get started when no session has started', () => {
    const screen = render();

    expect(screen.getByText(copy('get_started', 'title'))).toBeOnTheScreen();
    expect(screen.getByText(copy('get_started', 'action'))).toBeOnTheScreen();
  });

  it('opens Kalshi onboarding from the get-started card', () => {
    const screen = render();

    fireEvent.press(screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER));

    expect(mockNavigate).toHaveBeenCalledWith(
      PredictNextRoutes.KALSHI_ONBOARDING,
    );
  });

  it('resumes onboarding from the need-more-info card when a session has started', () => {
    const screen = render('none');

    expect(screen.getByText(copy('need_more_info', 'title'))).toBeOnTheScreen();
    fireEvent.press(screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER));

    expect(mockNavigate).toHaveBeenCalledWith(
      PredictNextRoutes.KALSHI_ONBOARDING,
    );
  });

  it.each([
    [['edd_required'], 'retry_edd'],
    [['document_required'], 'retry_document_required'],
    [['selfie_required'], 'retry_selfie_required'],
    [
      ['document_required', 'selfie_required'],
      'retry_document_or_selfie_required',
    ],
    [['poa_required'], 'retry_poa_required'],
    [['document_resubmit'], 'retry_document_resubmit'],
    [['selfie_resubmit'], 'retry_selfie_resubmit'],
    [['poa_resubmit'], 'retry_poa_resubmit'],
    [['invalid_phone'], 'retry_invalid_phone'],
    [['invalid_address'], 'retry_invalid_address'],
    [['other'], 'retry_other'],
    [[], 'retry_other'],
  ] as const)(
    'shows the granular retry banner for reasons %s',
    (reasons, copyKey) => {
      const screen = render('retry', [...reasons]);

      expect(screen.getByText(copy(copyKey, 'title'))).toBeOnTheScreen();
      expect(screen.getByText(copy(copyKey, 'description'))).toBeOnTheScreen();
      expect(screen.getByText(copy(copyKey, 'action'))).toBeOnTheScreen();
      expect(
        screen.queryByTestId(PredictHomeTestIds.GET_STARTED_BANNER_DISMISS),
      ).toBeNull();
    },
  );

  it('shows the multi-item retry banner with the reason count', () => {
    const screen = render('retry', ['document_resubmit', 'selfie_resubmit']);

    expect(screen.getByText(copy('retry_multiple', 'title'))).toBeOnTheScreen();
    expect(
      screen.getByText(copy('retry_multiple', 'description', { count: 2 })),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(copy('retry_multiple', 'action')),
    ).toBeOnTheScreen();
  });

  it('shows the review as pending and static', () => {
    const screen = render('pending');

    expect(screen.getByText(copy('verifying', 'title'))).toBeOnTheScreen();
    expect(
      screen.queryByTestId(PredictHomeTestIds.GET_STARTED_BANNER_DISMISS),
    ).toBeNull();

    fireEvent.press(screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER));
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('shows the can-not-verify card as static regardless of failure code', () => {
    const screen = render('rejected', ['document_expired']);

    expect(screen.getByText(copy('cant_verify', 'title'))).toBeOnTheScreen();
    expect(
      screen.getByText(copy('cant_verify', 'description')),
    ).toBeOnTheScreen();

    fireEvent.press(screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER));
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it.each([undefined, 'none', 'retry', 'pending'] as const)(
    'never offers a close button (status %s)',
    (status) => {
      const screen = render(status);

      expect(
        screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(PredictHomeTestIds.GET_STARTED_BANNER_DISMISS),
      ).toBeNull();
    },
  );

  it('offers a close button on the can-not-verify card and hides it when closed', () => {
    const screen = render('rejected');

    fireEvent.press(
      screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER_DISMISS),
    );

    expect(
      screen.queryByTestId(PredictHomeTestIds.GET_STARTED_BANNER),
    ).toBeNull();
  });

  it('confirms the identity is verified, without an action', () => {
    const screen = render('approved');

    expect(screen.getByText(copy('verified', 'title'))).toBeOnTheScreen();
    expect(screen.getByText(copy('verified', 'description'))).toBeOnTheScreen();

    fireEvent.press(screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER));
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('offers a close button on the verified card and hides it when closed', () => {
    const screen = render('approved');

    fireEvent.press(
      screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER_DISMISS),
    );

    expect(
      screen.queryByTestId(PredictHomeTestIds.GET_STARTED_BANNER),
    ).toBeNull();
  });

  it('logs, and still shows, when kyc-api cannot be reached', async () => {
    refreshStep.mockRejectedValue(new Error('offline'));
    const screen = render();

    await waitFor(() => expect(Logger.error).toHaveBeenCalled());
    expect(
      screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER),
    ).toBeOnTheScreen();
  });
});
