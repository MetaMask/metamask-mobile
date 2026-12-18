import type { Asset } from '@metamask/assets-controller';
import { usdcSolanaAsset } from '#app/components/UI/PayWith/constants';
import { getBuyFlowState } from './buyFlow';

const usdc = (amount: string) =>
  ({ ...usdcSolanaAsset, balance: { amount } }) as Asset;

const eth = (amount: string, usdPrice: number | undefined) =>
  ({
    id: 'eip155:1/slip44:60',
    chainId: 'eip155:1',
    metadata: { type: 'native', symbol: 'ETH', name: 'Ether', decimals: 18 },
    balance: { amount },
    price:
      usdPrice === undefined
        ? { assetPriceType: 'nft', lastUpdated: 1 }
        : {
            assetPriceType: 'fungible',
            price: usdPrice,
            usdPrice,
            lastUpdated: 1,
          },
    fiatValue: 0,
  }) as unknown as Asset;

const idle = {
  isBuying: false,
  isAddingFunds: false,
  totalUsdc: 25_000_000n,
};

describe('getBuyFlowState', () => {
  it('is buying while a purchase is pending, even if funds are being added', () => {
    expect(
      getBuyFlowState({
        ...idle,
        isBuying: true,
        isAddingFunds: true,
        paymentToken: usdc('0'),
      }),
    ).toEqual({ state: 'buying' });
  });

  it('is adding funds while the quick buy sheet is open', () => {
    expect(
      getBuyFlowState({
        ...idle,
        isAddingFunds: true,
        paymentToken: usdc('0'),
      }),
    ).toEqual({ state: 'addingFunds' });
  });

  it('reports the purchase result once a purchase completes', () => {
    const purchaseResult = {
      cardId: 'card-1',
      partialPurchase: { purchased: 1, quantity: 2 },
    };

    expect(
      getBuyFlowState({
        ...idle,
        purchaseResult,
        pendingMemo: 'memo-1',
        paymentToken: usdc('0'),
      }),
    ).toEqual({ state: 'purchased', result: purchaseResult });
  });

  it('awaits the purchase when a pending memo exists', () => {
    expect(
      getBuyFlowState({
        ...idle,
        pendingMemo: 'memo-1',
        paymentToken: usdc('0'),
      }),
    ).toEqual({ state: 'awaitingPurchase', memo: 'memo-1' });
  });

  it('reports the payment token as unavailable when the wallet has no entry for it', () => {
    expect(getBuyFlowState(idle)).toEqual({
      state: 'paymentTokenUnavailable',
    });
  });

  it('is ready when the USDC balance covers the total exactly', () => {
    expect(getBuyFlowState({ ...idle, paymentToken: usdc('25') })).toEqual({
      state: 'ready',
    });
  });

  it('asks to add funds with the shortfall when USDC is short', () => {
    expect(getBuyFlowState({ ...idle, paymentToken: usdc('10.5') })).toEqual({
      state: 'needsFunds',
      shortfall: 14_500_000n,
    });
  });

  it('is ready when another token is worth at least the total in USD', () => {
    expect(
      getBuyFlowState({ ...idle, paymentToken: eth('0.01', 2500) }),
    ).toEqual({ state: 'ready' });
  });

  it('reports insufficient funds when another token is worth less than the total', () => {
    expect(
      getBuyFlowState({ ...idle, paymentToken: eth('0.001', 2500) }),
    ).toEqual({ state: 'insufficientFunds' });
  });

  it.each([
    ['has no price', undefined],
    ['has a zero USD price', 0],
  ])('reports an unknown balance when another token %s', (_label, usdPrice) => {
    expect(
      getBuyFlowState({ ...idle, paymentToken: eth('100', usdPrice) }),
    ).toEqual({ state: 'balanceUnknown' });
  });
});
