import type { StatusTypes } from '@metamask/bridge-controller';
import type {
  BridgeGetTokensResponse,
  BridgeGetTxStatusResponse,
} from '../../api-response-types';

const BRIDGE_TOP_ASSETS_CHAIN_1 = [
  {
    address: '0x0000000000000000000000000000000000000000',
    symbol: 'ETH',
  },
  {
    address: '0x6B175474E89094C44Da98b954EedeAC495271d0F',
    symbol: 'DAI',
  },
  {
    address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
    symbol: 'USDC',
  },
  {
    address: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
    symbol: 'USDT',
  },
  {
    address: '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599',
    symbol: 'WBTC',
  },
  {
    address: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
    symbol: 'WETH',
  },
  {
    address: '0xc5f0f7b66764F6ec8C8Dff7BA683102295E16409',
    symbol: 'FDUSD',
  },
  {
    address: '0x75231F58b43240C9718Dd58B4967c5114342a86c',
    symbol: 'OKB',
  },
  {
    address: '0x514910771AF9Ca656af840dff83E8264EcF986CA',
    symbol: 'LINK',
  },
  {
    address: '0xB8c77482e45F1F44dE1745F52C74426C631bDD52',
    symbol: 'BNB',
  },
  {
    address: '0x57e114B691Db790C35207b2e685D4A43181e6061',
    symbol: 'ENA',
  },
  {
    address: '0x0b38210ea11411557c13457D4dA7dC6ea731B88a',
    symbol: 'API3',
  },
  {
    address: '0x6982508145454Ce325dDbE47a25d4ec3d2311933',
    symbol: 'PEPE',
  },
  {
    address: '0xB50721BCf8d664c30412Cfbc6cf7a15145234ad1',
    symbol: 'ARB',
  },
  {
    address: '0x7Fc66500c84A76Ad7e9c93437bFc5Ac33E2DDaE9',
    symbol: 'AAVE',
  },
  {
    address: '0xcb1592591996765Ec0eFc1f92599A19767ee5ffA',
    symbol: 'BIO',
  },
  {
    address: '0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf',
    symbol: 'CBBTC',
  },
  {
    address: '0x3c3a81e81dc49A522A592e7622A7E711c06bf354',
    symbol: 'MNT',
  },
  {
    address: '0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984',
    symbol: 'UNI',
  },
  {
    address: '0x8d0D000Ee44948FC98c9B98A4FA4921476f08B0d',
    symbol: 'USD1',
  },
  {
    address: '0xb131f4A55907B10d1F0A50d8ab8FA09EC342cd74',
    symbol: 'MEME',
  },
  {
    address: '0xD533a949740bb3306d119CC777fa900bA034cd52',
    symbol: 'CRV',
  },
  {
    address: '0x1151CB3d861920e07a38e03eEAd12C32178567F6',
    symbol: 'BONK',
  },
  {
    address: '0x54D2252757e1672EEaD234D27B1270728fF90581',
    symbol: 'BGB',
  },
  {
    address: '0x4c9EDD5852cd905f086C759E8383e09bff1E68B3',
    symbol: 'USDE',
  },
  {
    address: '0x95aD61b0a150d79219dCF64E1E6Cc01f0B64C4cE',
    symbol: 'SHIB',
  },
  {
    address: '0x163f8C2467924be0ae7B5347228CABF260318753',
    symbol: 'WLD',
  },
  {
    address: '0x85F17Cf997934a597031b2E18a9aB6ebD4B9f6a4',
    symbol: 'NEAR',
  },
  {
    address: '0x44ff8620b8cA30902395A7bD3F2407e1A091BF73',
    symbol: 'VIRTUAL',
  },
  {
    address: '0x5A98FcBEA516Cf06857215779Fd812CA3beF1B32',
    symbol: 'LDO',
  },
  {
    address: '0x50327c6c5a14DCaDE707ABad2E27eB517df87AB5',
    symbol: 'WTRX',
  },
  {
    address: '0x8207c1FfC5B6804F6024322CcF34F29c3541Ae26',
    symbol: 'OGN',
  },
  {
    address: '0x455e53CBB86018Ac2B8092FdCd39d8444aFFC3F6',
    symbol: 'POL',
  },
  {
    address: '0xfAbA6f8e4a5E8Ab82F62fe7C39859FA577269BE3',
    symbol: 'ONDO',
  },
  {
    address: '0xA6089DBfED19D1bCd43146BbDCa2b8f9d9f84A9A',
    symbol: 'UGOLD',
  },
  {
    address: '0xe28b3B32B6c345A34Ff64674606124Dd5Aceca30',
    symbol: 'INJ',
  },
  {
    address: '0x6a6c2adA3Ce053561C2FbC3eE211F23d9b8C520a',
    symbol: 'TON',
  },
  {
    address: '0x808507121B80c02388fAd14726482e061B8da827',
    symbol: 'PENDLE',
  },
  {
    address: '0x93A2Db22B7c736B341C32Ff666307F4a9ED910F5',
    symbol: 'HYPER',
  },
  {
    address: '0x3f80B1c54Ae920Be41a77f8B902259D48cf24cCf',
    symbol: 'KERNEL',
  },
  {
    address: '0x8292Bb45bf1Ee4d140127049757C2E0fF06317eD',
    symbol: 'RLUSD',
  },
  {
    address: '0x74232704659ef37c08995e386A2E26cc27a8d7B1',
    symbol: 'STRIKE',
  },
  {
    address: '0xcf0C122c6b73ff809C693DB761e7BaeBe62b6a2E',
    symbol: 'FLOKI',
  },
  {
    address: '0x04Fa0d235C4abf4BcF4787aF4CF447DE572eF828',
    symbol: 'UMA',
  },
  {
    address: '0x152649eA73beAb28c5b49B26eb48f7EAD6d4c898',
    symbol: 'CAKE',
  },
  {
    address: '0xa3931d71877C0E7a3148CB7Eb4463524FEc27fbD',
    symbol: 'SUSDS',
  },
  {
    address: '0xBA11D00c5f74255f56a5E366F4F77f5A186d7f55',
    symbol: 'BAND',
  },
  {
    address: '0x6BEF15D938d4E72056AC92Ea4bDD0D76B1C4ad29',
    symbol: 'PROVE',
  },
  {
    address: '0xA40640458FBc27b6EefEdeA1E9C9E17d4ceE7a21',
    symbol: 'AEUR',
  },
  {
    address: '0xd1d2Eb1B1e90B638588728b4130137D262C87cae',
    symbol: 'GALA',
  },
  {
    address: '0xFe0c30065B384F05761f15d0CC899D4F9F9Cc0eB',
    symbol: 'ETHFI',
  },
  {
    address: '0x6c3ea9036406852006290770BEdFcAbA0e23A0e8',
    symbol: 'PYUSD',
  },
  {
    address: '0xc20059e0317DE91738d13af027DfC4a50781b066',
    symbol: 'SPK',
  },
  {
    address: '0x7B43E3875440B44613DC3bC08E7763e6Da63C8f8',
    symbol: 'USDR',
  },
  {
    address: '0x925206b8a707096Ed26ae47C84747fE0bb734F59',
    symbol: 'WBT',
  },
  {
    address: '0x4C1746A800D224393fE2470C70A35717eD4eA5F1',
    symbol: 'PLUME',
  },
  {
    address: '0xC18360217D8F7Ab5e7c516566761Ea12Ce7F9D72',
    symbol: 'ENS',
  },
  {
    address: '0x9f8F72aA9304c8B593d555F12eF6589cC3A579A2',
    symbol: 'MKR',
  },
  {
    address: '0xec53bF9167f50cDEB3Ae105f56099aaaB9061F83',
    symbol: 'EIGEN',
  },
  {
    address: '0xaea46A60368A7bD060eec7DF8CBa43b7EF41Ad85',
    symbol: 'FET',
  },
  {
    address: '0x45804880De22913dAFE09f4980848ECE6EcbAf78',
    symbol: 'PAXG',
  },
  {
    address: '0xaeDf386B755465871fF874E3E37Af5976E247064',
    symbol: 'FTN',
  },
  {
    address: '0x6c5bA91642F10282b576d91922Ae6448C9d52f4E',
    symbol: 'PHA',
  },
  {
    address: '0x6E2a43be0B1d33b726f0CA3b8de60b3482b8b050',
    symbol: 'ARKM',
  },
  {
    address: '0xfb072b42907dA2Bf7A8E8cB5dCAa790D45Fd81a8',
    symbol: 'K',
  },
  {
    address: '0x31c8EAcBFFdD875c74b94b077895Bd78CF1E64A3',
    symbol: 'RAD',
  },
  {
    address: '0x94314a14Df63779c99C0764a30e0CD22fA78fC0E',
    symbol: 'EPIC',
  },
  {
    address: '0x7f39C581F595B53c5cb19bD0b3f8dA6c935E2Ca0',
    symbol: 'WSTETH',
  },
  {
    address: '0xB0c7a3Ba49C7a6EaBa6cD4a96C55a1391070Ac9A',
    symbol: 'MAGIC',
  },
  {
    address: '0x00c83aeCC790e8a4453e5dD3B0B4b3680501a7A7',
    symbol: 'SKL',
  },
  {
    address: '0xE0f63A424a4439cBE457D80E4f4b51aD25b2c56C',
    symbol: 'SPX',
  },
  {
    address: '0x61EC85aB89377db65762E234C946b5c25A56E99e',
    symbol: 'HTX',
  },
  {
    address: '0xc83e27f270cce0A3A3A29521173a83F402c1768b',
    symbol: 'USDQ',
  },
  {
    address: '0x3845badAde8e6dFF049820680d1F14bD3903a5d0',
    symbol: 'SAND',
  },
  {
    address: '0x6985884C4392D348587B19cb9eAAf157F13271cd',
    symbol: 'ZRO',
  },
  {
    address: '0x58D97B57BB95320F9a05dC918Aef65434969c2B2',
    symbol: 'MORPHO',
  },
  {
    address: '0x7A58c0Be72BE218B41C608b7Fe7C5bB630736C71',
    symbol: 'PEOPLE',
  },
  {
    address: '0x1aBaEA1f7C830bD89Acc67eC4af516284b1bC33c',
    symbol: 'EURC',
  },
  {
    address: '0xa2E3356610840701BDf5611a53974510Ae27E2e1',
    symbol: 'WBETH',
  },
  {
    address: '0x812Ba41e071C7b7fA4EBcFB62dF5F45f6fA853Ee',
    symbol: 'NEIRO',
  },
  {
    address: '0xba5BDe662c17e2aDFF1075610382B9B691296350',
    symbol: 'RARE',
  },
  {
    address: '0xc43C6bfeDA065fE2c4c11765Bf838789bd0BB5dE',
    symbol: 'RED',
  },
  {
    address: '0xB0fFa8000886e57F86dd5264b9582b2Ad87b2b91',
    symbol: 'W',
  },
  {
    address: '0x4d224452801ACEd8B2F0aebE155379bb5D594381',
    symbol: 'APE',
  },
  {
    address: '0x643C4E15d7d62Ad0aBeC4a9BD4b001aA3Ef52d66',
    symbol: 'SYRUP',
  },
  {
    address: '0x3593D125a4f7849a1B059E64F4517A86Dd60c95d',
    symbol: 'OM',
  },
  {
    address: '0xCa14007Eff0dB1f8135f4C25B34De49AB0d42766',
    symbol: 'STRK',
  },
  {
    address: '0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84',
    symbol: 'STETH',
  },
  {
    address: '0xa3EE21C306A700E682AbCdfe9BaA6A08F3820419',
    symbol: 'CTC',
  },
  {
    address: '0xAf5191B0De278C7286d6C7CC6ab6BB8A73bA2Cd6',
    symbol: 'STG',
  },
  {
    address: '0xc944E90C64B2c07662A292be6244BDf05Cda44a7',
    symbol: 'GRT',
  },
  {
    address: '0x14778860E937f509e651192a90589dE711Fb88a9',
    symbol: 'CYBER',
  },
  {
    address: '0x5F7827FDeb7c20b443265Fc2F40845B715385Ff2',
    symbol: 'EURCV',
  },
  {
    address: '0x7420B4b9a0110cdC71fB720908340C03F9Bc03EC',
    symbol: 'JASMY',
  },
  {
    address: '0x7448c7456a97769F6cD04F1E83A4a23cCdC46aBD',
    symbol: 'MAV',
  },
  {
    address: '0x68749665FF8D2d112Fa859AA293F07A622782F38',
    symbol: 'XAUT',
  },
  {
    address: '0xd459ECeddafcc1d876a3be7290A2E16e801073a3',
    symbol: 'BB',
  },
  {
    address: '0xbe0Ed4138121EcFC5c0E56B40517da27E6c5226B',
    symbol: 'ATH',
  },
  {
    address: '0x0F5D2fB29fb7d3CFeE444a200298f468908cC942',
    symbol: 'MANA',
  },
];

export const BRIDGE_TOKEN_DETAILS_CHAIN_1 = [
  {
    address: '0x0000000000000000000000000000000000000000',
    chainId: 1,
    assetId: 'eip155:1/slip44:60',
    symbol: 'ETH',
    decimals: 18,
    name: 'Ethereum',
    coingeckoId: 'ethereum',
    aggregators: [],
    occurrences: 100,
    iconUrl:
      'https://static.cx.metamask.io/api/v2/tokenIcons/assets/eip155/1/slip44/60.png',
    metadata: {},
  },
  {
    address: '0x6B175474E89094C44Da98b954EedeAC495271d0F',
    chainId: 1,
    assetId: 'eip155:1/erc20:0x6b175474e89094c44da98b954eedeac495271d0f',
    symbol: 'DAI',
    decimals: 18,
    name: 'Dai Stablecoin',
    coingeckoId: 'dai',
    aggregators: [
      'uniswapLabs',
      'metamask',
      'aave',
      'cmc',
      'coinGecko',
      'coinMarketCap',
      'openSwap',
      'zerion',
      'oneInch',
      'liFi',
      'xSwap',
      'socket',
      'rubic',
      'squid',
      'rango',
      'sonarwatch',
      'sushiSwap',
      'pmm',
      'bancor',
    ],
    occurrences: 19,
    iconUrl:
      'https://static.cx.metamask.io/api/v2/tokenIcons/assets/eip155/1/erc20/0x6b175474e89094c44da98b954eedeac495271d0f.png',
    metadata: {
      storage: {
        balance: 2,
        approval: 3,
      },
    },
  },
  {
    address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
    chainId: 1,
    assetId: 'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
    symbol: 'USDC',
    decimals: 6,
    name: 'USDC',
    coingeckoId: 'usd-coin',
    aggregators: [
      'uniswapLabs',
      'metamask',
      'aave',
      'coinGecko',
      'openSwap',
      'zerion',
      'oneInch',
      'liFi',
      'xSwap',
      'socket',
      'rubic',
      'squid',
      'rango',
      'sonarwatch',
      'sushiSwap',
      'pmm',
      'bancor',
    ],
    occurrences: 17,
    iconUrl:
      'https://static.cx.metamask.io/api/v2/tokenIcons/assets/eip155/1/erc20/0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48.png',
    metadata: {
      storage: {
        balance: 9,
        approval: 10,
      },
    },
  },
  {
    address: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
    chainId: 1,
    assetId: 'eip155:1/erc20:0xdac17f958d2ee523a2206206994597c13d831ec7',
    symbol: 'USDT',
    decimals: 6,
    name: 'Tether USD',
    coingeckoId: 'tether',
    aggregators: [
      'uniswapLabs',
      'metamask',
      'aave',
      'coinGecko',
      'openSwap',
      'zerion',
      'oneInch',
      'liFi',
      'xSwap',
      'socket',
      'rubic',
      'squid',
      'rango',
      'sonarwatch',
      'sushiSwap',
      'pmm',
      'bancor',
    ],
    occurrences: 17,
    iconUrl:
      'https://static.cx.metamask.io/api/v2/tokenIcons/assets/eip155/1/erc20/0xdac17f958d2ee523a2206206994597c13d831ec7.png',
    metadata: {
      storage: {
        balance: 2,
        approval: 5,
      },
    },
  },
  {
    address: '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599',
    chainId: 1,
    assetId: 'eip155:1/erc20:0x2260fac5e5542a773aa44fbcfedf7c193bc2c599',
    symbol: 'WBTC',
    decimals: 8,
    name: 'Wrapped BTC',
    coingeckoId: 'wrapped-bitcoin',
    aggregators: [
      'uniswapLabs',
      'metamask',
      'aave',
      'cmc',
      'coinGecko',
      'coinMarketCap',
      'openSwap',
      'zerion',
      'oneInch',
      'liFi',
      'xSwap',
      'socket',
      'rubic',
      'squid',
      'rango',
      'sonarwatch',
      'sushiSwap',
      'pmm',
      'bancor',
    ],
    occurrences: 19,
    iconUrl:
      'https://static.cx.metamask.io/api/v2/tokenIcons/assets/eip155/1/erc20/0x2260fac5e5542a773aa44fbcfedf7c193bc2c599.png',
    metadata: {
      storage: {
        balance: 0,
        approval: 2,
      },
    },
  },
] satisfies BridgeGetTokensResponse;

/** Minimal valid response for `GET /getQuoteStatus` (QuoteStatusGetResponse). */
const BRIDGE_QUOTE_STATUS_GET_RESPONSE = {
  submittedTx: {
    status: 'SUBMITTED',
    srcChain: {
      chainId: 1,
    },
  },
};

// Default `getTxStatus` body. The old default, `{ status: 'complete' }`, failed
// the controller's status validation (the enum is uppercase and `srcChain` is
// required), so BridgeStatusController threw and left the history item pending.
// A valid PENDING body keeps that outcome. Specs that need a transaction to
// complete override it with a COMPLETE body (`helpers/swap/bridge-mocks.ts`,
// `helpers/swap/smart-transactions-mocks.ts`).
export const BRIDGE_TX_STATUS_PENDING = {
  status: 'PENDING' as StatusTypes.PENDING,
  srcChain: { chainId: 1 },
} satisfies BridgeGetTxStatusResponse;

export const DEFAULT_BRIDGE_API_MOCKS = {
  GET: [
    {
      urlEndpoint: 'https://bridge.api.cx.metamask.io/networks/1/topAssets',
      response: BRIDGE_TOP_ASSETS_CHAIN_1,
      responseCode: 200,
    },
    {
      urlEndpoint:
        /^https:\/\/bridge\.(api|dev-api)\.cx\.metamask\.io\/getTokens\?chainId=1(&.*)?$/,
      response: BRIDGE_TOKEN_DETAILS_CHAIN_1,
      responseCode: 200,
    },
    {
      urlEndpoint:
        /^https:\/\/bridge\.(api|dev-api)\.cx\.metamask\.io\/getTxStatus(\?.*)?$/,
      response: BRIDGE_TX_STATUS_PENDING,
      responseCode: 200,
    },
    {
      urlEndpoint:
        /^https:\/\/bridge\.(api|dev-api)\.cx\.metamask\.io\/getQuoteStatus(\?.*)?$/,
      response: BRIDGE_QUOTE_STATUS_GET_RESPONSE,
      responseCode: 200,
    },
    {
      urlEndpoint:
        /^https:\/\/bridge\.(api|dev-api)\.cx\.metamask\.io\/v2\/orders\/limit(\?.*)?$/,
      response: { orders: [], hasNextPage: false, total: 0 },
      responseCode: 200,
    },
    {
      urlEndpoint:
        /^https:\/\/bridge\.(api|dev-api)\.cx\.metamask\.io\/v2\/orders\/recurring(\?.*)?$/,
      response: { orders: [], hasNextPage: false, total: 0 },
      responseCode: 200,
    },
  ],
  POST: [
    {
      urlEndpoint:
        /^https:\/\/bridge\.(api|dev-api)\.cx\.metamask\.io\/quote\/updateStatus$/,
      response: {},
      responseCode: 200,
    },
  ],
};
