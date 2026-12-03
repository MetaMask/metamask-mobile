import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import { act, waitFor } from '@testing-library/react-native';
import Engine from '../../../../../core/Engine';
import { strings } from '../../../../../../locales/i18n';
import { selectSelectedInternalAccountByScope } from '../../../../../selectors/multichainAccounts/accounts';
import { createPackPartnerError } from '../../providers/pack-partner/services/errors';
import {
  MOCK_ACCOUNT,
  MOCK_INTERNAL_ACCOUNT,
  renderHookWithQueryClient,
} from '../../views/testUtils';
import { useSellCollectiblesCard } from './useSellCollectiblesCard';

jest.mock('../../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      CollectiblesController: { sellCard: jest.fn() },
      AssetsController: { getAssets: jest.fn(), state: { assetsBalance: {} } },
    },
  },
}));

jest.mock('../../../../../selectors/multichainAccounts/accounts', () => ({
  ...jest.requireActual('../../../../../selectors/multichainAccounts/accounts'),
  selectSelectedInternalAccountByScope: jest.fn(),
}));

jest.mock('@metamask/design-system-react-native', () => ({
  ...jest.requireActual('@metamask/design-system-react-native'),
  toast: jest.fn(),
}));

const controller = jest.mocked(Engine.context.CollectiblesController);

describe('useSellCollectiblesCard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(toast).mockReset();
    jest
      .mocked(selectSelectedInternalAccountByScope)
      .mockReturnValue(() => MOCK_INTERNAL_ACCOUNT);
  });

  it('sells the card, shows the sold toast', async () => {
    const sale = { cardId: 'MintA', amount: '42500000', signature: 'sig' };
    controller.sellCard.mockResolvedValue(sale);
    const { result } = renderHookWithQueryClient(() =>
      useSellCollectiblesCard(MOCK_ACCOUNT),
    );

    let returned: Awaited<ReturnType<typeof result.current.sellCard>>;
    await act(async () => {
      returned = await result.current.sellCard('MintA', '42500000');
    });

    expect(returned).toStrictEqual(sale);
    expect(controller.sellCard).toHaveBeenCalledWith({
      account: MOCK_ACCOUNT,
      cardId: 'MintA',
      expectedAmount: '42500000',
    });
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: ToastSeverity.Success,
        title: 'Sold for 42.50 USDC',
      }),
    );
    await waitFor(() => expect(result.current.isSelling).toBe(false));
  });

  it('returns the completed sale when toast display fails', async () => {
    const sale = { cardId: 'MintA', amount: '42500000', signature: 'sig' };
    controller.sellCard.mockResolvedValue(sale);
    jest.mocked(toast).mockImplementation(() => {
      throw new Error('No Toaster mounted');
    });
    const { result } = renderHookWithQueryClient(() =>
      useSellCollectiblesCard(MOCK_ACCOUNT),
    );
    let returned: Awaited<ReturnType<typeof result.current.sellCard>>;

    await act(async () => {
      returned = await result.current.sellCard('MintA', '42500000');
    });

    expect(returned).toEqual(sale);
    expect(toast).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(result.current.isSelling).toBe(false));
  });

  it('passes the card standard to the controller for the Snap validation', async () => {
    controller.sellCard.mockResolvedValue({
      cardId: 'MintA',
      amount: '42500000',
      signature: 'sig',
    });
    const { result } = renderHookWithQueryClient(() =>
      useSellCollectiblesCard(MOCK_ACCOUNT),
    );

    await act(async () => {
      await result.current.sellCard('MintA', '42500000', 'pnft');
    });

    expect(controller.sellCard).toHaveBeenCalledWith({
      account: MOCK_ACCOUNT,
      cardId: 'MintA',
      expectedAmount: '42500000',
      nftStandard: 'pnft',
    });
  });

  it('shows the mapped error and resolves undefined on failure', async () => {
    controller.sellCard.mockRejectedValue(
      createPackPartnerError({ code: 'BUYBACK_UNAVAILABLE' }),
    );
    const { result } = renderHookWithQueryClient(() =>
      useSellCollectiblesCard(MOCK_ACCOUNT),
    );

    let returned: Awaited<ReturnType<typeof result.current.sellCard>>;
    await act(async () => {
      returned = await result.current.sellCard('MintA', '1000000');
    });

    expect(returned).toBeUndefined();
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: ToastSeverity.Danger,
        title: "The sale didn't go through",
        description: "This card can't be sold back anymore.",
      }),
    );
    await waitFor(() => expect(result.current.isSelling).toBe(false));
  });

  it('shows the changed offer', async () => {
    controller.sellCard.mockRejectedValue(
      createPackPartnerError({ code: 'OFFER_CHANGED' }),
    );
    const { result } = renderHookWithQueryClient(() =>
      useSellCollectiblesCard(MOCK_ACCOUNT),
    );

    let returned: Awaited<ReturnType<typeof result.current.sellCard>>;
    await act(async () => {
      returned = await result.current.sellCard('MintA', '42500000');
    });

    expect(returned).toBeUndefined();
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: ToastSeverity.Danger,
        title: strings('collectibles.toast.sell_failed'),
        description: strings('collectibles.errors.offer_changed'),
      }),
    );
    await waitFor(() => expect(result.current.isSelling).toBe(false));
  });

  it('reports the sale in progress', async () => {
    let resolveSale: (value: {
      cardId: string;
      amount: string;
      signature: string;
    }) => void = () => undefined;
    controller.sellCard.mockReturnValue(
      new Promise((resolve) => {
        resolveSale = resolve;
      }),
    );
    const { result } = renderHookWithQueryClient(() =>
      useSellCollectiblesCard(MOCK_ACCOUNT),
    );

    let pending: Promise<unknown> = Promise.resolve();
    act(() => {
      pending = result.current.sellCard('MintA', '1000000');
    });

    await waitFor(() => expect(result.current.isSelling).toBe(true));
    await act(async () => {
      resolveSale({ cardId: 'MintA', amount: '1000000', signature: 'sig' });
      await pending;
    });
    await waitFor(() => expect(result.current.isSelling).toBe(false));
  });

  it('does nothing without an account', async () => {
    const { result } = renderHookWithQueryClient(() =>
      useSellCollectiblesCard(undefined),
    );

    let returned: Awaited<ReturnType<typeof result.current.sellCard>>;
    await act(async () => {
      returned = await result.current.sellCard('MintA', '1000000');
    });

    expect(returned).toBeUndefined();
    expect(controller.sellCard).not.toHaveBeenCalled();
  });
});
