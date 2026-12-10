/**
 * Mock response data for Polygon Transaction Sentinel API
 * Endpoint: https://tx-sentinel-polygon-mainnet.api.cx.metamask.io/
 * Method: infura_simulateTransactions
 */

import {
  PROXY_WALLET_ADDRESS,
  USDC_CONTRACT_ADDRESS,
  CONDITIONAL_TOKENS_CONTRACT_ADDRESS,
  POLYGON_PUSD_TOKEN_ADDRESS,
  USER_WALLET_ADDRESS,
} from './polymarket-constants.ts';

/**
 * Gas-station fee quote shape parsed by TransactionController `getGasFeeTokens`
 * (`fees[0].tokenFees` → `GasFeeToken[]`). Safe Predict withdraw confirmation
 * calls `PredictController.isWithdrawGasFeeTokenAvailable`, which requires pUSD
 * (MATIC_CONTRACTS_V2.collateral) in this list when native MATIC/POL looks short.
 * Without tokenFees the quote is `[]`, confirm stays disabled behind the
 * insufficient-MATIC alert (Appium: confirm-button still not enabled).
 */
const POLYGON_PUSD_GAS_FEE_TOKEN = {
  token: {
    address: POLYGON_PUSD_TOKEN_ADDRESS,
    decimals: 6,
    symbol: 'pUSD',
  },
  balanceNeededToken: '0x2710',
  currentBalanceToken: '0x5f5e100',
  // Same fee-recipient shape used by gas-fee-tokens EIP-7702 Appium mocks.
  feeRecipient: '0xBAB951a55b61dfAe21Ff7C3501142B397367F026',
  rateWei: '0x216FF33813A80',
  serviceFee: '0x0',
  transferEstimate: '0x5208',
};

const POLYGON_SENTINEL_FEE_LEVEL = {
  maxFeePerGas: '0xe49f91ac',
  maxPriorityFeePerGas: '0x3b9aca04',
  gas: '0xa49f3',
  balanceNeeded: '0xDE0FFF5E909F768',
  currentBalance: '0x3635C9ADC5DEA00000',
  error: '',
  tokenFees: [POLYGON_PUSD_GAS_FEE_TOKEN],
};

/**
 * Creates a mock transaction sentinel response
 * @param fromAddress - The address initiating the transaction (defaults to USER_WALLET_ADDRESS)
 * @param txData - Optional transaction data
 */
export const createTransactionSentinelResponse = (
  fromAddress: string = USER_WALLET_ADDRESS,
  txData: string = '0x',
) => {
  const fromAddressLower = fromAddress.toLowerCase();

  return {
    jsonrpc: '2.0',
    result: {
      transactions: [
        {
          return: '0x',
          status: '0x1',
          gasUsed: '0x94670',
          gasLimit: '0xa49f3',
          fees: [POLYGON_SENTINEL_FEE_LEVEL],
          stateDiff: {
            post: {
              [PROXY_WALLET_ADDRESS.toLowerCase()]: {
                storage: {
                  '0x0000000000000000000000000000000000000000000000000000000000000005':
                    '0x0000000000000000000000000000000000000000000000000000000000000005',
                },
              },
              [USDC_CONTRACT_ADDRESS.toLowerCase()]: {
                storage: {
                  '0x6c9d8da808c4176bc7760cdb6a5717fcd40ed188da2cbfe50d45ec0f9980e51f':
                    '0x0000000000000000000000000000000000000000000000000000000928914141a40b6',
                  '0xc20a2bd7b83aedfbab0323940b3903b738f93ec72467f2a031096f5984f2eef2':
                    '0x000000000000000000000000000000000000000000000000000000009f65193',
                },
              },
              [CONDITIONAL_TOKENS_CONTRACT_ADDRESS.toLowerCase()]: {
                storage: {},
              },
              [fromAddressLower]: {
                nonce: '0x8',
              },
            },
            pre: {
              [PROXY_WALLET_ADDRESS.toLowerCase()]: {
                balance: '0x0',
                nonce: '0x1',
                storage: {
                  '0x0000000000000000000000000000000000000000000000000000000000000005':
                    '0x0000000000000000000000000000000000000000000000000000000000000004',
                },
              },
              [USDC_CONTRACT_ADDRESS.toLowerCase()]: {
                balance: '0x732bcde9f95acaf',
                nonce: '0x1',
                storage: {
                  '0x6c9d8da808c4176bc7760cdb6a5717fcd40ed188da2cbfe50d45ec0f9980e51f':
                    '0x000000000000000000000000000000000000000000000000000000092891ae5c136',
                  '0xc20a2bd7b83aedfbab0323940b3903b738f93ec72467f2a031096f5984f2eef2':
                    '0x000000000000000000000000000000000000000000000000000000032ad113',
                },
              },
              [CONDITIONAL_TOKENS_CONTRACT_ADDRESS.toLowerCase()]: {
                balance: '0x0',
                nonce: '0x1',
                storage: {},
              },
              [fromAddressLower]: {
                balance: '0xbef99c35dbe4d92',
                nonce: '0x7',
              },
            },
          },
          callTrace: {
            from: fromAddressLower,
            to: fromAddressLower,
            type: 'CALL',
            gas: '0xa49f3',
            gasUsed: '0x94670',
            value: '0x0',
            input: txData,
            output: '0x',
            error: '',
            calls: null,
          },
        },
      ],
      blockNumber: '0x4a9637e',
      id: 'd1574ab9-ecba-4e33-bf48-b04388a25589',
    },
    id: '7',
  };
};

/**
 * Creates a basic fallback transaction sentinel response (for error cases)
 */
export const createBasicTransactionSentinelResponse = () => ({
  jsonrpc: '2.0',
  result: {
    transactions: [
      {
        return: '0x',
        status: '0x1',
        gasUsed: '0x94670',
        gasLimit: '0xa49f3',
        fees: [POLYGON_SENTINEL_FEE_LEVEL],
        stateDiff: {},
      },
    ],
    blockNumber: '0x4a9637e',
  },
  id: '7',
});
