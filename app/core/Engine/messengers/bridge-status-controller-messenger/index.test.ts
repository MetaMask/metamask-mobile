import {
  Messenger,
  MOCK_ANY_NAMESPACE,
  type MockAnyNamespace,
} from '@metamask/messenger';
import { ExtendedMessenger } from '../../../ExtendedMessenger';
import { getBridgeStatusControllerMessenger } from './index';
import type { RootMessenger } from '../../types';

const getRootMessenger = () =>
  new ExtendedMessenger<MockAnyNamespace, never, never>({
    namespace: MOCK_ANY_NAMESPACE,
  }) as unknown as RootMessenger;

describe('getBridgeStatusControllerMessenger', () => {
  it('returns a messenger instance', () => {
    const messenger = getBridgeStatusControllerMessenger(getRootMessenger());

    expect(messenger).toBeInstanceOf(Messenger);
  });

  it('delegates the MultichainTransactionsController events that report the quote status of non-EVM swaps', () => {
    const rootMessenger = getRootMessenger();
    const delegateSpy = jest.spyOn(rootMessenger, 'delegate');

    getBridgeStatusControllerMessenger(rootMessenger);

    expect(delegateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        events: expect.arrayContaining([
          'MultichainTransactionsController:transactionConfirmed',
          'MultichainTransactionsController:transactionFailed',
        ]),
      }),
    );
  });
});
