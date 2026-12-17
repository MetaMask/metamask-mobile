import React from 'react';
import { Alert } from 'react-native';
import type { ReactTestRendererNode } from 'react-test-renderer';
import type { KycStepStatus } from '@metamask/kyc-controller';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import Engine from '../../../../../../core/Engine';
import { MfaFlowError } from '../../../../../../util/identity/mfa/engine/errors';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import { KalshiOnboardingTestIds } from '../../KalshiOnboarding.testIds';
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

jest.mock('../../../../../../core/EngineService', () => ({
  __esModule: true,
  default: { flushState: jest.fn() },
}));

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

const launch = (
  status?: KycStepStatus,
  reasons?: string[],
  skipRetryScreen?: boolean,
) => {
  const onBack = jest.fn();
  const onSubmitted = jest.fn();
  const screen = renderWithProvider(
    <SumSubStep
      onBack={onBack}
      onSubmitted={onSubmitted}
      status={status}
      reasons={reasons}
      skipRetryScreen={skipRetryScreen}
    />,
  );
  return { ...screen, onBack, onSubmitted };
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
    flow.refreshStep.mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('shows the fox and launches SumSub in the app language', async () => {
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

  it('does not ask kyc-api for the step afterwards', async () => {
    launch();

    await waitFor(() => expect(flow.launchProviderFlow).toHaveBeenCalled());
    expect(flow.refreshStep).not.toHaveBeenCalled();
  });

  it('hands a submission back to the router', async () => {
    const screen = launch();

    await waitFor(() => expect(screen.onSubmitted).toHaveBeenCalledTimes(1));
    expect(screen.onBack).not.toHaveBeenCalled();
    expect(Alert.alert).not.toHaveBeenCalled();
  });

  it.each([
    ['closed early', 'abandoned'],
    ['unable to open', 'failed'],
  ])(
    'does not hand back to the router when SumSub is %s',
    async (_name, outcome) => {
      flow.launchProviderFlow.mockResolvedValue(outcome);
      const screen = launch();

      await waitFor(() => expect(flow.launchProviderFlow).toHaveBeenCalled());
      expect(screen.onSubmitted).not.toHaveBeenCalled();
    },
  );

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

  it('reads the step again and skips the dialog when SumSub cannot open because the step moved on', async () => {
    flow.launchProviderFlow.mockResolvedValue('failed');
    flow.refreshStep.mockResolvedValue({ id: 'decision' });
    const screen = launch();

    await waitFor(() =>
      expect(flow.refreshStep).toHaveBeenCalledWith({ vendor: 'kalshi' }),
    );
    expect(Alert.alert).not.toHaveBeenCalled();
    expect(screen.onBack).not.toHaveBeenCalled();
  });

  it('offers another try when SumSub cannot open and the step is still SumSub', async () => {
    flow.launchProviderFlow.mockResolvedValue('failed');
    flow.refreshStep.mockResolvedValue({ id: 'sumsub' });
    launch();

    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
    expect(flow.refreshStep).toHaveBeenCalledTimes(1);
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
    screen.rerender(
      <SumSubStep onBack={jest.fn()} onSubmitted={screen.onSubmitted} />,
    );

    expect(flow.launchProviderFlow).toHaveBeenCalledTimes(1);
  });

  it('launches on its own for every status but retry', async () => {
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

  describe('when the banner skips the retry screen', () => {
    it.each([
      ['a document', ['document_required']],
      ['a step-up', ['edd_required', 'selfie_required']],
      ['no reason', []],
    ])(
      'launches SumSub on a retry for %s without the retry screen',
      async (_name, reasons) => {
        pendingLaunch();
        const screen = launch('retry', reasons, true);

        expect(
          screen.getByTestId(KalshiOnboardingTestIds.LOADER),
        ).toBeOnTheScreen();
        expect(
          screen.queryByTestId(KalshiOnboardingTestIds.PRIMARY),
        ).toBeNull();
        await waitFor(() =>
          expect(flow.launchProviderFlow).toHaveBeenCalledWith({
            vendor: 'kalshi',
            locale: 'en',
          }),
        );
        expect(flow.launchProviderFlow).toHaveBeenCalledTimes(1);
      },
    );

    it('leaves the flow when the user closes SumSub early', async () => {
      flow.launchProviderFlow.mockResolvedValue('abandoned');
      const screen = launch('retry', ['document_required'], true);

      await waitFor(() => expect(screen.onBack).toHaveBeenCalledTimes(1));
      expect(flow.launchProviderFlow).toHaveBeenCalledTimes(1);
      expect(screen.queryByTestId(KalshiOnboardingTestIds.PRIMARY)).toBeNull();
    });

    it('offers another try when SumSub cannot open, and leaves from the dialog', async () => {
      flow.launchProviderFlow.mockResolvedValue('failed');
      const screen = launch('retry', ['document_required'], true);

      await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
      expect(screen.queryByTestId(KalshiOnboardingTestIds.PRIMARY)).toBeNull();
      await pressAlertButton(0);

      expect(screen.onBack).toHaveBeenCalledTimes(1);
    });

    it('hands a submission back to the router without showing the retry screen', async () => {
      const screen = launch('retry', ['document_resubmit'], true);

      await waitFor(() => expect(screen.onSubmitted).toHaveBeenCalledTimes(1));
      expect(flow.launchProviderFlow).toHaveBeenCalledTimes(1);
      expect(screen.onBack).not.toHaveBeenCalled();
      expect(screen.queryByTestId(KalshiOnboardingTestIds.PRIMARY)).toBeNull();
    });

    it('shows the retry screen, without a second launch, once the router stops skipping it', async () => {
      const screen = launch('retry', ['document_resubmit'], true);

      await waitFor(() => expect(screen.onSubmitted).toHaveBeenCalledTimes(1));
      screen.rerender(
        <SumSubStep
          onBack={screen.onBack}
          onSubmitted={screen.onSubmitted}
          status="retry"
          reasons={['document_resubmit']}
        />,
      );

      expect(
        screen.getByTestId(KalshiOnboardingTestIds.PRIMARY),
      ).toBeOnTheScreen();
      expect(flow.launchProviderFlow).toHaveBeenCalledTimes(1);
    });

    it('does not open SumSub by itself once the retry screen has shown', async () => {
      const screen = launch('retry', ['document_resubmit', 'invalid_address']);

      fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.PRIMARY));
      await waitFor(() =>
        expect(
          screen.getByTestId(KalshiOnboardingTestIds.PRIMARY),
        ).toBeOnTheScreen(),
      );
      screen.rerender(
        <SumSubStep
          onBack={screen.onBack}
          onSubmitted={screen.onSubmitted}
          status="retry"
          reasons={['document_resubmit']}
          skipRetryScreen
        />,
      );

      expect(flow.launchProviderFlow).toHaveBeenCalledTimes(1);
      expect(screen.onBack).not.toHaveBeenCalled();
      expect(
        screen.getByTestId(KalshiOnboardingTestIds.PRIMARY),
      ).toBeOnTheScreen();
    });
  });

  describe('when SumSub still wants something', () => {
    it('shows the retry screen for the reasons and does not launch SumSub', () => {
      const screen = launch('retry', ['document_required']);

      expect(visibleText(screen)).toMatchInlineSnapshot(`
[
  "One more step to verify",
  "Take a photo of your ID and a selfie to finish verifying.",
  "Continue",
  "Not now",
]
`);
      expect(
        screen.getByTestId(KalshiOnboardingTestIds.HERO),
      ).toBeOnTheScreen();
      expect(flow.launchProviderFlow).not.toHaveBeenCalled();
    });

    it('frames a step-up as confirming it is still the user', () => {
      const screen = launch('retry', ['edd_required', 'selfie_required']);

      expect(visibleText(screen)).toMatchInlineSnapshot(`
[
  "Kalshi needs to confirm it’s still you",
  "Take a quick selfie to finish verifying.",
  "Continue",
  "Not now",
]
`);
      expect(flow.launchProviderFlow).not.toHaveBeenCalled();
    });

    it('lists each thing to redo when the reasons need different things', () => {
      const screen = launch('retry', ['document_resubmit', 'invalid_address']);

      expect(visibleText(screen)).toMatchInlineSnapshot(`
[
  "Let’s fix a few things",
  "Kalshi needs these before you can finish verifying.",
  "ID and selfie",
  "Retake the photo of your ID and your selfie to finish verifying.",
  "Home address",
  "Check your home address and enter it again. PO boxes aren’t accepted.",
  "Continue",
  "Not now",
]
`);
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
      expect(visibleText(screen)).toMatchInlineSnapshot(`
[
  "One more step to verify",
  "Take your selfie again to finish verifying.",
  "Continue",
  "Not now",
]
`);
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

    it('hands a submission from Continue back to the router without a second launch', async () => {
      const screen = launch('retry', ['document_resubmit']);

      fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.PRIMARY));

      await waitFor(() => expect(screen.onSubmitted).toHaveBeenCalledTimes(1));
      screen.rerender(
        <SumSubStep
          onBack={screen.onBack}
          onSubmitted={screen.onSubmitted}
          status="retry"
          reasons={['document_resubmit']}
        />,
      );

      expect(flow.launchProviderFlow).toHaveBeenCalledTimes(1);
      expect(flow.refreshStep).not.toHaveBeenCalled();
      expect(screen.onBack).not.toHaveBeenCalled();
      expect(visibleText(screen)).toMatchInlineSnapshot(`
[
  "One more step to verify",
  "Retake the photo of your ID and your selfie to finish verifying.",
  "Continue",
  "Not now",
]
`);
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

    it('skips the dialog when SumSub cannot open because the step moved on', async () => {
      flow.launchProviderFlow.mockResolvedValue('failed');
      flow.refreshStep.mockResolvedValue({ id: 'decision' });
      const screen = launch('retry', ['document_required']);

      fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.PRIMARY));

      await waitFor(() =>
        expect(flow.refreshStep).toHaveBeenCalledWith({ vendor: 'kalshi' }),
      );
      expect(Alert.alert).not.toHaveBeenCalled();
      expect(screen.onBack).not.toHaveBeenCalled();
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
