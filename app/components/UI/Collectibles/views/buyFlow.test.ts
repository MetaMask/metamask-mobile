import type { Asset } from '@metamask/assets-controller';
import { usdcSolanaAsset } from '#app/components/UI/PayWith/constants';
import { DEVNET_ASSET } from '#app/components/UI/Collectibles/testUtils/settlement';
import { getBuyFlowState } from '#app/components/UI/Collectibles/views/buyFlow';

const usdc = (amount: string) => ({ ...usdcSolanaAsset, balance: { amount } });

const devnetUsdc = (amount: string) => ({
  ...usdcSolanaAsset,
  id: DEVNET_ASSET,
  balance: { amount },
});

const eth = (amount: string) =>
  ({
    id: 'eip155:1/slip44:60',
    chainId: 'eip155:1',
    metadata: { type: 'native', symbol: 'ETH', name: 'Ether', decimals: 18 },
    balance: { amount },
    price: { assetPriceType: 'nft', lastUpdated: 1 },
    fiatValue: 0,
  }) as unknown as Asset;

const idle = {
  isBuying: false,
  isAddingFunds: false,
  packAssetId: usdcSolanaAsset.id,
  totalAmount: 25_000_000n,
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

  it('is ready when the pack asset balance covers the total exactly', () => {
    expect(getBuyFlowState({ ...idle, paymentToken: usdc('25') })).toEqual({
      state: 'ready',
    });
  });

  it('asks to add funds with the shortfall when mainnet USDC is short', () => {
    expect(getBuyFlowState({ ...idle, paymentToken: usdc('10.5') })).toEqual({
      state: 'needsFunds',
      shortfall: 14_500_000n,
    });
  });

  it('reports unsupported payment token when the selected token does not match the pack asset', () => {
    expect(getBuyFlowState({ ...idle, paymentToken: eth('100') })).toEqual({
      state: 'unsupportedPaymentToken',
    });
  });

  it('is ready for a non-mainnet pack asset without USD price when balance covers the total', () => {
    expect(
      getBuyFlowState({
        ...idle,
        packAssetId: DEVNET_ASSET,
        paymentToken: devnetUsdc('25'),
      }),
    ).toEqual({ state: 'ready' });
  });

  it('reports insufficient funds for a non-mainnet pack asset when balance is short', () => {
    expect(
      getBuyFlowState({
        ...idle,
        packAssetId: DEVNET_ASSET,
        paymentToken: devnetUsdc('10.5'),
      }),
    ).toEqual({ state: 'insufficientFunds' });
  });

  it('reports an unknown balance when the balance amount is malformed', () => {
    expect(
      getBuyFlowState({ ...idle, paymentToken: usdc('not-a-number') }),
    ).toEqual({ state: 'balanceUnknown' });
  });
});
