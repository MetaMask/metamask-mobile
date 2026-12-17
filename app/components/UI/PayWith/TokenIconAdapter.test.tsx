import React from 'react';
import { render } from '@testing-library/react-native';
import { AvatarTokenSize } from '@metamask/design-system-react-native';
import type { Asset } from '@metamask/assets-controller';
import { TokenIconAdapter } from './TokenIconAdapter';

const mockIcon = jest.fn();

jest.mock('../QuickBuy/components/QuickBuyTokenIcon', () => ({
  __esModule: true,
  default: (props: unknown) => {
    mockIcon(props);
    return null;
  },
}));

const nativeAddress = '0x0000000000000000000000000000000000000000';
const usdcAddress = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48';

function asset(id: string, chainId: string, metadata: Asset['metadata']) {
  return { id, chainId, metadata } as Asset;
}

function lastIconProps() {
  return mockIcon.mock.calls.at(-1)?.[0];
}

describe('TokenIconAdapter', () => {
  beforeEach(() => {
    mockIcon.mockClear();
  });

  it('passes an ERC-20 contract address and hex chain id', () => {
    const metadata = {
      type: 'erc20',
      symbol: 'USDC',
      name: 'USD Coin',
      decimals: 6,
    } as Asset['metadata'];

    render(
      <TokenIconAdapter
        token={asset('eip155:1/erc20:' + usdcAddress, 'eip155:1', metadata)}
      />,
    );

    expect(lastIconProps().token).toEqual({
      ...metadata,
      address: usdcAddress,
      chainId: '0x1',
    });
  });

  it('uses the native token address for a native EVM asset', () => {
    const metadata = {
      type: 'native',
      symbol: 'ETH',
      name: 'Ether',
      decimals: 18,
    } as Asset['metadata'];

    render(
      <TokenIconAdapter
        token={asset('eip155:8453/slip44:60', 'eip155:8453', metadata)}
        size={AvatarTokenSize.Sm}
      />,
    );

    expect(lastIconProps()).toEqual({
      token: { ...metadata, address: nativeAddress, chainId: '0x2105' },
      size: AvatarTokenSize.Sm,
    });
  });

  it.each(['eip155:1/slip44:60', 'eip155:1/native:60'])(
    'uses the native token address for %s even when metadata is not native',
    (id) => {
      const metadata = {
        type: 'erc20',
        symbol: 'ETH',
        name: 'Ether',
        decimals: 18,
      } as Asset['metadata'];

      render(<TokenIconAdapter token={asset(id, 'eip155:1', metadata)} />);

      expect(lastIconProps().token).toEqual({
        ...metadata,
        address: nativeAddress,
        chainId: '0x1',
      });
    },
  );

  it('passes the full CAIP asset id and CAIP chain id for a non-EVM token', () => {
    const id =
      'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
    const metadata = {
      type: 'spl',
      symbol: 'USDC',
      name: 'USD Coin',
      decimals: 6,
    } as Asset['metadata'];

    render(
      <TokenIconAdapter
        token={asset(id, 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp', metadata)}
      />,
    );

    expect(lastIconProps().token).toEqual({
      ...metadata,
      address: id,
      chainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
    });
  });
});
