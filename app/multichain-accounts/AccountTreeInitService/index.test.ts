import { AccountTreeInitService } from './index';

jest.mock('../../lib/Money/feature-flags', () => ({
  isMoneyAccountEnabled: jest.fn(),
}));

const mockIsMoneyAccountEnabled = jest.requireMock(
  '../../lib/Money/feature-flags',
).isMoneyAccountEnabled as jest.Mock;

const mockAccountsEnsureReady = jest.fn();
const mockAccountTreeEnsureReady = jest.fn();
const mockAccountTreeClearState = jest.fn();
const mockMoneyAccountInit = jest.fn();
const mockMoneyAccountClearState = jest.fn();
jest.mock('../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      AccountsController: {
        ensureReady: jest
          .fn()
          .mockImplementation(() => mockAccountsEnsureReady()),
      },
      AccountTreeController: {
        ensureReady: jest
          .fn()
          .mockImplementation(() => mockAccountTreeEnsureReady()),
        clearState: jest
          .fn()
          .mockImplementation(() => mockAccountTreeClearState()),
      },
      MoneyAccountController: {
        init: jest.fn().mockImplementation(() => mockMoneyAccountInit()),
        clearState: jest
          .fn()
          .mockImplementation(() => mockMoneyAccountClearState()),
      },
      RemoteFeatureFlagController: {
        state: { remoteFeatureFlags: {} },
      },
    },
  },
}));

describe('AccountTreeInitService', () => {
  let service: AccountTreeInitService;

  beforeEach(() => {
    service = new AccountTreeInitService();
    jest.clearAllMocks();
    mockIsMoneyAccountEnabled.mockReturnValue(true);
  });

  describe('initializeAccountTree', () => {
    it('waits for Accounts reconciliation before starting the account tree', async () => {
      let resolveAccounts!: () => void;
      mockAccountsEnsureReady.mockReturnValueOnce(
        new Promise<void>((resolve) => {
          resolveAccounts = resolve;
        }),
      );

      const initialization = service.initializeAccountTree();

      expect(mockAccountTreeEnsureReady).not.toHaveBeenCalled();
      resolveAccounts();
      await initialization;
      expect(mockAccountTreeEnsureReady).toHaveBeenCalledTimes(1);
    });

    it('waits for the account tree before initializing money accounts', async () => {
      let resolveTree!: () => void;
      mockAccountTreeEnsureReady.mockReturnValueOnce(
        new Promise<void>((resolve) => {
          resolveTree = resolve;
        }),
      );

      const initialization = service.initializeAccountTree();
      await Promise.resolve();

      expect(mockAccountTreeEnsureReady).toHaveBeenCalledTimes(1);
      expect(mockMoneyAccountInit).not.toHaveBeenCalled();
      resolveTree();
      await initialization;
      expect(mockMoneyAccountInit).toHaveBeenCalledTimes(1);
    });

    it('calls MoneyAccountController.init when the flag is enabled', async () => {
      mockIsMoneyAccountEnabled.mockReturnValue(true);

      await service.initializeAccountTree();

      expect(mockMoneyAccountInit).toHaveBeenCalled();
    });

    it('does not call MoneyAccountController.init when the flag is disabled', async () => {
      mockIsMoneyAccountEnabled.mockReturnValue(false);

      await service.initializeAccountTree();

      expect(mockMoneyAccountInit).not.toHaveBeenCalled();
    });
  });

  describe('clearState', () => {
    it('calls AccountTreeController.clearState', async () => {
      await service.clearState();
      expect(mockAccountTreeClearState).toHaveBeenCalled();
    });
  });
});
