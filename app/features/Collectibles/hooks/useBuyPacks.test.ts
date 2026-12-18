import { act } from '@testing-library/react-native';
import Engine from '../../../core/Engine';
import { selectPackPartnerInternalAccount } from '../providers/pack-partner/selectors/account';
import {
  createPack,
  MOCK_INTERNAL_ACCOUNT,
} from '../testUtils/packPartnerFixtures';
import { renderHookWithQueryClient } from '../testUtils/renderPackPartnerHook';
import { DEVNET_ASSET } from '../testUtils/settlement';
import { useBuyPacks } from './useBuyPacks';

jest.mock('../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      CollectiblesController: {
        state: {},
        generatePack: jest.fn(),
      },
    },
  },
}));

jest.mock('../providers/pack-partner/selectors/account');

const generate = jest.mocked(
  Engine.context.CollectiblesController.generatePack,
);
const selected = jest.mocked(selectPackPartnerInternalAccount);
const pack = createPack({ assetId: DEVNET_ASSET, price: '25000000' });

describe('useBuyPacks balance verification', () => {
  const refresh = jest.fn();
  beforeEach(() => {
    generate.mockReset();
    refresh.mockReset();
    selected.mockReturnValue(MOCK_INTERNAL_ACCOUNT);
  });

  const expectCheckoutError = async (error: string) => {
    const { result } = renderHookWithQueryClient(() =>
      useBuyPacks(pack, pack.assetId, refresh),
    );
    await act(async () => {
      const purchase = result.current.mutateAsync({ quantity: 2 });
      await expect(purchase).rejects.toThrow(error);
    });
    expect(refresh).toHaveBeenCalledTimes(1);
  };

  it.each([
    { status: 'unavailable' },
    { status: 'ready', baseUnits: 49_999_999n },
  ])(
    'blocks checkout after an unavailable or insufficient read ($status)',
    async (balance) => {
      refresh.mockResolvedValue(balance);
      await expectCheckoutError('Insufficient or unavailable USDC balance');
      expect(generate).not.toHaveBeenCalled();
    },
  );

  it('reaches preparation when the balance covers both packs', async () => {
    refresh.mockResolvedValue({ status: 'ready', baseUnits: 50_000_000n });
    generate.mockRejectedValueOnce(new Error('Preparation stopped'));
    await expectCheckoutError('Preparation stopped');
    expect(generate).toHaveBeenCalledWith(expect.objectContaining({ pack }));
  });

  it('stops when the wallet changes during refresh', async () => {
    refresh.mockImplementationOnce(async () => {
      selected.mockReturnValue({
        ...MOCK_INTERNAL_ACCOUNT,
        id: 'another-account',
      });
      return { status: 'ready', baseUnits: 50_000_000n };
    });
    await expectCheckoutError('CONFIGURATION_ERROR');
    expect(generate).not.toHaveBeenCalled();
  });
});
