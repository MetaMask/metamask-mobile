import React from 'react';
import { Alert } from 'react-native';
import type { ReactTestRendererNode } from 'react-test-renderer';
import type { KycStepStatus } from '@metamask/kyc-controller';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import Engine from '../../../../../../core/Engine';
import Logger from '../../../../../../util/Logger';
import { MfaFlowError } from '../../../../../../util/identity/mfa/engine/errors';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import { KycPendingV2SelectorsIDs } from '../../../Views/Status/KycPendingV2';
import { KalshiOnboardingTestIds } from '../../KalshiOnboarding.testIds';
import { clearKalshiSumSubSubmitted } from '../../kalshiSumSubSubmitted';
import SumSubStep from './SumSubStep';

jest.mock('../../../../../../util/Logger', () => ({
  __esModule: true,
  default: { log: jest.fn(), error: jest.fn() },
}));

jest.mock('../../../utils/toSumSubLocale', () => ({
  toSumSubLocale: () => 'en',
}));

jest.mock(
  '../../../../Money/components/MoneyVbaHomeCard/MoneyVbaHomeCardHeroAnimation',
  () => ({
    __esModule: true,
    default: () => null,
  }),
);

jest.mock('../../../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      VendorOnboardingController: {
        refreshStep: jest.fn(),
        launchProviderFlow: jest.fn(),
      },
    },
  },
}));

const flow = Engine.context.VendorOnboardingController as unknown as Record<
  string,
  jest.Mock
>;

interface AlertButton {
  text: string;
  style?: string;
  onPress?: () => void;
}

const launch = (status?: KycStepStatus, reasons?: string[]) => {
  const onBack = jest.fn();
  const screen = renderWithProvider(
    <SumSubStep onBack={onBack} status={status} reasons={reasons} />,
  );
  return { ...screen, onBack };
};

const pendingLaunch = () => {
  let settle: (outcome: unknown) => void = () => undefined;
  let reject: (error: unknown) => void = () => undefined;
  flow.launchProviderFlow.mockReturnValue(
    new Promise((resolve, rejectLaunch) => {
      settle = resolve;
      reject = rejectLaunch;
    }),
  );
  return { settle, reject };
};

const retryButtons = () => {
  const buttons = jest.mocked(Alert.alert).mock.calls[0]?.[2] as
    | AlertButton[]
    | undefined;
  return buttons ?? [];
};

const visibleText = (screen: ReturnType<typeof launch>): string[] => {
  const collect = (
    node: ReactTestRendererNode | ReactTestRendererNode[] | null,
  ): string[] => {
    if (node === null) {
      return [];
    }
    if (typeof node === 'string') {
      return [node];
    }
    if (Array.isArray(node)) {
      return node.flatMap(collect);
    }
    return (node.children ?? []).flatMap(collect);
  };
  return collect(screen.toJSON());
};

const pressAlertButton = async (index: number) => {
  await act(async () => {
    retryButtons()[index]?.onPress?.();
  });
};

describe('SumSubStep', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    flow.launchProviderFlow.mockResolvedValue('submitted');
    flow.refreshStep.mockResolvedValue('sumsub');
    clearKalshiSumSubSubmitted();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('shows the fox and launches SumSub in the app language', async () => {
    pendingLaunch();
    const screen = launch();

    expect(
      screen.getByTestId(KalshiOnboardingTestIds.LOADER),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId(KalshiOnboardingTestIds.PRIMARY)).toBeNull();
    await waitFor(() =>
      expect(flow.launchProviderFlow).toHaveBeenCalledWith({
        vendor: 'kalshi',
        locale: 'en',
      }),
    );
    expect(Alert.alert).not.toHaveBeenCalled();
  });

  it('does not ask kyc-api for the step right after the launch', async () => {
    launch();

    await waitFor(() => expect(flow.launchProviderFlow).toHaveBeenCalled());
    expect(flow.refreshStep).not.toHaveBeenCalled();
  });

  describe('after a submission while kyc-api still reports SumSub', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    const submit = async (status?: KycStepStatus) => {
      const screen = launch(status);
      await waitFor(() =>
        expect(
          screen.getByTestId(KycPendingV2SelectorsIDs.CONTAINER),
        ).toBeOnTheScreen(),
      );
      return screen;
    };

    const wait = async (ms: number) => {
      for (let elapsed = 0; elapsed < ms; elapsed += 5_000) {
        await act(async () => {
          jest.advanceTimersByTime(Math.min(5_000, ms - elapsed));
        });
      }
    };

    it('shows the pending page instead of the fox', async () => {
      const screen = await submit('none');

      expect(screen.queryByTestId(KalshiOnboardingTestIds.LOADER)).toBeNull();
      expect(flow.launchProviderFlow).toHaveBeenCalledTimes(1);
    });

    it('leaves the flow from the pending page', async () => {
      const screen = await submit();

      fireEvent.press(
        screen.getByTestId(KycPendingV2SelectorsIDs.COME_BACK_LATER_BUTTON),
      );

      expect(screen.onBack).toHaveBeenCalledTimes(1);
    });

    it('reads the step every 5 seconds for a minute, every 15 seconds for six more, then every 30 seconds', async () => {
      await submit();
      expect(flow.refreshStep).not.toHaveBeenCalled();

      await wait(5_000);
      expect(flow.refreshStep).toHaveBeenCalledTimes(1);
      expect(flow.refreshStep).toHaveBeenCalledWith({ vendor: 'kalshi' });

      await wait(5_000 * 11);
      expect(flow.refreshStep).toHaveBeenCalledTimes(12);

      await wait(10_000);
      expect(flow.refreshStep).toHaveBeenCalledTimes(12);
      await wait(5_000);
      expect(flow.refreshStep).toHaveBeenCalledTimes(13);

      await wait(15_000 * 23);
      expect(flow.refreshStep).toHaveBeenCalledTimes(36);

      await wait(25_000);
      expect(flow.refreshStep).toHaveBeenCalledTimes(36);
      await wait(5_000);
      expect(flow.refreshStep).toHaveBeenCalledTimes(37);
    });

    it('keeps reading, without logging, when a read fails', async () => {
      flow.refreshStep.mockRejectedValue(new Error('network'));
      await submit();

      await wait(5_000);
      await wait(5_000);

      expect(flow.refreshStep).toHaveBeenCalledTimes(2);
      expect(Logger.error).not.toHaveBeenCalled();
    });

    it('stops reading once the page is gone', async () => {
      const screen = await submit();

      screen.unmount();
      await wait(60_000);

      expect(flow.refreshStep).not.toHaveBeenCalled();
    });

    it('stops reading when the page goes away during a read', async () => {
      let finishRead: () => void = () => undefined;
      flow.refreshStep.mockReturnValueOnce(
        new Promise<void>((resolve) => {
          finishRead = resolve;
        }),
      );
      const screen = await submit();

      await wait(5_000);
      expect(flow.refreshStep).toHaveBeenCalledTimes(1);
      screen.unmount();
      await act(async () => {
        finishRead();
      });
      await wait(60_000);

      expect(flow.refreshStep).toHaveBeenCalledTimes(1);
    });

    it('shows the retry page, and stops reading, when kyc-api asks for more', async () => {
      const screen = await submit('none');

      screen.rerender(<SumSubStep onBack={screen.onBack} status="retry" />);
      await wait(60_000);

      expect(
        screen.getByTestId(KalshiOnboardingTestIds.PRIMARY),
      ).toBeOnTheScreen();
      expect(flow.refreshStep).not.toHaveBeenCalled();
      expect(flow.launchProviderFlow).toHaveBeenCalledTimes(1);
    });

    describe('from the retry page', () => {
      const resubmit = async () => {
        const screen = launch('retry');
        fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.PRIMARY));
        await waitFor(() =>
          expect(
            screen.getByTestId(KycPendingV2SelectorsIDs.CONTAINER),
          ).toBeOnTheScreen(),
        );
        return screen;
      };

      it('shows the pending page and reads the step while kyc-api still reports retry', async () => {
        await resubmit();

        await wait(10_000);

        expect(flow.refreshStep).toHaveBeenCalledTimes(2);
        expect(flow.launchProviderFlow).toHaveBeenCalledTimes(1);
      });

      it('shows the retry page again, and stops reading, once retry outlasts a minute', async () => {
        const screen = await resubmit();

        await wait(60_000);

        expect(
          screen.getByTestId(KalshiOnboardingTestIds.PRIMARY),
        ).toBeOnTheScreen();
        const reads = flow.refreshStep.mock.calls.length;
        await wait(60_000);
        expect(flow.refreshStep).toHaveBeenCalledTimes(reads);
        expect(flow.launchProviderFlow).toHaveBeenCalledTimes(1);
      });

      it('shows a retry that follows another status straight away', async () => {
        const screen = await resubmit();

        screen.rerender(<SumSubStep onBack={screen.onBack} status="pending" />);
        expect(
          screen.getByTestId(KycPendingV2SelectorsIDs.CONTAINER),
        ).toBeOnTheScreen();
        screen.rerender(<SumSubStep onBack={screen.onBack} status="retry" />);

        expect(
          screen.getByTestId(KalshiOnboardingTestIds.PRIMARY),
        ).toBeOnTheScreen();
        expect(flow.launchProviderFlow).toHaveBeenCalledTimes(1);
      });

      it('keeps what is left of the minute when the page opens again', async () => {
        const first = await resubmit();
        await wait(30_000);
        first.unmount();

        const screen = launch('retry');
        expect(
          screen.getByTestId(KycPendingV2SelectorsIDs.CONTAINER),
        ).toBeOnTheScreen();
        await wait(30_000);

        expect(
          screen.getByTestId(KalshiOnboardingTestIds.PRIMARY),
        ).toBeOnTheScreen();
        expect(flow.launchProviderFlow).toHaveBeenCalledTimes(1);
      });
    });

    describe('when the page opens again', () => {
      it('shows the pending page and keeps reading, without opening SumSub', async () => {
        const first = await submit();
        first.unmount();

        const screen = launch('none');
        expect(
          screen.getByTestId(KycPendingV2SelectorsIDs.CONTAINER),
        ).toBeOnTheScreen();
        await wait(5_000);

        expect(flow.launchProviderFlow).toHaveBeenCalledTimes(1);
        expect(flow.refreshStep).toHaveBeenCalledTimes(1);
      });

      it('opens SumSub once the submission is ten minutes old', async () => {
        const first = await submit();
        first.unmount();
        await wait(10 * 60_000);

        launch('none');

        await waitFor(() =>
          expect(flow.launchProviderFlow).toHaveBeenCalledTimes(2),
        );
      });
    });
  });

  it('offers another try when SumSub cannot open', async () => {
    flow.launchProviderFlow.mockResolvedValue('failed');
    const screen = launch();

    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
    expect(Alert.alert).toHaveBeenCalledWith(
      "Couldn't start verification",
      'Something went wrong opening identity verification. Please try again.',
      expect.any(Array),
    );
    expect(retryButtons().map((button) => button.text)).toEqual([
      'Cancel',
      'Try again',
    ]);
    expect(screen.queryByText('Start verification')).toBeNull();
    expect(
      screen.getByTestId(KalshiOnboardingTestIds.LOADER),
    ).toBeOnTheScreen();

    await pressAlertButton(1);

    await waitFor(() =>
      expect(flow.launchProviderFlow).toHaveBeenCalledTimes(2),
    );
  });

  it('leaves the flow from the dialog', async () => {
    flow.launchProviderFlow.mockResolvedValue('failed');
    const screen = launch();

    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
    await pressAlertButton(0);

    expect(screen.onBack).toHaveBeenCalledTimes(1);
  });

  it('leaves the flow when the user closes SumSub early', async () => {
    flow.launchProviderFlow.mockResolvedValue('abandoned');
    const screen = launch();

    await waitFor(() => expect(screen.onBack).toHaveBeenCalledTimes(1));
    expect(Alert.alert).not.toHaveBeenCalled();
  });

  it('offers another try when opening SumSub throws', async () => {
    let rejectLaunch: (error: unknown) => void = () => undefined;
    flow.launchProviderFlow.mockReturnValue(
      new Promise((_resolve, reject) => {
        rejectLaunch = reject;
      }),
    );
    launch();

    await waitFor(() => expect(flow.launchProviderFlow).toHaveBeenCalled());
    await act(async () => {
      rejectLaunch(new Error('network'));
    });

    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
  });

  it('stays on the loader when the launch is cancelled', async () => {
    let rejectLaunch: (error: unknown) => void = () => undefined;
    flow.launchProviderFlow.mockReturnValue(
      new Promise((_resolve, reject) => {
        rejectLaunch = reject;
      }),
    );
    const screen = launch();

    await waitFor(() => expect(flow.launchProviderFlow).toHaveBeenCalled());
    await act(async () => {
      rejectLaunch(new MfaFlowError('flow_cancelled'));
    });

    expect(Alert.alert).not.toHaveBeenCalled();
    expect(screen.onBack).not.toHaveBeenCalled();
    expect(
      screen.getByTestId(KalshiOnboardingTestIds.LOADER),
    ).toBeOnTheScreen();
  });

  it('does not launch SumSub again when the step renders again', async () => {
    const screen = launch();

    await waitFor(() =>
      expect(flow.launchProviderFlow).toHaveBeenCalledTimes(1),
    );
    screen.rerender(<SumSubStep onBack={jest.fn()} />);

    expect(flow.launchProviderFlow).toHaveBeenCalledTimes(1);
  });

  it('launches on its own for every status but retry', async () => {
    pendingLaunch();
    const screen = launch('none');

    await waitFor(() => expect(flow.launchProviderFlow).toHaveBeenCalled());
    expect(
      screen.getByTestId(KalshiOnboardingTestIds.LOADER),
    ).toBeOnTheScreen();
  });

  it('leaves the flow when the user closes SumSub early on the first attempt', async () => {
    flow.launchProviderFlow.mockResolvedValue('abandoned');
    const screen = launch('none');

    await waitFor(() => expect(screen.onBack).toHaveBeenCalledTimes(1));
  });

  describe('when SumSub still wants something', () => {
    it('shows the reason-specific retry screen and does not launch SumSub (row 06a)', () => {
      const screen = launch('retry', ['document_required']);

      expect(visibleText(screen)).toEqual([
        'One more step to verify',
        'Upload a photo of your ID to finish verifying.',
        'Continue',
        'Not now',
      ]);
      expect(
        screen.getByTestId(KalshiOnboardingTestIds.HERO),
      ).toBeOnTheScreen();
      expect(flow.launchProviderFlow).not.toHaveBeenCalled();
    });

    it('shows the universal retry screen for edd_required (row 05)', () => {
      const screen = launch('retry', ['edd_required']);

      expect(visibleText(screen)).toEqual([
        'One more step to verify',
        'Something didn’t go through. Start verification again.',
        'Try again',
        'Not now',
      ]);
      expect(flow.launchProviderFlow).not.toHaveBeenCalled();
    });

    it('shows the generic retry screen for multiple retry reasons (row 11)', () => {
      const screen = launch('retry', ['document_resubmit', 'selfie_resubmit']);

      expect(visibleText(screen)).toEqual([
        'Let’s fix a few details',
        'Something didn’t go through. Start verification again.',
        'Try again',
        'Not now',
      ]);
      expect(flow.launchProviderFlow).not.toHaveBeenCalled();
    });

    it('launches SumSub from the primary button and shows the fox while it opens', async () => {
      pendingLaunch();
      const screen = launch('retry', ['document_required']);

      fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.PRIMARY));

      await waitFor(() =>
        expect(flow.launchProviderFlow).toHaveBeenCalledWith({
          vendor: 'kalshi',
          locale: 'en',
        }),
      );
      expect(
        screen.getByTestId(KalshiOnboardingTestIds.LOADER),
      ).toBeOnTheScreen();
      expect(screen.queryByTestId(KalshiOnboardingTestIds.PRIMARY)).toBeNull();
    });

    it('returns to the retry screen when the user closes SumSub early', async () => {
      flow.launchProviderFlow.mockResolvedValue('abandoned');
      const screen = launch('retry', ['selfie_resubmit']);

      fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.PRIMARY));

      await waitFor(() =>
        expect(
          screen.getByTestId(KalshiOnboardingTestIds.PRIMARY),
        ).toBeOnTheScreen(),
      );
      expect(flow.launchProviderFlow).toHaveBeenCalledTimes(1);
      expect(screen.onBack).not.toHaveBeenCalled();
      expect(visibleText(screen)).toEqual([
        'Let’s fix a few details',
        'Redo your face scan to finish verifying.',
        'Redo face scan',
        'Not now',
      ]);
    });

    it('leaves the flow from Not now without launching', () => {
      const screen = launch('retry', ['document_required']);

      fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.SECONDARY));

      expect(screen.onBack).toHaveBeenCalledTimes(1);
      expect(flow.launchProviderFlow).not.toHaveBeenCalled();
    });

    it('leaves the flow from the back button without launching', () => {
      const screen = launch('retry', ['document_required']);

      fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.BACK));

      expect(screen.onBack).toHaveBeenCalledTimes(1);
      expect(flow.launchProviderFlow).not.toHaveBeenCalled();
    });

    it('shows the retry screen again, without a second launch, when SumSub still wants something after a submission', async () => {
      const screen = launch('retry', ['poa_required']);

      fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.PRIMARY));

      await waitFor(() =>
        expect(
          screen.getByTestId(KycPendingV2SelectorsIDs.CONTAINER),
        ).toBeOnTheScreen(),
      );
      // A retry right after a submission is treated as kyc-api lagging, so
      // move off retry first; the retry below then shows the retry screen.
      screen.rerender(
        <SumSubStep onBack={screen.onBack} status="pending" />,
      );
      screen.rerender(
        <SumSubStep
          onBack={screen.onBack}
          status="retry"
          reasons={['poa_required']}
        />,
      );

      expect(flow.launchProviderFlow).toHaveBeenCalledTimes(1);
      expect(flow.refreshStep).not.toHaveBeenCalled();
      expect(screen.onBack).not.toHaveBeenCalled();
      expect(visibleText(screen)).toEqual([
        'One more step to verify',
        'Upload proof of address to finish verifying.',
        'Upload document',
        'Not now',
      ]);
    });

    it('keeps the retry screen and offers another try when SumSub cannot open', async () => {
      flow.launchProviderFlow.mockResolvedValue('failed');
      const screen = launch('retry', ['document_required']);

      fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.PRIMARY));

      await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
      expect(Alert.alert).toHaveBeenCalledWith(
        "Couldn't start verification",
        'Something went wrong opening identity verification. Please try again.',
        expect.any(Array),
      );
      expect(retryButtons().map((button) => button.text)).toEqual([
        'Cancel',
        'Try again',
      ]);
      await waitFor(() =>
        expect(
          screen.getByTestId(KalshiOnboardingTestIds.PRIMARY),
        ).toBeOnTheScreen(),
      );

      await pressAlertButton(1);

      await waitFor(() =>
        expect(flow.launchProviderFlow).toHaveBeenCalledTimes(2),
      );
    });

    it('keeps the retry screen and offers another try when opening SumSub throws', async () => {
      const launchCall = pendingLaunch();
      const screen = launch('retry', ['document_required']);

      fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.PRIMARY));
      await waitFor(() => expect(flow.launchProviderFlow).toHaveBeenCalled());
      await act(async () => {
        launchCall.reject(new Error('network'));
      });

      await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
      await waitFor(() =>
        expect(
          screen.getByTestId(KalshiOnboardingTestIds.PRIMARY),
        ).toBeOnTheScreen(),
      );
      expect(flow.refreshStep).not.toHaveBeenCalled();
    });

    it('leaves the flow from the dialog', async () => {
      flow.launchProviderFlow.mockResolvedValue('failed');
      const screen = launch('retry', ['document_required']);

      fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.PRIMARY));
      await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
      await pressAlertButton(0);

      expect(screen.onBack).toHaveBeenCalledTimes(1);
    });

    it('returns to the retry screen after another try is closed early', async () => {
      flow.launchProviderFlow
        .mockResolvedValueOnce('failed')
        .mockResolvedValueOnce('abandoned');
      const screen = launch('retry', ['document_required']);

      fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.PRIMARY));
      await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
      await pressAlertButton(1);

      await waitFor(() =>
        expect(flow.launchProviderFlow).toHaveBeenCalledTimes(2),
      );
      await waitFor(() =>
        expect(
          screen.getByTestId(KalshiOnboardingTestIds.PRIMARY),
        ).toBeOnTheScreen(),
      );
      expect(screen.onBack).not.toHaveBeenCalled();
    });

    it('stays quiet when the launch is cancelled', async () => {
      const launchCall = pendingLaunch();
      const screen = launch('retry', ['document_required']);

      fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.PRIMARY));
      await waitFor(() => expect(flow.launchProviderFlow).toHaveBeenCalled());
      await act(async () => {
        launchCall.reject(new MfaFlowError('flow_cancelled'));
      });

      expect(Alert.alert).not.toHaveBeenCalled();
      expect(screen.onBack).not.toHaveBeenCalled();
    });
  });
});
