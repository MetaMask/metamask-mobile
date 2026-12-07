import React from 'react';
import { Modal, Platform } from 'react-native';
import { FullWindowOverlay } from 'react-native-screens';
import { act, fireEvent } from '@testing-library/react-native';
import { strings } from '../../../../../../locales/i18n';
import Routes from '../../../../../constants/navigation/Routes';
import NavigationService from '../../../../../core/NavigationService';
import { navigateToSupportConsent } from '../../../../../util/support';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import { ProvisionalPaymentTransition } from '../../utils/proSubscriptionPaymentStatus';
import { openContactSupportWebview } from '../../../../UI/Rewards/utils/openContactSupportWebview';
import PaymentFailedSheet from './PaymentFailedSheet';
import { PaymentFailedSheetTestIds } from './PaymentFailedSheet.testIds';

const mockOnCloseBottomSheet = jest.fn((callback?: () => void) => callback?.());
const mockNavigate = jest.fn();
const mockOnClose = jest.fn();
let mockAttachSheetRef = true;

jest.mock('../../../../../util/support', () => ({
  navigateToSupportConsent: jest.fn(),
}));
jest.mock('../../../../UI/Rewards/utils/openContactSupportWebview', () => ({
  openContactSupportWebview: jest.fn(),
}));

jest.mock('../../../../../core/NavigationService', () => ({
  __esModule: true,
  default: {
    navigation: {
      navigate: (...args: unknown[]) => mockNavigate(...args),
    },
  },
}));

jest.mock('../../../../../util/haptics', () => ({
  playNotification: jest.fn().mockResolvedValue(undefined),
  NotificationMoment: {
    Error: 'error',
  },
}));

jest.mock('@metamask/design-system-react-native', () => {
  const actual = jest.requireActual('@metamask/design-system-react-native');
  const ReactActual = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');

  const MockBottomSheet = ReactActual.forwardRef(
    (
      {
        children,
        testID,
      }: {
        children: React.ReactNode;
        testID?: string;
      },
      ref: React.Ref<{ onCloseBottomSheet: (cb?: () => void) => void } | null>,
    ) => {
      ReactActual.useImperativeHandle(ref, () =>
        mockAttachSheetRef
          ? {
              onCloseBottomSheet: mockOnCloseBottomSheet,
              onOpenBottomSheet: jest.fn(),
            }
          : null,
      );

      return ReactActual.createElement(View, { testID }, children);
    },
  );

  return {
    ...actual,
    BottomSheet: MockBottomSheet,
  };
});

describe('PaymentFailedSheet', () => {
  const originalPlatformOS = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    mockAttachSheetRef = true;
  });

  afterEach(() => {
    Platform.OS = originalPlatformOS;
  });

  // The sheet has to leave the Main tree. Jest cannot place a native window
  // above the root stack, so these tests assert the host ConfirmMembershipApproval
  // uses for the same constraint.
  it('renders the sheet inside a FullWindowOverlay on iOS', () => {
    Platform.OS = 'ios';

    const { UNSAFE_queryByType } = renderWithProvider(
      <PaymentFailedSheet
        transition={ProvisionalPaymentTransition.Failed}
        onClose={mockOnClose}
      />,
    );

    expect(UNSAFE_queryByType(FullWindowOverlay)).not.toBeNull();
    expect(UNSAFE_queryByType(Modal)).toBeNull();
  });

  it('renders the sheet inside a transparent Modal on Android', () => {
    Platform.OS = 'android';

    const { UNSAFE_getByType, UNSAFE_queryByType } = renderWithProvider(
      <PaymentFailedSheet
        transition={ProvisionalPaymentTransition.Failed}
        onClose={mockOnClose}
      />,
    );

    expect(UNSAFE_queryByType(FullWindowOverlay)).toBeNull();
    expect(UNSAFE_getByType(Modal).props).toEqual(
      expect.objectContaining({ visible: true, transparent: true }),
    );
  });

  it('closes the sheet when the Android back button is pressed', () => {
    Platform.OS = 'android';
    const { UNSAFE_getByType } = renderWithProvider(
      <PaymentFailedSheet
        transition={ProvisionalPaymentTransition.Failed}
        onClose={mockOnClose}
      />,
    );

    act(() => {
      UNSAFE_getByType(Modal).props.onRequestClose();
    });

    expect(mockOnClose).toHaveBeenCalledTimes(1);
  });

  it('renders the failed payment copy', () => {
    const { getByTestId } = renderWithProvider(
      <PaymentFailedSheet
        transition={ProvisionalPaymentTransition.Failed}
        onClose={mockOnClose}
      />,
    );

    expect(getByTestId(PaymentFailedSheetTestIds.TITLE)).toHaveTextContent(
      strings('pro_subscription.payment.failed_title'),
    );
    expect(getByTestId(PaymentFailedSheetTestIds.BODY)).toHaveTextContent(
      strings('pro_subscription.payment.failed_body'),
    );
    expect(getByTestId(PaymentFailedSheetTestIds.TRY_AGAIN)).toHaveTextContent(
      strings('pro_subscription.payment.try_again'),
    );
  });

  it('does not offer Contact support for a failed payment', () => {
    const { queryByTestId } = renderWithProvider(
      <PaymentFailedSheet
        transition={ProvisionalPaymentTransition.Failed}
        onClose={mockOnClose}
      />,
    );

    expect(
      queryByTestId(PaymentFailedSheetTestIds.CONTACT_SUPPORT),
    ).not.toBeOnTheScreen();
  });

  it('opens add money when Try again is pressed', () => {
    const { getByTestId } = renderWithProvider(
      <PaymentFailedSheet
        transition={ProvisionalPaymentTransition.Failed}
        onClose={mockOnClose}
      />,
    );

    fireEvent.press(getByTestId(PaymentFailedSheetTestIds.TRY_AGAIN));

    expect(mockOnClose).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(Routes.MONEY.MODALS.ROOT, {
      screen: Routes.MONEY.MODALS.ADD_MONEY_SHEET,
    });
  });

  it('skips Add money if the plan ends during dismissal', () => {
    mockOnCloseBottomSheet.mockImplementationOnce(() => undefined);
    const { getByTestId, rerender } = renderWithProvider(
      <PaymentFailedSheet
        transition={ProvisionalPaymentTransition.Failed}
        onClose={mockOnClose}
      />,
    );
    fireEvent.press(getByTestId(PaymentFailedSheetTestIds.TRY_AGAIN));
    const [finishDismissal] = mockOnCloseBottomSheet.mock.calls[0];

    rerender(
      <PaymentFailedSheet
        transition={ProvisionalPaymentTransition.Ended}
        onClose={mockOnClose}
      />,
    );
    act(() => finishDismissal?.());

    expect(mockOnClose).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('renders the ended membership copy', () => {
    const { getByTestId } = renderWithProvider(
      <PaymentFailedSheet
        transition={ProvisionalPaymentTransition.Ended}
        onClose={mockOnClose}
      />,
    );

    expect(getByTestId(PaymentFailedSheetTestIds.TITLE)).toHaveTextContent(
      strings('pro_subscription.payment.ended_title'),
    );
    expect(getByTestId(PaymentFailedSheetTestIds.BODY)).toHaveTextContent(
      strings('pro_subscription.payment.ended_body'),
    );
    expect(getByTestId(PaymentFailedSheetTestIds.TRY_AGAIN)).toHaveTextContent(
      strings('pro_subscription.payment.join_again'),
    );
    expect(
      getByTestId(PaymentFailedSheetTestIds.CONTACT_SUPPORT),
    ).toHaveTextContent(strings('pro_hub.membership.contact_support'));
  });

  it('stays closable if a close request runs before the sheet ref attaches', () => {
    mockAttachSheetRef = false;
    const { getByTestId, rerender } = renderWithProvider(
      <PaymentFailedSheet
        transition={ProvisionalPaymentTransition.Failed}
        onClose={mockOnClose}
      />,
    );
    fireEvent.press(getByTestId(PaymentFailedSheetTestIds.CLOSE));
    mockAttachSheetRef = true;
    rerender(
      <PaymentFailedSheet
        transition={ProvisionalPaymentTransition.Failed}
        onClose={mockOnClose}
      />,
    );

    fireEvent.press(getByTestId(PaymentFailedSheetTestIds.CLOSE));

    expect(mockOnCloseBottomSheet).toHaveBeenCalledTimes(1);
    expect(mockOnClose).toHaveBeenCalledTimes(1);
  });

  it('waits for dismissal before starting support consent', () => {
    mockOnCloseBottomSheet.mockImplementationOnce(() => undefined);
    const { getByTestId } = renderWithProvider(
      <PaymentFailedSheet
        transition={ProvisionalPaymentTransition.Ended}
        onClose={mockOnClose}
      />,
      undefined,
      false,
    );

    fireEvent.press(getByTestId(PaymentFailedSheetTestIds.CONTACT_SUPPORT));

    expect(mockOnCloseBottomSheet).toHaveBeenCalledTimes(1);
    expect(navigateToSupportConsent).not.toHaveBeenCalled();
  });

  it('opens the consent-selected URL in the support webview via NavigationService', async () => {
    const url = 'https://support.metamask.io/?source=mobile';
    const { getByTestId } = renderWithProvider(
      <PaymentFailedSheet
        transition={ProvisionalPaymentTransition.Ended}
        onClose={mockOnClose}
      />,
      undefined,
      false,
    );

    fireEvent.press(getByTestId(PaymentFailedSheetTestIds.CONTACT_SUPPORT));
    const [consentNavigation, openSupportUrl] = jest.mocked(
      navigateToSupportConsent,
    ).mock.calls[0];

    await openSupportUrl(url);

    expect(mockOnClose).toHaveBeenCalledTimes(1);
    expect(consentNavigation).toBe(NavigationService.navigation);
    expect(openContactSupportWebview).toHaveBeenCalledWith(
      NavigationService.navigation,
      url,
    );
  });

  it('opens checkout when Join again is pressed', () => {
    const { getByTestId } = renderWithProvider(
      <PaymentFailedSheet
        transition={ProvisionalPaymentTransition.Ended}
        onClose={mockOnClose}
      />,
    );

    fireEvent.press(getByTestId(PaymentFailedSheetTestIds.TRY_AGAIN));

    expect(mockOnClose).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(Routes.PRO_SUBSCRIPTION.ROOT);
  });
});
