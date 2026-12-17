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

jest.mock('../providers/pack-partner/selectors/account', () => ({
  selectPackPartnerInternalAccount: jest.fn(),
}));

const generate = jest.mocked(
  Engine.context.CollectiblesController.generatePack,
);
const selected = jest.mocked(selectPackPartnerInternalAccount);
const pack = createPack({ assetId: DEVNET_ASSET, price: '25000000' });

describe('useBuyPacks balance verification', () => {
  beforeEach(() => {
    generate.mockReset();
    selected.mockReturnValue(MOCK_INTERNAL_ACCOUNT);
  });

  it.each([
    { status: 'unavailable' },
    { status: 'ready', baseUnits: 49_999_999n },
  ] as const)(
    'stops a two-pack purchase after a failed or insufficient refresh ($status)',
    async (balance) => {
      const refresh = jest.fn().mockResolvedValue(balance);
      const { result } = renderHookWithQueryClient(() =>
        useBuyPacks(pack, pack.assetId, refresh),
      );
      await act(async () => {
        await expect(
          result.current.mutateAsync({ quantity: 2 }),
        ).rejects.toThrow('Insufficient or unavailable USDC balance');
      });
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(generate).not.toHaveBeenCalled();
    },
  );

  it('prepares the Devnet pack when the refreshed balance covers the exact total', async () => {
    const refresh = jest
      .fn()
      .mockResolvedValue({ status: 'ready', baseUnits: 50_000_000n });
    generate.mockRejectedValueOnce(new Error('Preparation stopped'));
    const { result } = renderHookWithQueryClient(() =>
      useBuyPacks(pack, pack.assetId, refresh),
    );
    await act(async () => {
      await expect(result.current.mutateAsync({ quantity: 2 })).rejects.toThrow(
        'Preparation stopped',
      );
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(generate).toHaveBeenCalledWith(expect.objectContaining({ pack }));
  });

  it('stops when the wallet changes during refresh', async () => {
    const refresh = async () => {
      selected.mockReturnValue({
        ...MOCK_INTERNAL_ACCOUNT,
        id: 'another-account',
      });
      return { status: 'ready', baseUnits: 50_000_000n } as const;
    };
    const { result } = renderHookWithQueryClient(() =>
      useBuyPacks(pack, pack.assetId, refresh),
    );
    await act(async () => {
      await expect(
        result.current.mutateAsync({ quantity: 1 }),
      ).rejects.toMatchObject({ code: 'CONFIGURATION_ERROR' });
    });
    expect(generate).not.toHaveBeenCalled();
  });
});
