import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import { AccessibilityInfo } from 'react-native';
import { strings } from '../../../../../locales/i18n';
import Routes from '../../../../constants/navigation/Routes';
import {
  selectInternalEvmAccounts,
  selectSelectedInternalAccount,
} from '../../../../selectors/accountsController';
import {
  selectAccountToGroupMap,
  selectSelectedAccountGroupId,
} from '../../../../selectors/multichainAccounts/accountTreeController';
import { renderShortAddress } from '../../../../util/address';
import Logger from '../../../../util/Logger';
import Engine from '../../../Engine';
import { cancelDeeplinkProcessedTrace } from '../../../Performance/DeeplinkPerformance';
import ReduxService from '../../../redux';
import { executeDeeplinkIntent } from '../../utils/executeDeeplinkIntent';
import {
  createActivityDetailsDeeplinkIntent,
  handleWalletActivityPush,
} from './handleActivityDetailsUrl';

jest.mock('../../../Engine', () => ({
  __esModule: true,
  default: {
    context: {
      AccountTreeController: {
        setSelectedAccountGroupByAccountId: jest.fn(),
      },
    },
  },
}));

jest.mock('../../../redux', () => ({
  __esModule: true,
  default: {
    store: {
      getState: jest.fn(),
    },
  },
}));

jest.mock('../../../../selectors/accountsController', () => ({
  selectInternalEvmAccounts: jest.fn(),
  selectSelectedInternalAccount: jest.fn(),
}));

jest.mock(
  '../../../../selectors/multichainAccounts/accountTreeController',
  () => ({
    selectAccountToGroupMap: jest.fn(),
    selectSelectedAccountGroupId: jest.fn(),
  }),
);

jest.mock('../../utils/executeDeeplinkIntent', () => ({
  executeDeeplinkIntent: jest.fn(),
}));

jest.mock('../../../Performance/DeeplinkPerformance', () => ({
  cancelDeeplinkProcessedTrace: jest.fn(),
}));

jest.mock('../../../../util/Logger', () => ({
  __esModule: true,
  default: {
    error: jest.fn(),
  },
}));

const mockGetState = jest.mocked(ReduxService.store.getState);
const mockSelectInternalEvmAccounts = jest.mocked(selectInternalEvmAccounts);
const mockSelectSelectedInternalAccount = jest.mocked(
  selectSelectedInternalAccount,
);
const mockSelectAccountToGroupMap = jest.mocked(selectAccountToGroupMap);
const mockSelectSelectedAccountGroupId = jest.mocked(
  selectSelectedAccountGroupId,
);
const mockSetSelectedAccountGroupByAccountId = jest.mocked(
  Engine.context.AccountTreeController.setSelectedAccountGroupByAccountId,
);
const mockExecuteDeeplinkIntent = jest.mocked(executeDeeplinkIntent);
const mockCancelProcessed = jest.mocked(cancelDeeplinkProcessedTrace);
const mockLoggerError = jest.mocked(Logger.error);
const mockToast = jest.mocked(toast);

describe('handleActivityDetailsUrl', () => {
  const accountA = {
    id: 'account-a',
    address: '0x1111111111111111111111111111111111111111',
    metadata: { name: 'Main EVM' },
  };
  const accountB = {
    id: 'account-b',
    address: '0x2222222222222222222222222222222222222222',
    metadata: { name: 'Savings EVM' },
  };
  const groupA = {
    id: 'entropy:wallet-1/0' as const,
    metadata: { name: 'Account 1' },
  };
  const groupB = {
    id: 'entropy:wallet-1/1' as const,
    metadata: { name: 'Account 2' },
  };
  const txHash = `0x${'aB'.repeat(32)}`;

  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(jest.fn());
    mockGetState.mockReturnValue({} as ReturnType<typeof mockGetState>);
    mockSelectInternalEvmAccounts.mockReturnValue([
      accountA,
      accountB,
    ] as unknown as ReturnType<typeof selectInternalEvmAccounts>);
    mockSelectSelectedInternalAccount.mockReturnValue(
      accountA as unknown as ReturnType<typeof selectSelectedInternalAccount>,
    );
    mockSelectAccountToGroupMap.mockReturnValue({
      [accountA.id]: groupA,
      [accountB.id]: groupB,
    } as unknown as ReturnType<typeof selectAccountToGroupMap>);
    mockSelectSelectedAccountGroupId.mockReturnValue(groupA.id);
    mockExecuteDeeplinkIntent.mockResolvedValue(undefined);
  });

  describe('createActivityDetailsDeeplinkIntent', () => {
    it('builds a main-stack ActivityDetails intent without switching when the notified account group is already active', () => {
      const intent = createActivityDetailsDeeplinkIntent({
        activityDetailsPath: `?chainId=eip155:137&txHash=${txHash}&accountAddress=${accountA.address}`,
      });

      expect(intent).toStrictEqual({
        target: {
          type: 'main-stack',
          routeName: Routes.ACTIVITY_DETAILS,
          params: {
            chainId: 'eip155:137',
            txIdentifier: txHash.toLowerCase(),
          },
        },
      });
      expect(mockToast).not.toHaveBeenCalled();
    });

    it('does not attach prepare when a non-EVM account in the same group is selected', () => {
      mockSelectSelectedInternalAccount.mockReturnValue({
        id: 'account-a-sol',
        address: 'So11111111111111111111111111111111111111112',
      } as unknown as ReturnType<typeof selectSelectedInternalAccount>);

      const intent = createActivityDetailsDeeplinkIntent({
        activityDetailsPath: `?chainId=eip155:1&txHash=${txHash}&accountAddress=${accountA.address}`,
      });

      expect(intent?.prepare).toBeUndefined();
      expect(mockToast).not.toHaveBeenCalled();
    });

    it('silently switches to the notified EVM account group and shows a toast with the group name', async () => {
      const intent = createActivityDetailsDeeplinkIntent({
        activityDetailsPath: `?chainId=eip155:1&txHash=${txHash}&accountAddress=${accountB.address.toUpperCase()}`,
      });
      const expectedTitle = strings(
        'notifications.switched_account_toast_title',
        { accountName: 'Account 2' },
      );
      const expectedDescription = strings(
        'notifications.switched_account_toast_description',
      );

      expect(intent).not.toBeNull();
      expect(mockSetSelectedAccountGroupByAccountId).not.toHaveBeenCalled();
      expect(mockToast).not.toHaveBeenCalled();

      await intent?.prepare?.();

      expect(mockSetSelectedAccountGroupByAccountId).toHaveBeenCalledWith(
        accountB.id,
      );
      expect(mockToast).toHaveBeenCalledWith({
        title: expectedTitle,
        description: expectedDescription,
        severity: ToastSeverity.Default,
        hasNoTimeout: false,
        showCloseButton: false,
      });
      expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
        `${expectedTitle}. ${expectedDescription}`,
      );
    });

    it('falls back to the account metadata name for the toast when group name is missing', async () => {
      mockSelectAccountToGroupMap.mockReturnValue({});

      const intent = createActivityDetailsDeeplinkIntent({
        activityDetailsPath: `?chainId=eip155:1&txHash=${txHash}&accountAddress=${accountB.address}`,
      });
      await intent?.prepare?.();

      expect(mockToast).toHaveBeenCalledWith({
        title: strings('notifications.switched_account_toast_title', {
          accountName: 'Savings EVM',
        }),
        description: strings(
          'notifications.switched_account_toast_description',
        ),
        severity: ToastSeverity.Default,
        hasNoTimeout: false,
        showCloseButton: false,
      });
    });

    it('falls back to the shortened address for the toast when both group and account names are missing', async () => {
      mockSelectAccountToGroupMap.mockReturnValue({});
      mockSelectInternalEvmAccounts.mockReturnValue([
        accountA,
        { id: accountB.id, address: accountB.address, metadata: { name: '' } },
      ] as unknown as ReturnType<typeof selectInternalEvmAccounts>);

      const intent = createActivityDetailsDeeplinkIntent({
        activityDetailsPath: `?chainId=eip155:1&txHash=${txHash}&accountAddress=${accountB.address}`,
      });
      await intent?.prepare?.();

      expect(mockToast).toHaveBeenCalledWith({
        title: strings('notifications.switched_account_toast_title', {
          accountName: renderShortAddress(accountB.address),
        }),
        description: strings(
          'notifications.switched_account_toast_description',
        ),
        severity: ToastSeverity.Default,
        hasNoTimeout: false,
        showCloseButton: false,
      });
    });

    it('ignores toast errors when Toaster is not mounted yet', async () => {
      mockToast.mockImplementationOnce(() => {
        throw new Error('Toaster not mounted');
      });

      const intent = createActivityDetailsDeeplinkIntent({
        activityDetailsPath: `?chainId=eip155:1&txHash=${txHash}&accountAddress=${accountB.address}`,
      });

      await expect(
        Promise.resolve(intent?.prepare?.()),
      ).resolves.toBeUndefined();
      expect(mockSetSelectedAccountGroupByAccountId).toHaveBeenCalledWith(
        accountB.id,
      );
    });

    it('returns null when accountAddress does not belong to any owned EVM account', () => {
      const intent = createActivityDetailsDeeplinkIntent({
        activityDetailsPath: `?chainId=eip155:1&txHash=${txHash}&accountAddress=0x${'9'.repeat(40)}`,
      });

      expect(intent).toBeNull();
      expect(mockSetSelectedAccountGroupByAccountId).not.toHaveBeenCalled();
    });

    it.each([
      { name: 'missing params', path: '' },
      {
        name: 'zero chainId',
        path: `?chainId=eip155:0&txHash=${txHash}&accountAddress=${accountA.address}`,
      },
      {
        name: 'decimal chainId',
        path: `?chainId=137&txHash=${txHash}&accountAddress=${accountA.address}`,
      },
      {
        name: 'non-EVM chainId',
        path: `?chainId=solana:mainnet&txHash=${txHash}&accountAddress=${accountA.address}`,
      },
      {
        name: 'short txHash',
        path: `?chainId=eip155:1&txHash=0x123&accountAddress=${accountA.address}`,
      },
      {
        name: 'missing accountAddress',
        path: `?chainId=eip155:1&txHash=${txHash}`,
      },
      {
        name: 'malformed accountAddress',
        path: `?chainId=eip155:1&txHash=${txHash}&accountAddress=not-an-address`,
      },
    ])('returns null for $name', ({ path }) => {
      const result = createActivityDetailsDeeplinkIntent({
        activityDetailsPath: path,
      });

      expect(result).toBeNull();
    });
  });

  describe('handleWalletActivityPush', () => {
    const handled = jest.fn();

    it('returns the resolved intent in resolve mode without executing navigation', () => {
      const result = handleWalletActivityPush({
        activityDetailsPath: `?chainId=eip155:137&txHash=${txHash}&accountAddress=${accountA.address}`,
        mode: 'resolve',
        handled,
        processedTraceToken: 5,
      });

      expect(result).toStrictEqual({
        target: {
          type: 'main-stack',
          routeName: Routes.ACTIVITY_DETAILS,
          params: {
            chainId: 'eip155:137',
            txIdentifier: txHash.toLowerCase(),
          },
        },
      });
      expect(handled).toHaveBeenCalledTimes(1);
      expect(mockExecuteDeeplinkIntent).not.toHaveBeenCalled();
    });

    it('cancels the processed trace and returns false when unresolved in execute mode', () => {
      const result = handleWalletActivityPush({
        activityDetailsPath: `?chainId=eip155:1&txHash=${txHash}&accountAddress=0x${'9'.repeat(40)}`,
        mode: 'execute',
        handled,
        processedTraceToken: 7,
      });

      expect(result).toBe(false);
      expect(handled).not.toHaveBeenCalled();
      expect(mockExecuteDeeplinkIntent).not.toHaveBeenCalled();
      expect(mockCancelProcessed).toHaveBeenCalledWith({
        reason: 'unresolved',
        traceToken: 7,
      });
    });

    it('executes the resolved intent in execute mode', async () => {
      const result = handleWalletActivityPush({
        activityDetailsPath: `?chainId=eip155:1&txHash=${txHash}&accountAddress=${accountB.address}`,
        mode: 'execute',
        handled,
        processedTraceToken: 9,
      });
      await new Promise<void>((resolve) => setImmediate(resolve));

      expect(result).toBe(true);
      expect(handled).toHaveBeenCalledTimes(1);
      expect(mockExecuteDeeplinkIntent).toHaveBeenCalledTimes(1);
      expect(mockCancelProcessed).not.toHaveBeenCalled();
    });

    it('cancels the processed trace when executeDeeplinkIntent rejects', async () => {
      const failure = new Error('nav failed');
      mockExecuteDeeplinkIntent.mockRejectedValueOnce(failure);

      handleWalletActivityPush({
        activityDetailsPath: `?chainId=eip155:1&txHash=${txHash}&accountAddress=${accountB.address}`,
        mode: 'execute',
        handled,
        processedTraceToken: 9,
      });
      await new Promise<void>((resolve) => setImmediate(resolve));

      expect(mockLoggerError).toHaveBeenCalledWith(
        failure,
        'DeepLinkManager: error in wallet activity push flow',
      );
      expect(mockCancelProcessed).toHaveBeenCalledWith({
        reason: 'error',
        traceToken: 9,
      });
    });
  });
});
