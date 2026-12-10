/* eslint-disable @typescript-eslint/no-explicit-any */
import React from 'react';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import { IconName } from '@metamask/design-system-react-native';
import renderWithProvider from '../../../../util/test/renderWithProvider';
import Routes from '../../../../constants/navigation/Routes';
import {
  __mockRiveTriggerInput,
  __resetRiveMocks,
} from '../../../../__mocks__/rive-app-react-native';
import {
  HardwareWalletsSwapsState,
  HardwareWalletsSwapsStatus,
  HardwareWalletsSwapsStepKind,
  HardwareWalletsSwapsStepStatus,
  HardwareWalletsSwapsEventType,
} from './HardwareWalletsSwaps.state';
import { HardwareWalletsSwaps } from './HardwareWalletsSwaps';
import { HardwareWalletsSwapsSelectorsIDs } from './HardwareWalletsSwaps.testIds';
import { BridgeEntryPoint } from './flowStrategy';
import { BRIDGE_QUOTE_RESPONSE_MIGRATION_PHASE } from '../../../../constants/bridge';
import { HardwareWalletType } from '@metamask/hw-wallet-sdk';
import { selectSourceWalletAddress } from '../../../../selectors/bridge';
import { updateHardwareWalletsSwaps } from '../../../../core/redux/slices/bridge';
import type { BridgeToken } from '../../../../components/UI/Bridge/types';
import type { QuoteParams } from '../../Bridge/providers/SwapQuotesProvider/utils';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
type TransitionEndHandler = (event?: { data?: { closing?: boolean } }) => void;
const mockAddListener = jest.fn<() => void, [string, TransitionEndHandler]>(
  () => jest.fn(),
);
let mockIsFocused = true;
const mockRouteParams: Record<string, any> = {};

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: mockNavigate,
    goBack: mockGoBack,
    addListener: mockAddListener,
  }),
  useRoute: () => ({ params: mockRouteParams }),
  useIsFocused: () => mockIsFocused,
}));

jest.mock('@rive-app/react-native', () =>
  jest.requireActual('../../../../__mocks__/rive-app-react-native'),
);

jest.mock(
  '../../../../animations/generic_hardware_wallet.riv',
  () => 'mockGenericHardwareWalletRiv',
);

jest.mock('../../QRHardware/AnimatedQRCode', () => ({
  __esModule: true,
  default: () => null,
}));

const mockCancelCurrentBatch = jest.fn();
const mockUseHwBatchSignTracker = jest.fn((_options?: unknown) => ({
  cancelCurrentBatch: mockCancelCurrentBatch,
  confirmationTxId: undefined,
}));
jest.mock('./useHwBatchSignTracker', () => ({
  useHwBatchSignTracker: (options: unknown) =>
    mockUseHwBatchSignTracker(options),
}));

const mockSubmitBridgeTx = jest.fn();
const mockUseSubmitBridgeTx = jest.fn(() => ({
  submitBridgeTx: mockSubmitBridgeTx,
}));
jest.mock('../../../../util/bridge/hooks/useSubmitBridgeTx', () => ({
  __esModule: true,
  default: () => mockUseSubmitBridgeTx(),
}));

const WALLET_ADDRESS = '0x1234567890abcdef1234567890abcdef12345678';
jest.mock('../../../../selectors/bridge', () => ({
  ...jest.requireActual('../../../../selectors/bridge'),
  selectSourceWalletAddress: jest.fn(),
}));
let mockBridgeQuoteParams: QuoteParams = {};
const mockUseBridgeSession = jest.fn(() => ({
  quoteParams: mockBridgeQuoteParams,
}));
jest.mock('../../Bridge/hooks/useBridgeSession', () => ({
  useBridgeSession: (): { quoteParams: QuoteParams } => mockUseBridgeSession(),
}));

const mockEnsureDeviceReady = jest.fn();
const mockSetPendingOperationAddress = jest.fn();
const mockSetForceHideBottomSheet = jest.fn();
const mockConnectionState = { status: 'disconnected' };
const mockPendingScanRequest = {
  type: 'sign',
  request: {
    requestId: 'test-request-id',
    payload: { type: 'eth-sign-request', cbor: 'aabbccdd' },
  },
};
const mockHardwareWalletState = {
  walletType: null as string | null,
  pendingScanRequest: null as typeof mockPendingScanRequest | null,
};
jest.mock('../../../../core/HardwareWallet', () => ({
  useHardwareWallet: () => ({
    connectionState: mockConnectionState,
    walletType: mockHardwareWalletState.walletType,
    ensureDeviceReady: mockEnsureDeviceReady,
    setPendingOperationAddress: mockSetPendingOperationAddress,
    setForceHideBottomSheet: mockSetForceHideBottomSheet,
    qr: {
      pendingScanRequest: mockHardwareWalletState.pendingScanRequest,
      isSigningQRObject: false,
      setRequestCompleted: jest.fn(),
      isRequestCompleted: jest.fn(),
      cancelQRScanRequestIfPresent: jest.fn(),
    },
  }),
}));

jest.mock('../../../../core/HardwareWallet/helpers', () => ({
  getDeviceIdForAddress: jest.fn().mockResolvedValue('ledger-device-id'),
  getHardwareWalletTypeForAddress: jest.fn().mockReturnValue('ledger'),
  getHardwareWalletTypeName: jest.fn().mockReturnValue('Ledger'),
  // Keep the real rule under test here.
  requiresBlindSigningForTransaction: jest.requireActual(
    '../../../../core/HardwareWallet/helpers',
  ).requiresBlindSigningForTransaction,
}));

jest.mock('../../../../core/Ledger/Ledger', () => ({
  getDeviceId: jest.fn(),
}));
const { getDeviceId: mockGetDeviceId } = jest.requireMock(
  '../../../../core/Ledger/Ledger',
);

jest.mock('../../../../core/Engine', () => ({
  controllerMessenger: {
    subscribe: jest.fn(),
    unsubscribe: jest.fn(),
  },
  acceptPendingApproval: jest.fn().mockResolvedValue(undefined),
  context: {
    BridgeController: { resetState: jest.fn() },
    BridgeStatusController: {
      submitTx: jest.fn(),
      submitIntent: jest.fn(),
    },
  },
}));
const mockAccept = (
  jest.requireMock('../../../../core/Engine') as {
    acceptPendingApproval: jest.Mock;
  }
).acceptPendingApproval;
const {
  context: { BridgeStatusController: mockBridgeStatusController },
} = jest.requireMock('../../../../core/Engine');
const mockEngineSubmitTx: jest.Mock = mockBridgeStatusController.submitTx;
const mockEngineSubmitIntent: jest.Mock =
  mockBridgeStatusController.submitIntent;

const MOCK_APPROVAL_REQUEST = {
  id: 'test-approval-id',
  type: 'transaction',
  requestData: { origin: 'metamask' },
};
let mockApprovalRequestValue: typeof MOCK_APPROVAL_REQUEST | undefined =
  MOCK_APPROVAL_REQUEST;
jest.mock('../../../Views/confirmations/hooks/useApprovalRequest', () => ({
  __esModule: true,
  default: () => ({ approvalRequest: mockApprovalRequestValue }),
}));

jest.mock('@metamask/design-system-react-native', () => {
  const actual = jest.requireActual('@metamask/design-system-react-native');
  return {
    ...actual,
    toast: Object.assign(jest.fn(), {
      dismiss: jest.fn(),
    }),
  };
});

const SOURCE_AMOUNT = '100';
const SOURCE_TOKEN_SYMBOL = 'USDC';

function step(
  kind: HardwareWalletsSwapsStepKind,
  status: HardwareWalletsSwapsStepStatus,
  address?: string,
) {
  return { kind, status, ...(address ? { address } : {}) };
}

const { Approval, Transaction } = HardwareWalletsSwapsStepKind;
const {
  Waiting: StepWaiting,
  Signing,
  Signed,
  Rejected: StepRejected,
} = HardwareWalletsSwapsStepStatus;

const rejectedApprovalStep = step(Approval, StepRejected);

const defaultSteps = [
  step(Approval, StepWaiting),
  step(Transaction, StepWaiting),
];

const signedSteps = [step(Approval, Signed), step(Transaction, Signed)];

const signingStep = step(Approval, Signing);

const defaultBridgeState: HardwareWalletsSwapsState = {
  status: HardwareWalletsSwapsStatus.Waiting,
  currentStep: 0,
  totalSteps: 2,
  disconnectedStep: null,
  steps: defaultSteps,
};

const SUBMITTED_STATE: Partial<HardwareWalletsSwapsState> = {
  status: HardwareWalletsSwapsStatus.Submitted,
  currentStep: 1,
  steps: signedSteps,
};

const DISCONNECTED_STATE: Partial<HardwareWalletsSwapsState> = {
  status: HardwareWalletsSwapsStatus.Disconnected,
  disconnectedStep: 0,
  steps: defaultSteps,
};

const renderScreen = (
  hardwareWalletsSwaps: Partial<HardwareWalletsSwapsState>,
) =>
  renderWithProvider(<HardwareWalletsSwaps />, {
    state: {
      bridge: {
        hardwareWalletsSwaps: {
          ...defaultBridgeState,
          ...hardwareWalletsSwaps,
        },
      },
    },
  });

const DEST_AMOUNT = '95.5';
const DEST_TOKEN_SYMBOL = 'ETH';
const SOURCE_TOKEN: BridgeToken = {
  address: '0x15d34AAf54267DB7D7c367839Aaf71A00a2C6A65',
  symbol: SOURCE_TOKEN_SYMBOL,
  decimals: 6,
  chainId: '0x1',
};
const DEST_TOKEN: BridgeToken = {
  address: '0x0000000000000000000000000000000000000000',
  symbol: DEST_TOKEN_SYMBOL,
  decimals: 18,
  chainId: '0x1',
};

// Parametrized session/quote state for the swap-title tests; overrides select
// the shape (same-chain swap, cross-chain bridge, or locked-quote).
type BridgeSessionOverrides = Partial<
  Record<'sourceAmount' | 'destAmount', string | undefined> &
    Record<'sourceToken' | 'destToken', BridgeToken>
>;

const renderWithDestToken = (
  hw: Partial<HardwareWalletsSwapsState>,
  overrides: BridgeSessionOverrides = {},
): ReturnType<typeof renderWithProvider> => {
  const sourceAmount =
    'sourceAmount' in overrides ? overrides.sourceAmount : SOURCE_AMOUNT;
  const sourceToken =
    'sourceToken' in overrides ? overrides.sourceToken : SOURCE_TOKEN;
  const destToken = 'destToken' in overrides ? overrides.destToken : DEST_TOKEN;
  const destAmount =
    'destAmount' in overrides ? overrides.destAmount : DEST_AMOUNT;

  mockBridgeQuoteParams = {
    ...mockBridgeQuoteParams,
    srcAmount: sourceAmount,
    srcToken: sourceToken,
    destToken,
  };
  if (
    destAmount !== undefined &&
    mockRouteParams.submissionParams &&
    !mockRouteParams.submissionParams.postTradeModalParams
  ) {
    mockRouteParams.submissionParams = {
      ...mockRouteParams.submissionParams,
      quoteResponse: {
        ...mockRouteParams.submissionParams.quoteResponse,
        quote: {
          ...mockRouteParams.submissionParams.quoteResponse.quote,
          dest: { normalizedAmount: destAmount },
        },
      },
    };
  }

  return renderWithProvider(<HardwareWalletsSwaps />, {
    state: {
      bridge: {
        hardwareWalletsSwaps: {
          ...defaultBridgeState,
          ...hw,
        },
      },
    },
  });
};

// Same-chain swap store: dest token on the SAME chainId as the source token.
const renderSwapScreen = (hw: Partial<HardwareWalletsSwapsState>) =>
  renderWithDestToken(hw);

// Cross-chain bridge store: dest token on a DIFFERENT chainId than the source.
const renderCrossChainScreen = (hw: Partial<HardwareWalletsSwapsState>) =>
  renderWithDestToken(hw, { destToken: { ...DEST_TOKEN, chainId: '0x89' } });

const MOCK_SUBMISSION_PARAMS = {
  quoteResponse: { quote: { srcChainId: 1 } } as any,
  location: undefined,
  transactionActiveAbTests: undefined,
};

// Confirm-time-locked dest data, mirroring useBridgeConfirm's route params:
// postTradeModalParams carries the locked quote amounts/tokens to the HW screen.
const LOCKED_SOURCE_AMOUNT = '10';
const LOCKED_DEST_AMOUNT = '9.9';
const LOCKED_SOURCE_TOKEN: BridgeToken = {
  address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
  symbol: 'USDC',
  decimals: 6,
  chainId: '0x1',
};
const LOCKED_DEST_TOKEN: BridgeToken = {
  address: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
  symbol: 'USDT',
  decimals: 6,
  chainId: '0x1',
};

function mockRouteSubmissionParamsWithLockedDest() {
  mockRouteParams.submissionParams = {
    ...MOCK_SUBMISSION_PARAMS,
    postTradeModalParams: {
      sourceAmount: LOCKED_SOURCE_AMOUNT,
      destAmount: LOCKED_DEST_AMOUNT,
      sourceToken: LOCKED_SOURCE_TOKEN,
      destToken: LOCKED_DEST_TOKEN,
    },
  };
}

// Production store shape: destToken IS set, but state.destAmount is never
// populated (only PostTradeBottomSheet resets it to undefined).
const renderLockedQuoteScreen = (hw: Partial<HardwareWalletsSwapsState>) =>
  renderWithDestToken(hw, {
    sourceAmount: LOCKED_SOURCE_AMOUNT,
    sourceToken: LOCKED_SOURCE_TOKEN,
    destAmount: undefined,
    destToken: LOCKED_DEST_TOKEN,
  });

function mockRouteSubmissionParams(
  value: typeof MOCK_SUBMISSION_PARAMS | null = MOCK_SUBMISSION_PARAMS,
) {
  mockRouteParams.submissionParams = value;
}

function signAllSteps(store: any) {
  [
    HardwareWalletsSwapsStepKind.Approval,
    HardwareWalletsSwapsStepKind.Transaction,
  ].forEach((stepKind) =>
    store.dispatch(
      updateHardwareWalletsSwaps({
        type: HardwareWalletsSwapsEventType.Signed,
        payload: { stepKind },
      }),
    ),
  );
}

function dispatchRejection(store: any) {
  store.dispatch(
    updateHardwareWalletsSwaps({
      type: HardwareWalletsSwapsEventType.Rejected,
      payload: { stepKind: HardwareWalletsSwapsStepKind.Approval },
    }),
  );
}

function getBridgeStatus(store: any) {
  return store.getState().bridge.hardwareWalletsSwaps.status;
}

/** Renders the screen, waits for the mount submit, then dispatches a rejection. */
async function renderAndReject(): Promise<
  Pick<ReturnType<typeof renderScreen>, 'getByTestId' | 'store'>
> {
  const { getByTestId, store } = renderScreen({});
  await waitFor(() => {
    expect(mockSubmitBridgeTx).toHaveBeenCalledTimes(1);
  });
  await act(async () => dispatchRejection(store));
  await waitFor(() => {
    expect(getBridgeStatus(store)).toBe(HardwareWalletsSwapsStatus.Rejected);
  });
  return { getByTestId, store };
}

async function flushPromises() {
  await act(async () => {
    await Promise.resolve();
  });
}

const STATUS_RENDERING_CASES = [
  {
    name: 'submitted',
    state: SUBMITTED_STATE,
    expectedTitle: 'Transaction submitted',
    visibleButton: HardwareWalletsSwapsSelectorsIDs.DONE_BUTTON,
    hiddenButton: HardwareWalletsSwapsSelectorsIDs.CANCEL_BUTTON,
  },
  {
    name: 'rejected',
    state: {
      status: HardwareWalletsSwapsStatus.Rejected,
      steps: [rejectedApprovalStep, defaultSteps[1]],
    },
    expectedTitle: 'You rejected this transaction on your device',
    visibleButton: HardwareWalletsSwapsSelectorsIDs.TRY_AGAIN_BUTTON,
    hiddenButton: HardwareWalletsSwapsSelectorsIDs.RECONNECT_BUTTON,
  },
  {
    name: 'failed',
    state: {
      status: HardwareWalletsSwapsStatus.Failed,
      steps: defaultSteps,
    },
    expectedTitle: 'Transaction failed',
    visibleButton: HardwareWalletsSwapsSelectorsIDs.TRY_AGAIN_BUTTON,
    hiddenButton: HardwareWalletsSwapsSelectorsIDs.RECONNECT_BUTTON,
  },
  {
    name: 'disconnected',
    state: DISCONNECTED_STATE,
    expectedTitle: 'Device disconnected',
    visibleButton: HardwareWalletsSwapsSelectorsIDs.RECONNECT_BUTTON,
    hiddenButton: HardwareWalletsSwapsSelectorsIDs.TRY_AGAIN_BUTTON,
  },
  {
    name: 'cancelled',
    state: {
      status: HardwareWalletsSwapsStatus.Cancelled,
      steps: defaultSteps,
    },
    expectedTitle: null,
    visibleButton: HardwareWalletsSwapsSelectorsIDs.CANCEL_BUTTON,
    hiddenButton: HardwareWalletsSwapsSelectorsIDs.DONE_BUTTON,
  },
  {
    name: 'idle',
    state: {
      status: HardwareWalletsSwapsStatus.Idle,
      currentStep: 0,
      totalSteps: 0,
      steps: [],
    },
    expectedTitle: null,
    visibleButton: HardwareWalletsSwapsSelectorsIDs.CANCEL_BUTTON,
    hiddenButton: HardwareWalletsSwapsSelectorsIDs.DONE_BUTTON,
  },
];

const SEND_FROM = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266';
const SEND_GAS_TOKEN_ADDRESS = '0x90F79bf6EB2c4f870365E785982E1f101E93b906';
const SEND_RECIPIENT = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8';

const preparedTxMeta = {
  id: 'send-prepared-tx',
  type: 'simpleSend',
  status: 'unapproved',
  chainId: '0x1',
  txParams: {
    from: SEND_FROM,
    to: SEND_RECIPIENT,
    value: '0x0',
    data: '0x',
  },
  batchTransactions: [
    {
      data: '0x',
      to: SEND_GAS_TOKEN_ADDRESS,
      maxFeePerGas: '0x1',
      maxPriorityFeePerGas: '0x1',
    },
  ],
} as any;

function setSendRouteParams(opts?: {
  withGasToken?: boolean;
  withApproval?: boolean;
}) {
  Object.keys(mockRouteParams).forEach((k) => delete mockRouteParams[k]);
  mockRouteParams.flow = 'send';
  mockRouteParams.preparedTxMeta = preparedTxMeta;
  mockRouteParams.displayContext = {
    amount: '7',
    tokenSymbol: 'DAI',
    gasTokenSymbol: 'DAI',
    recipient: SEND_RECIPIENT,
  };
  if (opts?.withGasToken) {
    mockRouteParams.gasTokenAddress = SEND_GAS_TOKEN_ADDRESS;
  }
  if (opts?.withApproval) {
    mockApprovalRequestValue = MOCK_APPROVAL_REQUEST;
    mockRouteParams.approvalRequestId = MOCK_APPROVAL_REQUEST.id;
  } else {
    mockApprovalRequestValue = undefined;
  }
}

// Pre-built Sendbundle progress: [Transaction, FeeTransfer] both Waiting.
const sendbundleWaitingSteps = [
  step(HardwareWalletsSwapsStepKind.Transaction, StepWaiting),
  step(HardwareWalletsSwapsStepKind.FeeTransfer, StepWaiting),
];

const plainSendWaitingSteps = [
  step(HardwareWalletsSwapsStepKind.Transaction, StepWaiting),
];

function renderSendScreen(state: Partial<HardwareWalletsSwapsState>) {
  return renderWithProvider(<HardwareWalletsSwaps />, {
    state: {
      bridge: {
        hardwareWalletsSwaps: {
          ...defaultBridgeState,
          totalSteps: 2,
          steps: sendbundleWaitingSteps,
          ...state,
        },
      },
    },
  });
}

describe('HardwareWalletsSwaps', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    __resetRiveMocks();
    mockHardwareWalletState.walletType = null;
    mockHardwareWalletState.pendingScanRequest = null;
    mockApprovalRequestValue = MOCK_APPROVAL_REQUEST;
    mockIsFocused = true;
    mockBridgeQuoteParams = {
      srcAmount: SOURCE_AMOUNT,
      srcToken: SOURCE_TOKEN,
      destToken: undefined,
      walletAddress: WALLET_ADDRESS,
    };
    jest.mocked(selectSourceWalletAddress).mockReturnValue(WALLET_ADDRESS);
    mockUseBridgeSession.mockImplementation(() => ({
      quoteParams: mockBridgeQuoteParams,
    }));
    Object.keys(mockRouteParams).forEach((key) => delete mockRouteParams[key]);
    mockRouteSubmissionParams();
    mockEnsureDeviceReady.mockResolvedValue(true);
    mockGetDeviceId.mockResolvedValue('ledger-device-id');
    mockSubmitBridgeTx.mockReturnValue(new Promise(() => undefined));
    mockEngineSubmitTx.mockReturnValue(new Promise(() => undefined));
    mockEngineSubmitIntent.mockReturnValue(new Promise(() => undefined));
    mockConnectionState.status = 'disconnected';
  });

  describe('rendering', () => {
    it('renders the waiting state with step counter title', () => {
      const { getByTestId } = renderScreen({});

      expect(
        getByTestId(HardwareWalletsSwapsSelectorsIDs.CONTAINER),
      ).toBeDefined();
      expect(
        getByTestId(HardwareWalletsSwapsSelectorsIDs.TITLE).props.children,
      ).toContain('(1/2)');
    });

    it('renders signing title when step is actively signing', () => {
      const { getByTestId } = renderScreen({
        steps: [signingStep, defaultSteps[1]],
      });

      expect(
        getByTestId(HardwareWalletsSwapsSelectorsIDs.TITLE).props.children,
      ).toContain('(1/2)');
      expect(
        getByTestId(`${HardwareWalletsSwapsSelectorsIDs.SIGNING_SPINNER}-0`),
      ).toBeDefined();
    });

    it.each(STATUS_RENDERING_CASES)(
      'renders the $name state with correct title and buttons',
      ({ state, expectedTitle, visibleButton, hiddenButton }) => {
        const { getByTestId, queryByTestId } = renderScreen(state as any);

        if (expectedTitle) {
          expect(
            getByTestId(HardwareWalletsSwapsSelectorsIDs.TITLE).props.children,
          ).toBe(expectedTitle);
        }
        expect(getByTestId(visibleButton)).toBeDefined();
        expect(queryByTestId(hiddenButton)).toBeNull();
      },
    );
  });

  describe('QR wallet titles', () => {
    beforeEach(() => {
      mockHardwareWalletState.walletType = HardwareWalletType.Qr;
    });

    it('renders scan-based display title on the first tx of a 2-tx flow', () => {
      const { getByTestId } = renderScreen({
        currentStep: 0,
        totalSteps: 2,
        steps: [signingStep, defaultSteps[1]],
      });

      expect(
        getByTestId(HardwareWalletsSwapsSelectorsIDs.TITLE).props.children,
      ).toBe('Step 1 of 4: Scan this QR code with your wallet');
    });

    it('renders scan-based display title on the second tx of a 2-tx flow', () => {
      const { getByTestId } = renderScreen({
        currentStep: 1,
        totalSteps: 2,
        steps: [step(Approval, Signed), signingStep],
      });

      expect(
        getByTestId(HardwareWalletsSwapsSelectorsIDs.TITLE).props.children,
      ).toBe('Step 3 of 4: Scan this QR code with your wallet');
    });

    it('renders scan-based display title for a single-tx flow', () => {
      const { getByTestId } = renderScreen({
        currentStep: 0,
        totalSteps: 1,
        steps: [signingStep],
      });

      expect(
        getByTestId(HardwareWalletsSwapsSelectorsIDs.TITLE).props.children,
      ).toBe('Step 1 of 2: Scan this QR code with your wallet');
    });
  });

  describe('QR wallet scan button', () => {
    beforeEach(() => {
      mockHardwareWalletState.walletType = HardwareWalletType.Qr;
      mockHardwareWalletState.pendingScanRequest = mockPendingScanRequest;
    });

    it('shows "Scan final QR code" on the last tx of a 2-tx flow', () => {
      const { getByText } = renderScreen({
        currentStep: 1,
        totalSteps: 2,
        steps: [step(Approval, Signed), signingStep],
      });

      expect(getByText('Scan final QR code')).toBeDefined();
    });

    it('shows "Scan next QR code" on a non-final tx of a 2-tx flow', () => {
      const { getByText, queryByText } = renderScreen({
        currentStep: 0,
        totalSteps: 2,
        steps: [signingStep, defaultSteps[1]],
      });

      expect(getByText('Scan next QR code')).toBeDefined();
      expect(queryByText('Scan final QR code')).toBeNull();
    });

    it('passes scan-based step numbering to the QR scanner screen', () => {
      const { getByTestId } = renderScreen({
        currentStep: 0,
        totalSteps: 2,
        steps: [signingStep, defaultSteps[1]],
      });

      fireEvent.press(
        getByTestId(HardwareWalletsSwapsSelectorsIDs.SCAN_NEXT_QR_BUTTON),
      );

      expect(mockNavigate).toHaveBeenCalledWith(Routes.BRIDGE.HW_QR_SCANNER, {
        currentStep: 2,
        totalSteps: 4,
      });
    });
  });

  describe('animation triggers', () => {
    it.each([
      {
        status: HardwareWalletsSwapsStatus.Waiting,
        steps: defaultSteps,
        expectedTrigger: 'reset',
      },
      {
        status: HardwareWalletsSwapsStatus.Waiting,
        steps: [signingStep, defaultSteps[1]],
        expectedTrigger: 'reset',
      },
      {
        status: HardwareWalletsSwapsStatus.Rejected,
        steps: [rejectedApprovalStep, defaultSteps[1]],
        expectedTrigger: 'error',
      },
      {
        status: HardwareWalletsSwapsStatus.Failed,
        steps: defaultSteps,
        expectedTrigger: 'error',
      },
      {
        status: HardwareWalletsSwapsStatus.Submitted,
        currentStep: 1,
        steps: signedSteps,
        expectedTrigger: 'found',
      },
      {
        status: HardwareWalletsSwapsStatus.Idle,
        currentStep: 0,
        totalSteps: 0,
        steps: [],
        expectedTrigger: 'not_found',
      },
      {
        status: HardwareWalletsSwapsStatus.Cancelled,
        steps: defaultSteps,
        expectedTrigger: 'wallet_disconnected',
      },
      {
        status: HardwareWalletsSwapsStatus.Disconnected,
        disconnectedStep: 0,
        steps: defaultSteps,
        expectedTrigger: 'wallet_disconnected',
      },
    ])(
      'fires the $expectedTrigger animation trigger for $status status',
      (progressState) => {
        renderScreen(progressState);

        expect(__mockRiveTriggerInput).toHaveBeenCalledWith(
          progressState.expectedTrigger,
        );
      },
    );
  });

  describe('step rows', () => {
    it('renders step titles for all step statuses', () => {
      const { getByText } = renderScreen({
        steps: [signingStep, step(Transaction, Signed)],
      });

      expect(
        getByText(`Approve ${SOURCE_AMOUNT} ${SOURCE_TOKEN_SYMBOL}`),
      ).toBeDefined();
      expect(
        getByText(`Sent ${SOURCE_AMOUNT} ${SOURCE_TOKEN_SYMBOL}`),
      ).toBeDefined();
    });

    it('renders approved and send titles for signed approval + waiting transaction', () => {
      const { getByText } = renderScreen({
        currentStep: 1,
        steps: [step(Approval, Signed), step(Transaction, StepWaiting)],
      });

      expect(
        getByText(`Approved ${SOURCE_AMOUNT} ${SOURCE_TOKEN_SYMBOL}`),
      ).toBeDefined();
      expect(
        getByText(`Send ${SOURCE_AMOUNT} ${SOURCE_TOKEN_SYMBOL}`),
      ).toBeDefined();
    });

    it('renders swap titles when dest token is on the SAME chainId (same-chain swap wiring)', () => {
      const { getByText, queryByText } = renderSwapScreen({
        currentStep: 1,
        steps: [step(Approval, Signed), step(Transaction, StepWaiting)],
      });

      expect(
        getByText(`Approved ${SOURCE_AMOUNT} ${SOURCE_TOKEN_SYMBOL}`),
      ).toBeDefined();
      expect(
        getByText(
          `Swap ${SOURCE_AMOUNT} ${SOURCE_TOKEN_SYMBOL} for ${DEST_AMOUNT} ${DEST_TOKEN_SYMBOL}`,
        ),
      ).toBeDefined();
      expect(queryByText(/Send /)).toBeNull();
    });

    it('renders swap titles from the confirm-time-locked route dest data when store destAmount is unset (production repro)', () => {
      mockRouteSubmissionParamsWithLockedDest();

      const { getByText, queryByText } = renderLockedQuoteScreen({
        currentStep: 1,
        steps: [step(Approval, Signed), step(Transaction, StepWaiting)],
      });

      expect(
        getByText(
          `Swap ${LOCKED_SOURCE_AMOUNT} USDC for ${LOCKED_DEST_AMOUNT} USDT`,
        ),
      ).toBeDefined();
      expect(queryByText(/Send /)).toBeNull();
    });

    it('renders swapped title for a signed transaction step on a same-chain swap', () => {
      const { getByText } = renderSwapScreen({
        steps: [step(Approval, StepWaiting), step(Transaction, Signed)],
      });

      expect(
        getByText(
          `Swapped ${SOURCE_AMOUNT} ${SOURCE_TOKEN_SYMBOL} for ${DEST_AMOUNT} ${DEST_TOKEN_SYMBOL}`,
        ),
      ).toBeDefined();
    });

    it('keeps send titles when dest token is on a DIFFERENT chainId (bridge, not swap)', () => {
      const { getByText, queryByText } = renderCrossChainScreen({
        currentStep: 1,
        steps: [step(Approval, Signed), step(Transaction, StepWaiting)],
      });

      expect(
        getByText(`Send ${SOURCE_AMOUNT} ${SOURCE_TOKEN_SYMBOL}`),
      ).toBeDefined();
      expect(queryByText(/Swap /)).toBeNull();
    });

    it('renders rejected description on rejected step', () => {
      const { getByText } = renderScreen({
        status: HardwareWalletsSwapsStatus.Rejected,
        steps: [rejectedApprovalStep, defaultSteps[1]],
      });

      expect(getByText('Rejected')).toBeDefined();
    });

    it('renders step addresses when provided', () => {
      const { getByText } = renderScreen({
        steps: [
          step(
            Approval,
            StepWaiting,
            '0x3C44CdDdB6a900fa2b585dd29e6B6F907B4c6CDc',
          ),
          step(
            Transaction,
            StepWaiting,
            '0x70997970C51812dc3A010C7d01b50e0d17dc79C8',
          ),
        ],
      });

      // Descriptions render shortened addresses with extension copy.
      expect(getByText('Spender: 0x3c44C...C6cDc')).toBeDefined();
      expect(getByText('To: 0x70997...c79C8')).toBeDefined();
    });

    it('hides description when no address is provided', () => {
      const { queryByText } = renderScreen({});

      expect(queryByText(/Spender/)).toBeNull();
      expect(queryByText(/Recipient/)).toBeNull();
    });
  });

  describe('cancel', () => {
    it('navigates to Bridge view', () => {
      const { getByTestId } = renderScreen({});

      fireEvent.press(
        getByTestId(HardwareWalletsSwapsSelectorsIDs.CANCEL_BUTTON),
      );

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.BRIDGE.BRIDGE_VIEW,
        undefined,
        { pop: true },
      );
    });
  });

  describe('done', () => {
    it('navigates to transactions', () => {
      const { getByTestId } = renderScreen(SUBMITTED_STATE);

      fireEvent.press(
        getByTestId(HardwareWalletsSwapsSelectorsIDs.DONE_BUTTON),
      );

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.TRANSACTIONS_VIEW,
        undefined,
        { pop: true },
      );
    });

    it('resets hardware wallet swaps state', () => {
      const { getByTestId, store } = renderScreen(SUBMITTED_STATE);

      fireEvent.press(
        getByTestId(HardwareWalletsSwapsSelectorsIDs.DONE_BUTTON),
      );

      expect(getBridgeStatus(store)).toBe(HardwareWalletsSwapsStatus.Idle);
    });

    it('treats header close as done after submission', () => {
      const { UNSAFE_getByProps, store } = renderScreen(SUBMITTED_STATE);

      fireEvent.press(UNSAFE_getByProps({ iconName: IconName.Close }));

      expect(mockCancelCurrentBatch).not.toHaveBeenCalled();
      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.TRANSACTIONS_VIEW,
        undefined,
        { pop: true },
      );
      expect(getBridgeStatus(store)).toBe(HardwareWalletsSwapsStatus.Idle);
    });
  });

  describe('retry', () => {
    it.each([
      {
        name: 'rejected',
        status: HardwareWalletsSwapsStatus.Rejected,
        steps: [rejectedApprovalStep, defaultSteps[1]],
      },
      {
        name: 'failed',
        status: HardwareWalletsSwapsStatus.Failed,
        steps: defaultSteps,
      },
    ])(
      'retries submission in place from $name state',
      async ({ status, steps }) => {
        const { getByTestId, store } = renderScreen({ status, steps });

        await act(async () => {
          fireEvent.press(
            getByTestId(HardwareWalletsSwapsSelectorsIDs.TRY_AGAIN_BUTTON),
          );
        });

        expect(mockNavigate).not.toHaveBeenCalled();
        expect(getBridgeStatus(store)).toBe(HardwareWalletsSwapsStatus.Waiting);
      },
    );

    it('retries in place on try again after rejection dispatch', async () => {
      const { getByTestId, store } = renderScreen({});

      await waitFor(() => {
        expect(mockSubmitBridgeTx).toHaveBeenCalledTimes(1);
      });
      await act(async () => dispatchRejection(store));
      await waitFor(() => {
        expect(getBridgeStatus(store)).toBe(
          HardwareWalletsSwapsStatus.Rejected,
        );
      });

      await act(async () => {
        fireEvent.press(
          getByTestId(HardwareWalletsSwapsSelectorsIDs.TRY_AGAIN_BUTTON),
        );
      });

      expect(mockNavigate).not.toHaveBeenCalled();
      expect(getBridgeStatus(store)).toBe(HardwareWalletsSwapsStatus.Waiting);
    });

    it('re-checks blind signing before resubmitting on try again', async () => {
      const { getByTestId } = await renderAndReject();
      mockEnsureDeviceReady.mockClear();
      mockSubmitBridgeTx.mockClear();
      await act(async () => {
        fireEvent.press(
          getByTestId(HardwareWalletsSwapsSelectorsIDs.TRY_AGAIN_BUTTON),
        );
      });
      await waitFor(() => {
        expect(mockEnsureDeviceReady).toHaveBeenCalledWith('ledger-device-id', {
          requireBlindSigning: true,
        });
      });
      await waitFor(() => {
        expect(mockSubmitBridgeTx).toHaveBeenCalledWith(MOCK_SUBMISSION_PARAMS);
      });
    });

    it('does not resubmit on try again when blind signing check fails', async () => {
      const { getByTestId, store } = await renderAndReject();
      mockEnsureDeviceReady.mockResolvedValue(false);
      mockSubmitBridgeTx.mockClear();
      await act(async () => {
        fireEvent.press(
          getByTestId(HardwareWalletsSwapsSelectorsIDs.TRY_AGAIN_BUTTON),
        );
      });
      await waitFor(() => {
        expect(getBridgeStatus(store)).toBe(HardwareWalletsSwapsStatus.Failed);
      });
      expect(mockSubmitBridgeTx).not.toHaveBeenCalled();
    });
  });

  describe('reconnect', () => {
    it('dispatches RETRY when reconnect is pressed with valid connection', async () => {
      mockConnectionState.status = 'connected';

      const { getByTestId, store } = renderScreen(DISCONNECTED_STATE);

      await act(async () => {
        fireEvent.press(
          getByTestId(HardwareWalletsSwapsSelectorsIDs.RECONNECT_BUTTON),
        );
      });

      expect(getBridgeStatus(store)).toBe(HardwareWalletsSwapsStatus.Waiting);
    });

    it('restarts the flow when reconnect is pressed from disconnected connection state', async () => {
      const { getByTestId, store } = renderScreen(DISCONNECTED_STATE);

      await act(async () => {
        fireEvent.press(
          getByTestId(HardwareWalletsSwapsSelectorsIDs.RECONNECT_BUTTON),
        );
      });

      expect(getBridgeStatus(store)).toBe(HardwareWalletsSwapsStatus.Waiting);
      await waitFor(() => {
        expect(mockEnsureDeviceReady).toHaveBeenCalledWith('ledger-device-id', {
          requireBlindSigning: true,
        });
      });
      await waitFor(() => {
        expect(mockSubmitBridgeTx).toHaveBeenCalledWith(MOCK_SUBMISSION_PARAMS);
      });
      expect(mockSubmitBridgeTx).toHaveBeenCalledTimes(1);
    });
  });

  describe('submission', () => {
    it('checks blind signing before submitting bridge transaction on mount', async () => {
      mockRouteSubmissionParams();

      renderScreen({});

      await waitFor(() => {
        expect(mockEnsureDeviceReady).toHaveBeenCalledWith('ledger-device-id', {
          requireBlindSigning: true,
        });
      });
      await waitFor(() => {
        expect(mockSubmitBridgeTx).toHaveBeenCalledWith(MOCK_SUBMISSION_PARAMS);
      });
      // Bridge flow now wires the DMK session before submitting, mirroring
      // submitSendFlow. ensureDeviceReady must run AND must happen before
      // submitBridgeTx so the keyring has a live session when it signs.
      expect(mockEnsureDeviceReady).toHaveBeenCalledTimes(1);
      const [ensureCallOrder] = mockEnsureDeviceReady.mock.invocationCallOrder;
      const [submitCallOrder] = mockSubmitBridgeTx.mock.invocationCallOrder;
      expect(submitCallOrder).toBeGreaterThan(ensureCallOrder);
    });

    it('awaits ensureDeviceReady before calling submitBridgeTx', async () => {
      // Block ensureDeviceReady until we release it, so we can prove
      // submitBridgeTx is gated on its resolution rather than racing.
      let releaseDeviceReady: () => void = () => undefined;
      mockEnsureDeviceReady.mockImplementationOnce(
        () =>
          new Promise<boolean>((resolve) => {
            releaseDeviceReady = () => resolve(true);
          }),
      );

      renderScreen({});

      // ensureDeviceReady has been invoked but is still pending; submitBridgeTx
      // must not have fired yet.
      await waitFor(() => {
        expect(mockEnsureDeviceReady).toHaveBeenCalledTimes(1);
      });
      expect(mockSubmitBridgeTx).not.toHaveBeenCalled();

      releaseDeviceReady();
      await waitFor(() => {
        expect(mockSubmitBridgeTx).toHaveBeenCalledWith(MOCK_SUBMISSION_PARAMS);
      });
    });

    it('dispatches TRANSACTION_FAILED and skips submitBridgeTx when ensureDeviceReady returns false', async () => {
      mockEnsureDeviceReady.mockResolvedValueOnce(false);

      const { store } = renderScreen({});

      await waitFor(() => {
        expect(getBridgeStatus(store)).toBe(HardwareWalletsSwapsStatus.Failed);
      });
      expect(mockSubmitBridgeTx).not.toHaveBeenCalled();
    });

    it('does not resubmit after initial submission', async () => {
      renderScreen({});

      await waitFor(() => {
        expect(mockSubmitBridgeTx).toHaveBeenCalledTimes(1);
      });

      mockSubmitBridgeTx.mockClear();
      await act(async () => {
        await Promise.resolve();
      });

      expect(mockSubmitBridgeTx).not.toHaveBeenCalled();
    });

    it('does not resubmit a remounted flow with signed steps', async () => {
      renderScreen({ steps: signedSteps });
      await flushPromises();

      expect(mockSubmitBridgeTx).not.toHaveBeenCalled();
      // No mount-local settlement metadata: preserve toast + Activity.
      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.TRANSACTIONS_VIEW,
        undefined,
        { pop: true },
      );
    });

    it.each([
      {
        name: 'no cached params',
        setup: () => mockRouteSubmissionParams(null),
      },
      {
        name: 'no wallet address',
        setup: (): void => {
          mockBridgeQuoteParams.walletAddress = undefined;
        },
      },
      {
        name: 'submitBridgeTx throws',
        setup: () =>
          mockSubmitBridgeTx.mockRejectedValue(new Error('submission error')),
      },
    ])('dispatches TRANSACTION_FAILED when $name', async ({ setup }) => {
      setup();
      const { store } = renderScreen({});

      await waitFor(() => {
        expect(getBridgeStatus(store)).toBe(HardwareWalletsSwapsStatus.Failed);
      });
    });

    it('does not dispatch TRANSACTION_FAILED when state is already terminal', async () => {
      mockSubmitBridgeTx.mockRejectedValue(new Error('submission error'));

      const { store } = renderScreen({
        status: HardwareWalletsSwapsStatus.Rejected,
        steps: [rejectedApprovalStep, defaultSteps[1]],
      });

      // Initial submit only runs from Waiting — Rejected skips mount submit.
      await act(async () => {
        await Promise.resolve();
      });

      expect(mockSubmitBridgeTx).not.toHaveBeenCalled();
      expect(getBridgeStatus(store)).toBe(HardwareWalletsSwapsStatus.Rejected);
    });
  });

  describe('auto-navigation', () => {
    it('opens post-trade after signing and submission complete', async () => {
      let resolveSubmit!: (value: { id: string; hash: string }) => void;
      mockHardwareWalletState.walletType = HardwareWalletType.Qr;
      mockIsFocused = false;
      mockSubmitBridgeTx.mockReturnValue(
        new Promise((resolve) => {
          resolveSubmit = resolve;
        }),
      );
      const { store } = renderScreen({});

      await waitFor(() => {
        expect(mockSubmitBridgeTx).toHaveBeenCalledTimes(1);
      });
      mockIsFocused = true;
      await act(async () => signAllSteps(store));
      expect(mockNavigate).not.toHaveBeenCalled();

      await act(async () => {
        resolveSubmit({ id: 'tx-id', hash: '0xabc' });
        await Promise.resolve();
      });

      expect(mockNavigate).not.toHaveBeenCalled();
      const transitionEndCall = mockAddListener.mock.calls.find(
        ([event]) => event === 'transitionEnd',
      );
      const transitionEnd = transitionEndCall?.[1] as
        | TransitionEndHandler
        | undefined;
      act(() => transitionEnd?.({ data: { closing: false } }));

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.BRIDGE.BRIDGE_VIEW,
        undefined,
        { pop: true },
      );
      expect(mockNavigate).toHaveBeenCalledWith(Routes.BRIDGE.MODALS.ROOT, {
        screen: Routes.BRIDGE.MODALS.POST_TRADE_MODAL,
        params: expect.objectContaining({
          transactionMetaId: 'tx-id',
          transactionHash: '0xabc',
        }),
      });
    });

    it('opens post-trade after retry signs all txs', async () => {
      mockSubmitBridgeTx
        .mockReturnValueOnce(new Promise(() => undefined))
        .mockResolvedValueOnce({ id: 'tx-id', hash: '0xabc' });
      const { getByTestId, store } = renderScreen({});

      await waitFor(() => {
        expect(mockSubmitBridgeTx).toHaveBeenCalledTimes(1);
      });
      await act(async () => dispatchRejection(store));
      await waitFor(() => {
        expect(getBridgeStatus(store)).toBe(
          HardwareWalletsSwapsStatus.Rejected,
        );
      });

      await act(async () => {
        fireEvent.press(
          getByTestId(HardwareWalletsSwapsSelectorsIDs.TRY_AGAIN_BUTTON),
        );
      });

      await act(async () => {
        signAllSteps(store);
        await Promise.resolve();
      });

      expect(mockNavigate).toHaveBeenCalledWith(Routes.BRIDGE.MODALS.ROOT, {
        screen: Routes.BRIDGE.MODALS.POST_TRADE_MODAL,
        params: expect.objectContaining({ transactionMetaId: 'tx-id' }),
      });
    });

    it('does not auto-navigate for non-Submitted states', () => {
      renderScreen({ steps: [signingStep, defaultSteps[1]] });

      expect(mockNavigate).not.toHaveBeenCalled();
    });
  });

  describe('force-hide bottom sheet', () => {
    it('shows the shared bottom sheet on mount for Ledger (connection phase)', () => {
      mockHardwareWalletState.walletType = HardwareWalletType.Ledger;
      renderScreen({});

      // Not in AwaitingConfirmation → sheet is visible for device selection
      expect(mockSetForceHideBottomSheet).toHaveBeenCalledWith(false);
    });

    it('shows the shared bottom sheet on mount for QR wallets', () => {
      mockHardwareWalletState.walletType = HardwareWalletType.Qr;
      renderScreen({});

      expect(mockSetForceHideBottomSheet).toHaveBeenCalledWith(false);
    });

    it('hides the bottom sheet during AwaitingConfirmation', () => {
      mockHardwareWalletState.walletType = HardwareWalletType.Ledger;
      mockConnectionState.status = 'awaiting_confirmation';
      renderScreen({});

      expect(mockSetForceHideBottomSheet).toHaveBeenCalledWith(true);
    });

    it('restores the bottom sheet on unmount', () => {
      mockHardwareWalletState.walletType = HardwareWalletType.Ledger;
      const { unmount } = renderScreen({});

      mockSetForceHideBottomSheet.mockClear();

      unmount();

      expect(mockSetForceHideBottomSheet).toHaveBeenCalledWith(false);
    });
  });

  describe('send flow', () => {
    afterEach(() => {
      Object.keys(mockRouteParams).forEach((k) => delete mockRouteParams[k]);
      mockRouteSubmissionParams();
      mockApprovalRequestValue = MOCK_APPROVAL_REQUEST;
    });

    it('renders the sendbundle steps [Transaction, FeeTransfer] with paying-network-fee copy', () => {
      setSendRouteParams({ withGasToken: true, withApproval: true });

      const { getByText } = renderSendScreen({
        currentStep: 0,
        totalSteps: 2,
        steps: sendbundleWaitingSteps,
      });

      // FeeTransfer title (Waiting → paying form). StepRow renders the title.
      expect(getByText('Paying network fee with DAI')).toBeDefined();
      // Transaction title (Waiting → Send form). Send-amount copy uses the
      // route-params displayContext, NOT the bridge source selectors.
      expect(getByText('Send 7 DAI')).toBeDefined();
    });

    it('renders the plain-send step [Transaction] without a FeeTransfer', () => {
      setSendRouteParams({ withApproval: true });

      const { queryByText, getByText } = renderSendScreen({
        currentStep: 0,
        totalSteps: 1,
        steps: plainSendWaitingSteps,
      });

      expect(getByText('Send 7 DAI')).toBeDefined();
      expect(queryByText(/Paying network fee/)).toBeNull();
    });

    it('passes the expected sendbundle transaction count to the tracker', () => {
      setSendRouteParams({ withGasToken: true, withApproval: true });

      renderSendScreen({
        currentStep: 0,
        totalSteps: 2,
        steps: sendbundleWaitingSteps,
      });

      expect(mockUseHwBatchSignTracker).toHaveBeenCalledWith(
        expect.objectContaining({
          gasTokenAddress: SEND_GAS_TOKEN_ADDRESS,
          expectedBatchTransactionCount: 2,
        }),
      );
    });

    it('does not pass a bundle transaction count without a gas-token route param', () => {
      setSendRouteParams({ withApproval: true });

      renderSendScreen({
        currentStep: 0,
        totalSteps: 1,
        steps: plainSendWaitingSteps,
      });

      expect(mockUseHwBatchSignTracker).toHaveBeenCalledWith(
        expect.objectContaining({
          gasTokenAddress: undefined,
          expectedBatchTransactionCount: undefined,
        }),
      );
    });

    it('cancel navigates to send flow start (NOT Routes.BRIDGE.BRIDGE_VIEW)', () => {
      setSendRouteParams({ withGasToken: true, withApproval: true });

      const { getByTestId } = renderSendScreen({});

      fireEvent.press(
        getByTestId(HardwareWalletsSwapsSelectorsIDs.CANCEL_BUTTON),
      );

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.SEND.DEFAULT,
        { screen: Routes.SEND.AMOUNT },
        { pop: true },
      );
      expect(mockNavigate).not.toHaveBeenCalledWith(Routes.BRIDGE.BRIDGE_VIEW);
    });

    it('submit calls Engine.acceptPendingApproval with the prepared tx meta', async () => {
      setSendRouteParams({ withGasToken: true, withApproval: true });

      renderSendScreen({});

      await waitFor(() => {
        expect(mockAccept).toHaveBeenCalledWith(
          MOCK_APPROVAL_REQUEST.id,
          expect.objectContaining({
            ...MOCK_APPROVAL_REQUEST.requestData,
            txMeta: preparedTxMeta,
          }),
          {
            waitForResult: true,
            deleteAfterResult: true,
            handleErrors: false,
          },
        );
      });
      // Bridge session and submit hooks must NOT be invoked in send mode.
      expect(mockUseBridgeSession).not.toHaveBeenCalled();
      expect(mockUseSubmitBridgeTx).not.toHaveBeenCalled();
      expect(mockSubmitBridgeTx).not.toHaveBeenCalled();
    });

    it.each([
      {
        name: 'refuses to accept approval when approvalRequestId mismatches (WALLET SAFETY)',
        mutate: () => {
          mockRouteParams.approvalRequestId = 'a-DIFFERENT-id';
        },
      },
      {
        name: 'refuses to accept approval when approvalRequestId is missing from route params (WALLET SAFETY)',
        mutate: () => {
          delete mockRouteParams.approvalRequestId;
        },
      },
    ])('$name', async ({ mutate }) => {
      setSendRouteParams({ withGasToken: true, withApproval: true });
      mutate();
      mockAccept.mockClear();

      const { store } = renderSendScreen({});

      await waitFor(() => {
        expect(getBridgeStatus(store)).toBe(HardwareWalletsSwapsStatus.Failed);
      });

      expect(mockAccept).not.toHaveBeenCalled();
      expect(mockSubmitBridgeTx).not.toHaveBeenCalled();
    });

    it('dispatches TRANSACTION_FAILED when approval request is missing on submit', async () => {
      setSendRouteParams({ withGasToken: true, withApproval: false });

      const { store } = renderSendScreen({});

      await waitFor(() => {
        expect(getBridgeStatus(store)).toBe(HardwareWalletsSwapsStatus.Failed);
      });
      expect(mockSubmitBridgeTx).not.toHaveBeenCalled();
    });

    it('requires blind signing on submit for tokenMethodTransfer sends', async () => {
      preparedTxMeta.type = 'tokenMethodTransfer';
      try {
        setSendRouteParams({ withApproval: true });

        renderSendScreen({});

        await waitFor(() => {
          expect(mockAccept).toHaveBeenCalled();
        });
        expect(mockEnsureDeviceReady).toHaveBeenCalledWith('ledger-device-id', {
          requireBlindSigning: true,
        });
      } finally {
        preparedTxMeta.type = 'simpleSend';
      }
    });

    it('does not require blind signing on submit for simpleSend', async () => {
      const { batchTransactions } = preparedTxMeta;
      delete preparedTxMeta.batchTransactions;
      try {
        setSendRouteParams({ withApproval: true });

        renderSendScreen({});

        await waitFor(() => {
          expect(mockAccept).toHaveBeenCalled();
        });
        expect(mockEnsureDeviceReady).toHaveBeenCalledWith('ledger-device-id', {
          requireBlindSigning: false,
        });
      } finally {
        preparedTxMeta.batchTransactions = batchTransactions;
      }
    });

    it('requires blind signing on submit for simpleSend carrying calldata', async () => {
      preparedTxMeta.txParams.data = '0x123456';
      try {
        setSendRouteParams({ withApproval: true });

        renderSendScreen({});

        await waitFor(() => {
          expect(mockAccept).toHaveBeenCalled();
        });
        expect(mockEnsureDeviceReady).toHaveBeenCalledWith('ledger-device-id', {
          requireBlindSigning: true,
        });
      } finally {
        preparedTxMeta.txParams.data = '0x';
      }
    });
  });

  describe('quick buy flow', () => {
    const renderQuickBuyScreen = (
      hw: Partial<HardwareWalletsSwapsState> = {},
      bridgeStateOverrides: Record<string, unknown> = {},
    ): ReturnType<typeof renderWithProvider> =>
      renderWithProvider(<HardwareWalletsSwaps />, {
        state: {
          bridge: {
            isGasIncludedSTXSendBundleSupported: true,
            ...bridgeStateOverrides,
            hardwareWalletsSwaps: {
              ...defaultBridgeState,
              ...hw,
            },
          },
        },
      });

    beforeEach(() => {
      mockRouteParams.bridgeEntryPoint = BridgeEntryPoint.QuickBuy;
      mockRouteSubmissionParamsWithLockedDest();
    });

    it('submits via BridgeStatusController.submitTx without calling BridgeSessionProvider hooks', async () => {
      mockUseBridgeSession.mockImplementation(() => {
        throw new Error(
          'useBridgeSession must be used within BridgeSessionProvider',
        );
      });

      const { getByText } = renderQuickBuyScreen({
        currentStep: 1,
        steps: [step(Approval, Signed), step(Transaction, StepWaiting)],
      });

      expect(
        getByText(
          `Swap ${LOCKED_SOURCE_AMOUNT} USDC for ${LOCKED_DEST_AMOUNT} USDT`,
        ),
      ).toBeDefined();

      await waitFor(() => {
        expect(mockEngineSubmitTx).toHaveBeenCalledWith({
          accountAddress: WALLET_ADDRESS,
          quoteResponses: [mockRouteParams.submissionParams.quoteResponse],
          isStxEnabled: true,
          tokenSecurityTypeDestination: null,
          inputPrimaryDenomination: 'token_amount',
          migrationPhase: BRIDGE_QUOTE_RESPONSE_MIGRATION_PHASE,
        });
      });
      expect(mockUseBridgeSession).not.toHaveBeenCalled();
      expect(mockUseSubmitBridgeTx).not.toHaveBeenCalled();
      expect(mockSubmitBridgeTx).not.toHaveBeenCalled();
    });

    it('submits intent quotes via BridgeStatusController.submitIntent', async () => {
      const intentQuoteResponse = {
        quote: { srcChainId: 1, intent: { protocol: 'cowswap' } },
      } as any;
      mockRouteParams.submissionParams = {
        ...mockRouteParams.submissionParams,
        quoteResponse: intentQuoteResponse,
      };

      renderQuickBuyScreen({});

      await waitFor(() => {
        expect(mockEngineSubmitIntent).toHaveBeenCalledWith({
          quoteResponse: intentQuoteResponse,
          accountAddress: WALLET_ADDRESS,
          location: undefined,
          abTests: undefined,
          activeAbTests: undefined,
          tokenSecurityTypeDestination: null,
          inputPrimaryDenomination: 'token_amount',
          quotesReceivedContext: undefined,
          migrationPhase: BRIDGE_QUOTE_RESPONSE_MIGRATION_PHASE,
        });
      });
      expect(mockEngineSubmitTx).not.toHaveBeenCalled();
      expect(mockUseBridgeSession).not.toHaveBeenCalled();
      expect(mockUseSubmitBridgeTx).not.toHaveBeenCalled();
    });

    it('submits cleanly when postTradeModalParams are absent', async () => {
      mockRouteSubmissionParams();

      renderQuickBuyScreen({
        currentStep: 1,
        steps: [step(Approval, Signed), step(Transaction, StepWaiting)],
      });

      await waitFor(() => {
        expect(mockEngineSubmitTx).toHaveBeenCalledWith(
          expect.objectContaining({
            accountAddress: WALLET_ADDRESS,
            quoteResponses: [MOCK_SUBMISSION_PARAMS.quoteResponse],
            tokenSecurityTypeDestination: null,
          }),
        );
      });
      expect(mockUseBridgeSession).not.toHaveBeenCalled();
      expect(mockUseSubmitBridgeTx).not.toHaveBeenCalled();
    });

    it('navigates back on cancel without calling bridge session hooks', () => {
      const { getByTestId } = renderQuickBuyScreen({});

      fireEvent.press(
        getByTestId(HardwareWalletsSwapsSelectorsIDs.CANCEL_BUTTON),
      );

      expect(mockGoBack).toHaveBeenCalledTimes(1);
      expect(mockNavigate).not.toHaveBeenCalledWith(Routes.BRIDGE.BRIDGE_VIEW);
      expect(mockUseBridgeSession).not.toHaveBeenCalled();
    });

    it('keeps Send adapter precedence when both flow=send and bridgeEntryPoint=quickBuy are set', async () => {
      setSendRouteParams({ withGasToken: true, withApproval: true });
      mockRouteParams.bridgeEntryPoint = BridgeEntryPoint.QuickBuy;

      renderSendScreen({});

      await waitFor(() => {
        expect(mockAccept).toHaveBeenCalledTimes(1);
      });
      expect(mockUseBridgeSession).not.toHaveBeenCalled();
      expect(mockUseSubmitBridgeTx).not.toHaveBeenCalled();
      expect(mockEngineSubmitTx).not.toHaveBeenCalled();
      expect(mockEngineSubmitIntent).not.toHaveBeenCalled();
    });
  });
});
