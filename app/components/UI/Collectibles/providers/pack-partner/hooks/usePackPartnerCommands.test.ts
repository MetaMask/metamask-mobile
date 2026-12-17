import { act } from '@testing-library/react-native';
import { createDeferredPromise } from '@metamask/utils';
import { __setMockNetInfo } from '../../../../../../__mocks__/@react-native-community/netinfo';
import Engine from '../../../../../../core/Engine';
import {
  createPack,
  MOCK_ACCOUNT,
} from '../../../testUtils/packPartnerFixtures';
import { renderHookWithQueryClient } from '../../../testUtils/renderPackPartnerHook';
import {
  usePreparePackPartnerPurchase,
  usePrepareIndexedOpening,
  useCompletePackPartnerPurchase,
  usePackPartnerSellCard,
  usePackPartnerSellCards,
} from './usePackPartnerCommands';

jest.mock('../../../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      CollectiblesController: {
        generatePack: jest.fn(),
        prepareIndexedOpening: jest.fn(),
        completePacks: jest.fn(),
        sellCard: jest.fn(),
        sellCards: jest.fn(),
      },
    },
  },
}));

const generate = jest.mocked(
  Engine.context.CollectiblesController.generatePack,
);
const purchase = { account: MOCK_ACCOUNT, pack: createPack() };

describe('usePreparePackPartnerPurchase', () => {
  beforeEach(() => generate.mockReset());

  it('rejects an offline confirmation without queuing a purchase for reconnection', async () => {
    __setMockNetInfo({ type: 'none', isInternetReachable: false });
    const { result } = renderHookWithQueryClient(usePreparePackPartnerPurchase);

    await act(async () => {
      await expect(result.current.mutateAsync(purchase)).rejects.toMatchObject({
        code: 'NETWORK_ERROR',
        retryable: false,
      });
    });

    expect(generate).not.toHaveBeenCalled();
  });

  it('keeps a second press from generating another pack while the first is pending', async () => {
    const prepared = createDeferredPromise<string>();
    generate.mockReturnValueOnce(prepared.promise);
    const { result } = renderHookWithQueryClient(usePreparePackPartnerPurchase);

    await act(async () => {
      const first = result.current.mutateAsync(purchase);
      await expect(result.current.mutateAsync(purchase)).rejects.toMatchObject({
        name: 'PackPartnerError',
        code: 'COMMAND_PENDING',
        retryable: false,
      });
      prepared.resolve('memo');
      await expect(first).resolves.toBe('memo');
    });

    expect(generate).toHaveBeenCalledTimes(1);
    expect(generate).toHaveBeenCalledWith(purchase);
  });
});

it('forwards an indexed paid pack to the controller for opening', async () => {
  const request = {
    address: MOCK_ACCOUNT.address,
    memo: 'memo',
    packId: 'pack',
    packCode: 'pokemon_25',
    packName: 'Pokemon',
    priceAmount: '25000000',
    paymentSignature: 'signature',
  };
  const command = jest
    .mocked(Engine.context.CollectiblesController.prepareIndexedOpening)
    .mockResolvedValue('memo');
  const { result } = renderHookWithQueryClient(usePrepareIndexedOpening);

  await act(async () => {
    await expect(result.current.mutateAsync(request)).resolves.toBe('memo');
  });

  expect(command).toHaveBeenCalledWith(request);
});

it('completes the reviewed purchase for its original account', async () => {
  const request = { account: MOCK_ACCOUNT, memo: 'memo' };
  const command = jest
    .mocked(Engine.context.CollectiblesController.completePacks)
    .mockResolvedValue();
  const { result } = renderHookWithQueryClient(useCompletePackPartnerPurchase);

  await act(async () => {
    await result.current.mutateAsync(request);
  });

  expect(command).toHaveBeenCalledWith(request);
});

it('forwards the confirmed minimum refund for a single sale', async () => {
  const request = {
    account: MOCK_ACCOUNT,
    cardId: 'card',
    expectedAmount: '1000000',
  };
  const command = jest
    .mocked(Engine.context.CollectiblesController.sellCard)
    .mockRejectedValue(new Error('Rejected'));
  const { result } = renderHookWithQueryClient(usePackPartnerSellCard);

  await act(async () => {
    await expect(result.current.mutateAsync(request)).rejects.toThrow(
      'Rejected',
    );
  });

  expect(command).toHaveBeenCalledTimes(1);
  expect(command).toHaveBeenCalledWith(request);
});

it('forwards each confirmed refund for a batch sale', async () => {
  const request = {
    account: MOCK_ACCOUNT,
    cards: [{ cardId: 'card', expectedAmount: '1000000' }],
  };
  const command = jest
    .mocked(Engine.context.CollectiblesController.sellCards)
    .mockResolvedValue();
  const { result } = renderHookWithQueryClient(usePackPartnerSellCards);

  await act(async () => {
    await result.current.mutateAsync(request);
  });

  expect(command).toHaveBeenCalledWith(request);
});
