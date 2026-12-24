import { expectedWebviewNavigation } from '../../../util/test/expectedWebviewNavigation';
import React, { useState } from 'react';
import { fireEvent } from '@testing-library/react-native';
import { Pressable, TouchableOpacity } from 'react-native';
import { ReactTestInstance } from 'react-test-renderer';
import { Icon, IconName } from '@metamask/design-system-react-native';
import etherscanLink from '@metamask/etherscan-link';
import { renderScreen } from '../../../util/test/renderWithProvider';
import QrScanner from './';
import NftDetailsBox from './NftDetailsBox';
import NftDetailsInformationRow from './NftDetailsInformationRow';
import { backgroundState } from '../../../util/test/initial-root-state';
import ClipboardManager from '../../../core/ClipboardManager';
import { strings } from '../../../../locales/i18n';
import type { AssetsControllerState } from '@metamask/assets-controller';
import type { CaipAssetType } from '@metamask/utils';

const initialState = {
  engine: {
    backgroundState,
  },
};

const mockSetOptions = jest.fn();
const mockNavigate = jest.fn();
const mockTrackEvent = jest.fn();

jest.mock('@react-navigation/native', () => {
  const actualReactNavigation = jest.requireActual('@react-navigation/native');
  return {
    ...actualReactNavigation,
    useNavigation: () => ({
      navigate: mockNavigate,
      setOptions: mockSetOptions,
    }),
    useFocusEffect: jest.fn(),
  };
});

jest.mock('../../hooks/useAnalytics/useAnalytics', () => {
  let capturedTrackEvent: jest.Mock;

  return {
    useAnalytics: () => {
      capturedTrackEvent = jest.fn((event) => {
        if (mockTrackEvent) {
          mockTrackEvent(event);
        }
      });

      return {
        trackEvent: capturedTrackEvent,
        createEventBuilder: jest.fn((eventName) => {
          const builder = {
            eventName,
            properties: {},
            addProperties: jest.fn(function (props) {
              this.properties = { ...this.properties, ...props };
              return this;
            }),
            build: jest.fn(function () {
              return {
                eventName: this.eventName,
                properties: this.properties,
              };
            }),
          };
          return builder;
        }),
        enable: jest.fn(),
        identify: jest.fn(),
        createDataDeletionTask: jest.fn(),
        checkDataDeleteStatus: jest.fn(),
        getDeleteRegulationCreationDate: jest.fn(),
        getDeleteRegulationId: jest.fn(),
        isEnabled: jest.fn(),
        getAnalyticsId: jest.fn(),
      };
    },
  };
});

const TEST_COLLECTIBLE = {
  address: '0x7c3Ea2b7B3beFA1115aB51c09F0C9f245C500B18',
  tokenId: 23000044,
  favorite: false,
  isCurrentlyOwned: true,
  name: 'Aura #44',
  description:
    'Aura is a collection of 100 high resolution AI-generated portraits, exploring the boundaries of realism versus imagination... how far a portrait image can be deconstructed so that a sense of humanity and emotion would still remain? Aura plays with our appreciation of realistic details in photography.',
  image:
    'https://img.reservoir.tools/images/v2/mainnet/m8Rol%2FE80oMmjzi7K7IQ0u6HzXVyHUh6MaSEPbYQy1GRP1ztTkhG1VSzAwMMXv97QfX8ZgwGwpR8nf9yb12HQqI%2BXfaLY%2BhMdAJk7UThICr6sEjrTDK%2BhfdaXGiZnjM%2BawmNp3vHAw1Ev5N5b97XEQ%3D%3D.png?width=512',
  imageThumbnail:
    'https://img.reservoir.tools/images/v2/mainnet/m8Rol%2FE80oMmjzi7K7IQ0u6HzXVyHUh6MaSEPbYQy1GRP1ztTkhG1VSzAwMMXv97QfX8ZgwGwpR8nf9yb12HQqI%2BXfaLY%2BhMdAJk7UThICr6sEjrTDK%2BhfdaXGiZnjM%2BawmNp3vHAw1Ev5N5b97XEQ%3D%3D.png?width=250',
  imageOriginal:
    'https://media-proxy.artblocks.io/0x7c3ea2b7b3befa1115ab51c09f0c9f245c500b18/23000044.png',
  standard: 'ERC721',
  chainId: 1,
  attributes: [
    {
      key: 'Title',
      kind: 'string',
      value: 'You Came To See Me',
      tokenCount: 1,
      onSaleCount: 0,
      floorAskPrice: null,
      topBidValue: null,
      createdAt: '2024-02-22T11:03:01.829Z',
    },
  ],
  topBid: {
    id: '0x853dc9bf7cdf966f2b59768b08dfd75816ae7adb7cf9ec12014bf8884ea4c71f',
    price: {
      currency: {
        contract: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
        name: 'Wrapped Ether',
        symbol: 'WETH',
        decimals: 18,
      },
      amount: {
        raw: '62600000000000000',
        decimal: 0.0626,
        usd: 188.98127,
        native: 0.0626,
      },
      netAmount: {
        raw: '62287000000000000',
        decimal: 0.06229,
        usd: 188.03636,
        native: 0.06229,
      },
    },
    source: {
      id: '0x5b3256965e7c3cf26e11fcaf296dfc8807c01073',
      domain: 'opensea.io',
      name: 'OpenSea',
      icon: 'https://raw.githubusercontent.com/reservoirprotocol/assets/main/sources/opensea-logo.svg',
      url: 'https://opensea.io/assets/ethereum/0x7c3ea2b7b3befa1115ab51c09f0c9f245c500b18/23000044',
    },
  },
  rarityRank: 1,
  rarityScore: 4,
  collection: {
    id: '0x7c3ea2b7b3befa1115ab51c09f0c9f245c500b18:23000000:23999999',
    name: 'Aura by Roope Rainisto',
    slug: 'aura-by-roope-rainisto',
    symbol: 'MOMENT-FLEX',
    contractDeployedAt: '2023-05-05T08:24:59.000Z',
    imageUrl:
      'https://img.reservoir.tools/images/v2/mainnet/m8Rol%2FE80oMmjzi7K7IQ0u6HzXVyHUh6MaSEPbYQy1GRP1ztTkhG1VSzAwMMXv97QfX8ZgwGwpR8nf9yb12HQqI%2BXfaLY%2BhMdAJk7UThICq3VpXqP8R9a7UJJWaudViqrlaZXcB%2B9WiV9avzgRprPEfJ1chTNYa3%2B36V9Areb6V%2BqwbskYYLZjPXCrV525seJSJnfQqrVwl64p9PV9sCkw%3D%3D?width=250',
    isSpam: false,
    isNsfw: false,
    metadataDisabled: false,
    openseaVerificationStatus: 'verified',
    tokenCount: '100',
    floorAsk: {
      id: '0x8d9ac3875c6939f9085346e9ff869af643a4d3085da1c6d4d1c47ce49360ca3f',
      price: {
        currency: {
          contract: '0x0000000000000000000000000000000000000000',
          name: 'Ether',
          symbol: 'ETH',
          decimals: 18,
        },
        amount: {
          raw: '400000000000000000',
          decimal: 0.4,
          usd: 1206.43334,
          native: 0.4,
        },
      },
      maker: '0x02e1821ad27d690cf2ee2af83aaf957dacfd5966',
      validFrom: 1718582323,
      validUntil: 1721174204,
      source: {
        id: '0x5b3256965e7c3cf26e11fcaf296dfc8807c01073',
        domain: 'opensea.io',
        name: 'OpenSea',
        icon: 'https://raw.githubusercontent.com/reservoirprotocol/assets/main/sources/opensea-logo.svg',
        url: 'https://opensea.io/assets/ethereum/0x7c3ea2b7b3befa1115ab51c09f0c9f245c500b18/23000002',
      },
    },
    royaltiesBps: 1000,
    royalties: [
      { bps: 250, recipient: '0x43a7d26a271f5801b8092d94dfd5b36ea5d01f5f' },
      { bps: 750, recipient: '0x5f19463dda395e08b78b99a99c52413ed941edf7' },
    ],
  },
  logo: 'https://img.reservoir.tools/images/v2/mainnet/m8Rol%2FE80oMmjzi7K7IQ0u6HzXVyHUh6MaSEPbYQy1GRP1ztTkhG1VSzAwMMXv97QfX8ZgwGwpR8nf9yb12HQqI%2BXfaLY%2BhMdAJk7UThICr3VpXqP8R9a7UJJWaudViqrlaZXcB%2B9WiV9avzgRprPEfJ1chTNYa3%2B36V9Areb6V%2BqwbskYYLZjPXCrV525seJSJnfQqrVwl64p9PV9sCkw%3D%3D?width=250',
};

let mockUseParamsValues: {
  collectible: typeof TEST_COLLECTIBLE & {
    lastSale?: {
      orderSource?: string;
      price?: {
        amount?: {
          usd?: number;
          native?: number;
        };
      };
    };
  };
  source?: 'mobile-nft-list' | 'mobile-nft-list-page';
} = {
  collectible: TEST_COLLECTIBLE,
};

jest.mock('../../../util/navigation/navUtils', () => ({
  ...jest.requireActual('../../../util/navigation/navUtils'),
  useParams: jest.fn(() => mockUseParamsValues),
}));

const RerenderHarness = (): React.ReactElement => {
  const [, setTick] = useState(0);

  return React.createElement(
    React.Fragment,
    null,
    React.createElement(Pressable, {
      testID: 'force-rerender',
      onPress: () => setTick((tick) => tick + 1),
    }),
    React.createElement(QrScanner),
  );
};

describe('NftDetails', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseParamsValues = {
      collectible: TEST_COLLECTIBLE,
    };
  });

  it('renders correctly', () => {
    const { getByText } = renderScreen(
      QrScanner,
      { name: 'NftDetails' },
      { state: initialState },
    );

    expect(getByText(TEST_COLLECTIBLE.name)).toBeOnTheScreen();
    expect(getByText(TEST_COLLECTIBLE.collection.name)).toBeOnTheScreen();
  });

  it('hides empty price and attributes sections', () => {
    mockUseParamsValues = {
      collectible: {
        ...TEST_COLLECTIBLE,
        attributes: [],
        topBid: {
          ...TEST_COLLECTIBLE.topBid,
          price: {
            ...TEST_COLLECTIBLE.topBid.price,
            amount: {
              ...TEST_COLLECTIBLE.topBid.price.amount,
              native: 0,
            },
          },
        },
      },
    };

    const { queryByText } = renderScreen(
      QrScanner,
      { name: 'NftDetails' },
      { state: initialState },
    );

    expect(queryByText('Price')).not.toBeOnTheScreen();
    expect(queryByText('Attributes')).not.toBeOnTheScreen();
  });

  it('shows the floor price in USD when there is no conversion rate', () => {
    const { getByText } = renderScreen(
      QrScanner,
      { name: 'NftDetails' },
      { state: initialState },
    );

    expect(getByText('$1,206.43')).toBeOnTheScreen();
  });

  it('opens the floor-price source in the Webview', () => {
    const { UNSAFE_getAllByType } = renderScreen(
      QrScanner,
      { name: 'NftDetails' },
      { state: initialState },
    );
    const floorPriceBoxes = UNSAFE_getAllByType(NftDetailsBox).filter(
      ({ props }) => props.title === strings('nft_details.highest_floor_price'),
    );
    expect(floorPriceBoxes).toHaveLength(1);

    fireEvent.press(floorPriceBoxes[0].findByType(TouchableOpacity));

    expect(mockNavigate).toHaveBeenCalledWith(
      ...expectedWebviewNavigation({
        url: TEST_COLLECTIBLE.collection.floorAsk.source.url,
      }),
    );
  });

  it('opens the last-sale source in the Webview', () => {
    const orderSource = 'https://opensea.io/assets/last-sale';
    mockUseParamsValues = {
      collectible: {
        ...TEST_COLLECTIBLE,
        lastSale: {
          orderSource,
          price: { amount: { usd: 10, native: 0.01 } },
        },
      },
    };

    const screen = renderScreen(
      QrScanner,
      { name: 'NftDetails' },
      { state: initialState },
    );
    const lastSaleBoxes = screen
      .UNSAFE_getAllByType(NftDetailsBox)
      .filter(({ props }) => props.title === strings('nft_details.bought_for'));
    expect(lastSaleBoxes).toHaveLength(1);

    fireEvent.press(lastSaleBoxes[0].findByType(TouchableOpacity));

    expect(mockNavigate).toHaveBeenCalledWith(
      ...expectedWebviewNavigation({ url: orderSource }),
    );
  });

  it('opens the contract address in the block explorer', () => {
    const screen = renderScreen(
      QrScanner,
      { name: 'NftDetails' },
      { state: initialState },
    );
    const contractBoxes = screen
      .UNSAFE_getAllByType(NftDetailsBox)
      .filter(
        ({ props }) => props.title === strings('nft_details.contract_address'),
      );
    expect(contractBoxes).toHaveLength(1);

    fireEvent.press(contractBoxes[0].findAllByType(TouchableOpacity)[0]);

    expect(mockNavigate).toHaveBeenCalledWith(
      ...expectedWebviewNavigation({
        url: etherscanLink.createTokenTrackerLink(
          TEST_COLLECTIBLE.address,
          '0x1',
        ),
      }),
    );
  });

  it('opens the highest-bid source in the Webview', () => {
    const screen = renderScreen(
      QrScanner,
      { name: 'NftDetails' },
      { state: initialState },
    );
    const bidRows = screen
      .UNSAFE_getAllByType(NftDetailsInformationRow)
      .filter(
        ({ props }) =>
          props.title === strings('nft_details.highest_current_bid'),
      );
    expect(bidRows).toHaveLength(1);

    fireEvent.press(bidRows[0].findByType(TouchableOpacity));

    expect(mockNavigate).toHaveBeenCalledWith(
      ...expectedWebviewNavigation({
        url: TEST_COLLECTIBLE.topBid.source.url,
      }),
    );
  });

  it('converts the floor price to the selected currency', () => {
    const nativeEthAssetId = 'eip155:1/slip44:60';
    const selectedCurrency: AssetsControllerState['selectedCurrency'] = 'eur';
    const ethInfo: AssetsControllerState['assetsInfo'][CaipAssetType] = {
      type: 'native',
      symbol: 'ETH',
      name: 'Ether',
      decimals: 18,
    };
    const ethPrice: AssetsControllerState['assetsPrice'][CaipAssetType] = {
      assetPriceType: 'fungible',
      price: 2000,
      usdPrice: 3000,
      lastUpdated: Date.now(),
    };
    const state = {
      engine: {
        backgroundState: {
          ...backgroundState,
          AssetsController: {
            ...backgroundState.AssetsController,
            selectedCurrency,
            assetsInfo: {
              ...backgroundState.AssetsController?.assetsInfo,
              [nativeEthAssetId]: ethInfo,
            },
            assetsPrice: {
              ...backgroundState.AssetsController?.assetsPrice,
              [nativeEthAssetId]: ethPrice,
            },
          },
        },
      },
    };

    const { getByText } = renderScreen(
      QrScanner,
      { name: 'NftDetails' },
      { state },
    );

    expect(getByText('€800.00')).toBeOnTheScreen();
  });

  it('copies the contract address when its copy icon is pressed', () => {
    const setStringSpy = jest
      .spyOn(ClipboardManager, 'setString')
      .mockResolvedValue();
    mockUseParamsValues = {
      collectible: {
        ...TEST_COLLECTIBLE,
        rarityRank: 0,
        topBid: {
          ...TEST_COLLECTIBLE.topBid,
          price: {
            ...TEST_COLLECTIBLE.topBid.price,
            amount: {
              ...TEST_COLLECTIBLE.topBid.price.amount,
              native: 0,
            },
          },
        },
        collection: {
          ...TEST_COLLECTIBLE.collection,
          floorAsk: {
            ...TEST_COLLECTIBLE.collection.floorAsk,
            price: {
              ...TEST_COLLECTIBLE.collection.floorAsk.price,
              amount: {
                ...TEST_COLLECTIBLE.collection.floorAsk.price.amount,
                native: 0,
                usd: 0,
              },
            },
          },
        },
      },
    };

    const { UNSAFE_getAllByType } = renderScreen(
      QrScanner,
      { name: 'NftDetails' },
      { state: initialState },
    );
    const contractCopyButton = UNSAFE_getAllByType(TouchableOpacity).find(
      (touchable) =>
        touchable
          .findAllByType(Icon)
          .some((icon) => icon.props.name === IconName.Copy),
    );

    expect(contractCopyButton).toBeDefined();
    fireEvent.press(contractCopyButton as ReactTestInstance);

    expect(setStringSpy).toHaveBeenCalledWith(TEST_COLLECTIBLE.address);
  });

  it('tracks NFT Details Opened event with mobile-nft-list source', () => {
    mockUseParamsValues = {
      collectible: TEST_COLLECTIBLE,
      source: 'mobile-nft-list',
    };

    renderScreen(QrScanner, { name: 'NftDetails' }, { state: initialState });

    expect(mockTrackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        properties: expect.objectContaining({
          chain_id: '1',
          source: 'mobile-nft-list',
        }),
      }),
    );
  });

  it('tracks NFT Details Opened event with mobile-nft-list-page source', () => {
    mockUseParamsValues = {
      collectible: TEST_COLLECTIBLE,
      source: 'mobile-nft-list-page',
    };

    renderScreen(QrScanner, { name: 'NftDetails' }, { state: initialState });

    expect(mockTrackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        properties: expect.objectContaining({
          chain_id: '1',
          source: 'mobile-nft-list-page',
        }),
      }),
    );
  });

  it('tracks NFT Details Opened event without source when not provided', () => {
    mockUseParamsValues = {
      collectible: TEST_COLLECTIBLE,
    };

    renderScreen(QrScanner, { name: 'NftDetails' }, { state: initialState });

    expect(mockTrackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        properties: expect.objectContaining({
          chain_id: '1',
        }),
      }),
    );
    // Verify source is not included when not provided
    const callArgs = mockTrackEvent.mock.calls[0][0];
    expect(callArgs.properties).not.toHaveProperty('source');
  });

  it('tracks NFT details opened once across re-renders', () => {
    mockUseParamsValues = {
      collectible: TEST_COLLECTIBLE,
      source: 'mobile-nft-list',
    };

    const { getByTestId } = renderScreen(
      RerenderHarness,
      { name: 'NftDetails' },
      { state: initialState },
    );

    expect(mockTrackEvent).toHaveBeenCalledTimes(1);

    fireEvent.press(getByTestId('force-rerender'));

    expect(mockTrackEvent).toHaveBeenCalledTimes(1);
  });

  it('tracks NFT details opened again when the source changes', () => {
    mockUseParamsValues = {
      collectible: TEST_COLLECTIBLE,
      source: 'mobile-nft-list',
    };

    const { getByTestId } = renderScreen(
      RerenderHarness,
      { name: 'NftDetails' },
      { state: initialState },
    );

    mockUseParamsValues = {
      collectible: TEST_COLLECTIBLE,
      source: 'mobile-nft-list-page',
    };
    fireEvent.press(getByTestId('force-rerender'));

    expect(mockTrackEvent).toHaveBeenCalledTimes(2);
    expect(mockTrackEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        properties: expect.objectContaining({
          chain_id: '1',
          source: 'mobile-nft-list-page',
        }),
      }),
    );
  });
});
