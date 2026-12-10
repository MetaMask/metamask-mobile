import React from 'react';
import { renderHook, waitFor } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { getFormattedIpfsUrl, type Nft } from '@metamask/assets-controllers';
import type { ActivityListItem } from '../../../util/activity-adapters';
import { selectNftByIdentity } from '../../../selectors/nftController';
import useIpfsGateway from '../../hooks/useIpfsGateway';
import { useNftActivityImage } from './useNftActivityImage';
import { useCachedEvmTransaction } from '../../Views/ActivityList/hooks/activity/useCachedEvmTransaction';

jest.mock('@metamask/assets-controllers', () => ({
  getFormattedIpfsUrl: jest.fn(),
}));

jest.mock('../../hooks/useIpfsGateway');

jest.mock('../../../selectors/nftController', () => ({
  selectNftByIdentity: jest.fn(),
}));

jest.mock(
  '../../Views/ActivityList/hooks/activity/useCachedEvmTransaction',
  () => ({
    useCachedEvmTransaction: jest.fn(),
  }),
);

const mockGetFormattedIpfsUrl = getFormattedIpfsUrl as jest.MockedFunction<
  typeof getFormattedIpfsUrl
>;
const mockUseIpfsGateway = useIpfsGateway as jest.MockedFunction<
  typeof useIpfsGateway
>;
const mockSelectNftByIdentity = selectNftByIdentity as jest.MockedFunction<
  typeof selectNftByIdentity
>;
const mockUseCachedEvmTransaction =
  useCachedEvmTransaction as jest.MockedFunction<
    typeof useCachedEvmTransaction
  >;

const IPFS_GATEWAY = 'https://ipfs.io/ipfs/';

const renderUseNftActivityImage = (item: ActivityListItem) => {
  const store = configureStore({ reducer: { stub: () => ({}) } });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  );
  return renderHook(
    (currentItem: ActivityListItem) => useNftActivityImage(currentItem),
    {
      initialProps: item,
      wrapper,
    },
  );
};

const makeNftBuyItem = (
  valueTransfers: unknown[] = [
    {
      from: '0xseller',
      to: '0xbuyer',
      contractAddress: '0xCONTRACT',
      tokenId: '984',
      transferType: 'erc721',
    },
  ],
): ActivityListItem => {
  mockUseCachedEvmTransaction.mockReturnValue({
    valueTransfers,
  } as ReturnType<typeof useCachedEvmTransaction>);
  return {
    type: 'nftBuy',
    chainId: 'eip155:1',
    status: 'success',
    timestamp: 1,
    hash: '0xhash',
    data: {
      from: '0xseller',
      to: '0xbuyer',
      token: {
        direction: 'in',
        symbol: 'FLUF World',
        assetType: 'erc721',
      },
    },
  } as unknown as ActivityListItem;
};

const makeNftSendItem = (): ActivityListItem =>
  ({
    type: 'send',
    chainId: 'eip155:1',
    status: 'success',
    timestamp: 1,
    hash: '0xlocal-hash',
    data: {
      from: '0xSENDER',
      to: '0xRECIPIENT',
      token: {
        direction: 'out',
        assetId: 'eip155:1/erc1155:0xCONTRACT/57',
        assetType: 'erc1155',
      },
    },
  }) as ActivityListItem;

describe('useNftActivityImage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseIpfsGateway.mockReturnValue(IPFS_GATEWAY);
    mockSelectNftByIdentity.mockReturnValue(undefined);
    mockUseCachedEvmTransaction.mockReturnValue(undefined);
  });

  it('returns undefined and skips the lookup for non-NFT kinds', () => {
    const sendItem = {
      type: 'send',
      chainId: 'eip155:1',
      status: 'success',
      timestamp: 1,
      hash: '0xhash',
      data: { from: '0xa', to: '0xb' },
    } as unknown as ActivityListItem;

    const { result } = renderUseNftActivityImage(sendItem);

    expect(result.current).toBeUndefined();
    expect(mockSelectNftByIdentity).not.toHaveBeenCalled();
  });

  it('returns undefined for an NFT kind without an indexed transaction', () => {
    const item = {
      type: 'nftBuy',
      chainId: 'eip155:1',
      status: 'success',
      timestamp: 1,
      hash: '0xhash',
      data: { token: { direction: 'in', symbol: 'FLUF World' } },
    } as unknown as ActivityListItem;

    const { result } = renderUseNftActivityImage(item);

    expect(result.current).toBeUndefined();
    expect(mockSelectNftByIdentity).not.toHaveBeenCalled();
  });

  it('resolves the NFT identity for a send activity', () => {
    const item = {
      ...makeNftBuyItem(),
      type: 'send',
    } as ActivityListItem;

    renderUseNftActivityImage(item);

    expect(mockSelectNftByIdentity).toHaveBeenCalledWith(
      expect.anything(),
      '0xCONTRACT',
      '984',
      '0x1',
    );
  });

  it('resolves a local NFT send identity from the token asset id', () => {
    mockSelectNftByIdentity.mockReturnValue({
      address: '0xCONTRACT',
      tokenId: '57',
      image: 'https://example.com/fluf.png',
    } as unknown as Nft);

    const { result } = renderUseNftActivityImage(makeNftSendItem());

    expect(mockSelectNftByIdentity).toHaveBeenCalledWith(
      expect.anything(),
      '0xCONTRACT',
      '57',
      '0x1',
    );
    expect(result.current).toBe('https://example.com/fluf.png');
  });

  it('selects the NFT leg matching the activity, not the first NFT transfer', () => {
    const item = makeNftBuyItem([
      {
        from: '0xbuyer',
        to: '0xseller',
        contractAddress: '0xSENT',
        tokenId: '1',
        transferType: 'erc721',
      },
      {
        from: '0xseller',
        to: '0xbuyer',
        contractAddress: '0xRECEIVED',
        tokenId: '2',
        transferType: 'erc721',
      },
    ]);

    renderUseNftActivityImage(item);

    expect(mockSelectNftByIdentity).toHaveBeenCalledWith(
      expect.anything(),
      '0xRECEIVED',
      '2',
      '0x1',
    );
  });

  it('looks up the NFT by contract address, token id, and hex chain id', () => {
    renderUseNftActivityImage(makeNftBuyItem());

    expect(mockSelectNftByIdentity).toHaveBeenCalledWith(
      expect.anything(),
      '0xCONTRACT',
      '984',
      '0x1',
    );
  });

  it('returns an http(s) image directly without IPFS resolution', () => {
    mockSelectNftByIdentity.mockReturnValue({
      address: '0xCONTRACT',
      tokenId: '984',
      image: 'https://example.com/fluf.png',
    } as unknown as Nft);

    const { result } = renderUseNftActivityImage(makeNftBuyItem());

    expect(result.current).toBe('https://example.com/fluf.png');
    expect(mockGetFormattedIpfsUrl).not.toHaveBeenCalled();
  });

  it('returns an http(s) image on the first render, before any effect runs', () => {
    mockSelectNftByIdentity.mockReturnValue({
      address: '0xCONTRACT',
      tokenId: '984',
      image: 'https://example.com/fluf.png',
    } as unknown as Nft);

    // A recycled FlashList cell already holds the previous row's state; deriving
    // the URL during render is what keeps the first pass from painting the
    // previous row's artwork and then correcting it.
    const { result } = renderUseNftActivityImage(makeNftBuyItem());

    expect(result.current).toBe('https://example.com/fluf.png');
  });

  it('does not paint the previous row image when the hook is reused for a different NFT', async () => {
    const nftFor = (tokenId: string, image: string) =>
      ({
        address: '0xCONTRACT',
        tokenId,
        image,
      }) as unknown as Nft;

    // Row 1 resolves an IPFS URL into state so the recycled-cell case has
    // stale resolved state to guard against.
    mockSelectNftByIdentity.mockReturnValue(
      nftFor('984', 'ipfs://QmFirst/1.png'),
    );
    mockGetFormattedIpfsUrl.mockResolvedValueOnce(
      'https://ipfs.io/ipfs/QmFirst/1.png',
    );

    const { result, rerender } = renderUseNftActivityImage(makeNftBuyItem());
    await waitFor(() =>
      expect(result.current).toBe('https://ipfs.io/ipfs/QmFirst/1.png'),
    );

    // Row 2 has a different IPFS image that has not resolved yet: the hook
    // reports "no image" synchronously instead of leaking Row 1's URL.
    let resolveSecond!: (url: string) => void;
    mockSelectNftByIdentity.mockReturnValue(
      nftFor('2', 'ipfs://QmSecond/2.png'),
    );
    mockGetFormattedIpfsUrl.mockReturnValueOnce(
      new Promise<string>((resolve) => {
        resolveSecond = resolve;
      }),
    );

    rerender(
      makeNftBuyItem([
        {
          from: '0xseller',
          to: '0xbuyer',
          contractAddress: '0xCONTRACT',
          tokenId: '2',
          transferType: 'erc721',
        },
      ]),
    );

    expect(result.current).toBeUndefined();

    resolveSecond('https://ipfs.io/ipfs/QmSecond/2.png');
    await waitFor(() =>
      expect(result.current).toBe('https://ipfs.io/ipfs/QmSecond/2.png'),
    );
  });

  it('resolves an ipfs image through the configured gateway', async () => {
    mockSelectNftByIdentity.mockReturnValue({
      address: '0xCONTRACT',
      tokenId: '984',
      image: 'ipfs://QmHash/1.png',
    } as unknown as Nft);
    mockGetFormattedIpfsUrl.mockResolvedValue(
      'https://ipfs.io/ipfs/QmHash/1.png',
    );

    const { result } = renderUseNftActivityImage(makeNftBuyItem());

    await waitFor(() =>
      expect(result.current).toBe('https://ipfs.io/ipfs/QmHash/1.png'),
    );
    expect(mockGetFormattedIpfsUrl).toHaveBeenCalledWith(
      IPFS_GATEWAY,
      'ipfs://QmHash/1.png',
      false,
    );
  });

  it('falls back to the collection image when the NFT image is missing', () => {
    mockSelectNftByIdentity.mockReturnValue({
      address: '0xCONTRACT',
      tokenId: '984',
      image: null,
      collection: { imageUrl: 'https://example.com/collection.png' },
    } as unknown as Nft);

    const { result } = renderUseNftActivityImage(makeNftBuyItem());

    expect(result.current).toBe('https://example.com/collection.png');
  });

  it('returns undefined when no NFT is found in state', () => {
    mockSelectNftByIdentity.mockReturnValue(undefined);

    const { result } = renderUseNftActivityImage(makeNftBuyItem());

    expect(result.current).toBeUndefined();
  });
});
