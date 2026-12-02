import {
  Messenger,
  MessengerActions,
  MessengerEvents,
  MOCK_ANY_NAMESPACE,
  type MockAnyNamespace,
} from '@metamask/messenger';
import { TransactionPayControllerMessenger } from '@metamask/transaction-pay-controller';
import {
  getTransactionPayControllerInitMessenger,
  getTransactionPayControllerMessenger,
  type TransactionPayControllerInitMessenger,
} from './transaction-pay-controller-messenger';

type RootMessenger = Messenger<
  MockAnyNamespace,
  | MessengerActions<TransactionPayControllerMessenger>
  | MessengerActions<TransactionPayControllerInitMessenger>,
  | MessengerEvents<TransactionPayControllerMessenger>
  | MessengerEvents<TransactionPayControllerInitMessenger>
>;

const getRootMessenger = (): RootMessenger =>
  new Messenger({
    namespace: MOCK_ANY_NAMESPACE,
  });

afterEach(() => {
  jest.restoreAllMocks();
});

describe('getTransactionPayControllerMessenger', () => {
  it('returns a messenger instance', () => {
    const rootMessenger = getRootMessenger();

    const result = getTransactionPayControllerMessenger(rootMessenger);

    expect(result).toBeInstanceOf(Messenger);
  });

  it('delegates SentinelApiService:simulateTransactions', () => {
    const rootMessenger = getRootMessenger();
    const delegateSpy = jest.spyOn(rootMessenger, 'delegate');

    getTransactionPayControllerMessenger(rootMessenger);

    expect(delegateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        actions: expect.arrayContaining([
          'SentinelApiService:simulateTransactions',
        ]),
      }),
    );
  });

  it('delegates the AccountTreeController actions used to resolve the source account', () => {
    const rootMessenger = getRootMessenger();
    const delegateSpy = jest.spyOn(rootMessenger, 'delegate');

    getTransactionPayControllerMessenger(rootMessenger);

    expect(delegateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        actions: expect.arrayContaining([
          'AccountTreeController:getAccountContext',
          'AccountTreeController:getAccountGroupObject',
        ]),
      }),
    );
  });

  it('delegates the AssetsController state action and event', () => {
    const rootMessenger = getRootMessenger();
    const delegateSpy = jest.spyOn(rootMessenger, 'delegate');

    getTransactionPayControllerMessenger(rootMessenger);

    expect(delegateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        actions: expect.arrayContaining(['AssetsController:getState']),
        events: expect.arrayContaining(['AssetsController:stateChange']),
      }),
    );
  });

  it('delegates the RampsController actions the fiat pay strategy needs', () => {
    const rootMessenger = getRootMessenger();
    const delegateSpy = jest.spyOn(rootMessenger, 'delegate');

    getTransactionPayControllerMessenger(rootMessenger);

    // getQuoteWithFees is required so the fiat estimate gets fees already
    // reconciled to the resolved provider (including the native Transak fee);
    // without it the estimate cannot be produced.
    expect(delegateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        actions: expect.arrayContaining([
          'RampsController:getOrder',
          'RampsController:getQuoteWithFees',
        ]),
      }),
    );
  });

  it('delegates the actions and events needed to resume interrupted transactions', () => {
    const rootMessenger = getRootMessenger();
    const delegateSpy = jest.spyOn(rootMessenger, 'delegate');

    getTransactionPayControllerMessenger(rootMessenger);

    expect(delegateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        actions: expect.arrayContaining([
          'AccountTreeController:getState',
          'KeyringController:getState',
          'NetworkController:getState',
          'RampsController:getState',
          'RemoteFeatureFlagController:getState',
          'TransactionController:addTransactionBatch',
          'TransactionController:failTransaction',
          'TransactionController:finalizeResumedTransaction',
        ]),
        events: expect.arrayContaining(['KeyringController:unlock']),
      }),
    );
  });

  it('delegates the PerpsController action that sends a Lighter transfer', () => {
    const rootMessenger = getRootMessenger();
    const delegateSpy = jest.spyOn(rootMessenger, 'delegate');

    getTransactionPayControllerMessenger(rootMessenger);

    expect(delegateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        actions: expect.arrayContaining([
          'PerpsController:submitLighterTransfer',
        ]),
      }),
    );
  });

  it('does not delegate the native Transak lookup that RampsController now owns', () => {
    const rootMessenger = getRootMessenger();
    const delegateSpy = jest.spyOn(rootMessenger, 'delegate');

    getTransactionPayControllerMessenger(rootMessenger);

    // The native fee lookup moved into RampsController:getQuoteWithFees, so the
    // TransactionPayController messenger no longer needs the stateless
    // TransakService:getBuyQuote probe (or the aggregator getQuotes action).
    const delegatedActions = delegateSpy.mock.calls[0][0].actions;
    expect(delegatedActions).not.toContain('TransakService:getBuyQuote');
    expect(delegatedActions).not.toContain('RampsController:getQuotes');
    expect(delegatedActions).not.toContain(
      'RampsController:transakGetBuyQuote',
    );
  });

  it('delegates the actions Core needs to quote and sign a Solana Pay source', () => {
    const rootMessenger = getRootMessenger();
    const delegateSpy = jest.spyOn(rootMessenger, 'delegate');

    getTransactionPayControllerMessenger(rootMessenger);

    expect(delegateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        actions: expect.arrayContaining([
          'MultichainTransactionsController:getState',
          'SnapController:getState',
          'SnapController:handleRequest',
        ]),
        events: expect.arrayContaining([
          'MultichainTransactionsController:stateChange',
        ]),
      }),
    );
  });

  it('delegates the AccountTreeController actions Core needs to resolve the non-EVM source account', () => {
    const rootMessenger = getRootMessenger();
    const delegateSpy = jest.spyOn(rootMessenger, 'delegate');

    getTransactionPayControllerMessenger(rootMessenger);

    expect(delegateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        actions: expect.arrayContaining([
          'AccountTreeController:getAccountContext',
          'AccountTreeController:getAccountGroupObject',
        ]),
      }),
    );
  });
});

describe('getTransactionPayControllerInitMessenger', () => {
  it('returns a messenger instance', () => {
    const rootMessenger = getRootMessenger();

    const result = getTransactionPayControllerInitMessenger(rootMessenger);

    expect(result).toBeInstanceOf(Messenger);
  });

  it('delegates KeyringController:getState and unlock so signing can wait for unlock', () => {
    const rootMessenger = getRootMessenger();
    const delegateSpy = jest.spyOn(rootMessenger, 'delegate');

    getTransactionPayControllerInitMessenger(rootMessenger);

    expect(delegateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        actions: expect.arrayContaining(['KeyringController:getState']),
        events: expect.arrayContaining(['KeyringController:unlock']),
      }),
    );
  });

  it('delegates RemoteFeatureFlagController:getState for the delegation deadline', () => {
    const rootMessenger = getRootMessenger();
    const delegateSpy = jest.spyOn(rootMessenger, 'delegate');

    getTransactionPayControllerInitMessenger(rootMessenger);

    expect(delegateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        actions: expect.arrayContaining([
          'RemoteFeatureFlagController:getState',
        ]),
      }),
    );
  });
});
