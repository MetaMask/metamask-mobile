import { MOCK_ANY_NAMESPACE, type MockAnyNamespace } from '@metamask/messenger';
import type { MultichainAccountServiceGroupStatusChangeEvent } from '@metamask/multichain-account-service';
import { ExtendedMessenger } from '../../../core/ExtendedMessenger';
import { getAccountTreeControllerMessenger } from '.';

const ACCOUNT_TREE_CONTROLLER_DELEGATED_ACTIONS = [
  'MultichainAccountService:createMultichainAccountGroup',
  'MultichainAccountService:createMultichainAccountGroups',
  'MultichainAccountService:createMultichainAccountWallet',
  'MultichainAccountService:removeMultichainAccountWallet',
  'MultichainAccountService:getMultichainAccountWallets',
] as const;

const ACCOUNT_TREE_CONTROLLER_DELEGATED_EVENTS = [
  'MultichainAccountService:walletStatusChange',
  'MultichainAccountService:groupStatusChange',
] as const;

const getRootMessenger = () =>
  new ExtendedMessenger<
    MockAnyNamespace,
    never,
    MultichainAccountServiceGroupStatusChangeEvent
  >({
    namespace: MOCK_ANY_NAMESPACE,
  });

describe('getAccountTreeControllerMessenger', () => {
  it('returns a messenger instance', () => {
    const rootMessenger = getRootMessenger();
    const result = getAccountTreeControllerMessenger(rootMessenger);

    expect(result).toBeDefined();
    expect(typeof result.call).toBe('function');
    expect(typeof result.subscribe).toBe('function');
  });

  it('delegates the multichain account service actions', () => {
    const rootMessenger = getRootMessenger();
    const delegateSpy = jest.spyOn(rootMessenger, 'delegate');

    getAccountTreeControllerMessenger(rootMessenger);

    expect(delegateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        actions: expect.arrayContaining([
          ...ACCOUNT_TREE_CONTROLLER_DELEGATED_ACTIONS,
        ]),
      }),
    );
  });

  it('delegates the multichain account service events', () => {
    const rootMessenger = getRootMessenger();
    const delegateSpy = jest.spyOn(rootMessenger, 'delegate');

    getAccountTreeControllerMessenger(rootMessenger);

    expect(delegateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        events: expect.arrayContaining([
          ...ACCOUNT_TREE_CONTROLLER_DELEGATED_EVENTS,
        ]),
      }),
    );
  });

  it('delivers multichain account group status changes', () => {
    const rootMessenger = getRootMessenger();
    const serviceMessenger = new ExtendedMessenger<
      'MultichainAccountService',
      never,
      MultichainAccountServiceGroupStatusChangeEvent,
      typeof rootMessenger
    >({
      namespace: 'MultichainAccountService',
      parent: rootMessenger,
    });
    const accountTreeControllerMessenger =
      getAccountTreeControllerMessenger(rootMessenger);
    const onGroupStatusChange = jest.fn();

    accountTreeControllerMessenger.subscribe(
      'MultichainAccountService:groupStatusChange',
      onGroupStatusChange,
    );
    serviceMessenger.publish(
      'MultichainAccountService:groupStatusChange',
      'entropy:test/0',
      'aligned',
    );

    expect(onGroupStatusChange).toHaveBeenCalledWith(
      'entropy:test/0',
      'aligned',
    );
  });
});
