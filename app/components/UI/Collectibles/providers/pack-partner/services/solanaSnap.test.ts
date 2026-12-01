import { SolScope } from '@metamask/keyring-api';
import { HandlerType } from '@metamask/snaps-utils';

import { SOLANA_WALLET_SNAP_ID } from '../../../../../../core/SnapKeyring/SolanaWalletSnap';
import {
  buildSignPackPartnerBuyRequest,
  buildSignPackPartnerBuybackRequest,
  isSnapMethodUnsupported,
  signPackPartnerBuy,
  signPackPartnerBuyback,
  type SnapRequestFn,
} from './solanaSnap';

let mockScope: string = SolScope.Mainnet;

jest.mock('../constants/packPartner', () =>
  Object.defineProperty(
    { ...jest.requireActual('../constants/packPartner') },
    'PACK_PARTNER_SCOPE',
    { get: (): string => mockScope },
  ),
);

afterEach(() => {
  mockScope = SolScope.Mainnet;
});

const ACCOUNT_ID = '3f1c2b7e-8a4d-4c1e-9f0a-2b6d5e7c8a91';
const TRANSACTION = 'cHJlc2lnbmVkLXRyYW5zYWN0aW9u';
const SIGNED_RESPONSE = {
  signedTransaction: 'snap-signed-transaction',
  signature: 'transaction-signature',
};
const ASSET_ADDRESS = '11111111111111111111111111111111';
const BUY_PARAMS = {
  accountId: ACCOUNT_ID,
  transaction: TRANSACTION,
  amount: '25000000',
};
const BUYBACK_PARAMS = {
  ...BUY_PARAMS,
  assetAddress: ASSET_ADDRESS,
  expectedStandard: 'core' as const,
};

const operations = [
  {
    name: 'buy',
    method: 'signPackPartnerBuy',
    context: { amount: BUY_PARAMS.amount },
    buildRequest: (): ReturnType<typeof buildSignPackPartnerBuyRequest> =>
      buildSignPackPartnerBuyRequest(BUY_PARAMS),
    sign: async (
      request: SnapRequestFn,
    ): ReturnType<typeof signPackPartnerBuy> =>
      signPackPartnerBuy(request, BUY_PARAMS),
  },
  {
    name: 'buyback',
    method: 'signPackPartnerBuyback',
    context: {
      amount: BUYBACK_PARAMS.amount,
      assetAddress: ASSET_ADDRESS,
      expectedStandard: 'core',
    },
    buildRequest: (): ReturnType<typeof buildSignPackPartnerBuybackRequest> =>
      buildSignPackPartnerBuybackRequest(BUYBACK_PARAMS),
    sign: async (
      request: SnapRequestFn,
    ): ReturnType<typeof signPackPartnerBuyback> =>
      signPackPartnerBuyback(request, BUYBACK_PARAMS),
  },
] as const;

const expectedRequest = (
  method: string,
  context: Record<string, string>,
  scope = SolScope.Mainnet,
): Parameters<SnapRequestFn>[0] => ({
  origin: 'metamask',
  snapId: SOLANA_WALLET_SNAP_ID,
  handler: HandlerType.OnClientRequest,
  request: {
    jsonrpc: '2.0',
    id: expect.any(String),
    method,
    params: { accountId: ACCOUNT_ID, transaction: TRANSACTION, scope, context },
  },
});

describe.each(operations)('$name signing', (operation) => {
  it('sends the confirmed intent to the Solana Snap client handler', async () => {
    const request = jest.fn().mockResolvedValue(SIGNED_RESPONSE);

    await operation.sign(request);

    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0][0]).toStrictEqual(
      expectedRequest(operation.method, operation.context),
    );
  });

  it('uses a new request id each time', () => {
    const first = operation.buildRequest();
    const second = operation.buildRequest();

    expect(first.request.id).not.toBe(second.request.id);
  });

  it('returns the signed transaction and its signature', async () => {
    const request = jest.fn().mockResolvedValue(SIGNED_RESPONSE);

    const result = await operation.sign(request);

    expect(result).toStrictEqual(SIGNED_RESPONSE);
  });

  it.each([
    ['a blank signature', { ...SIGNED_RESPONSE, signature: ' \t' }],
    [
      'blank transaction bytes',
      { ...SIGNED_RESPONSE, signedTransaction: ' \t' },
    ],
    ['missing transaction bytes', { signature: SIGNED_RESPONSE.signature }],
  ])('rejects %s', async (_label, response) => {
    const request = jest.fn().mockResolvedValue(response);

    const result = operation.sign(request);

    await expect(result).rejects.toMatchObject({ code: 'SIGNING_REJECTED' });
  });

  const unsupportedNft =
    'NFT standard is not supported for silent buyback signing';
  it.each([
    [
      'missing method',
      Object.assign(new Error('Method not found'), { code: -32601 }),
      'SNAP_UNSUPPORTED',
    ],
    [
      'rejected transfer',
      Object.assign(new Error('Invalid params'), {
        data: {
          cause: { message: 'USDC transfer does not match confirmed intent' },
        },
      }),
      'SIGNING_REJECTED',
    ],
    ['unsupported NFT', new Error(unsupportedNft), 'SIGNING_REJECTED'],
    [
      'nested unsupported NFT',
      {
        message: 'An error occurred while signing',
        data: { cause: { message: unsupportedNft } },
      },
      'SIGNING_REJECTED',
    ],
  ] as const)('classifies the %s error', async (_label, error, code) => {
    const request = jest.fn().mockRejectedValue(error);

    const result = operation.sign(request);

    await expect(result).rejects.toMatchObject({
      code,
      retryable: false,
      message: `Solana snap: ${code}`,
    });
  });
});

describe('compressed NFT buybacks', () => {
  it.each([SolScope.Mainnet, SolScope.Devnet])(
    'passes the compressed asset ID and base-unit refund unchanged on %s',
    (scope) => {
      mockScope = scope;
      const expectedStandard = 'cnft-core';

      const request = buildSignPackPartnerBuybackRequest({
        ...BUYBACK_PARAMS,
        expectedStandard,
      });

      expect(request).toStrictEqual(
        expectedRequest(
          'signPackPartnerBuyback',
          {
            amount: BUYBACK_PARAMS.amount,
            assetAddress: ASSET_ADDRESS,
            expectedStandard,
          },
          scope,
        ),
      );
    },
  );
});

describe('isSnapMethodUnsupported', () => {
  it.each([
    ['a method not found code', { code: -32601, message: 'x' }],
    ['a nested method not found code', { data: { cause: { code: -32601 } } }],
    ['a method not found message', new Error('Method not found')],
    [
      'an unsupported method message',
      new Error('The method "signPackPartnerBuy" does not exist'),
    ],
    [
      'a named unsupported buyback method',
      new Error('The method "signPackPartnerBuyback" is not supported'),
    ],
  ])('detects %s', (_label, error) => {
    expect(isSnapMethodUnsupported(error)).toBe(true);
  });

  it.each([
    ['a user rejection', new Error('User rejected the request')],
    ['an invalid params error', { code: -32602, message: 'Invalid params' }],
    ['a non error value', undefined],
    [
      'an unsupported NFT standard',
      new Error('NFT standard is not supported for silent buyback signing'),
    ],
    ['an absent account', new Error('Account does not exist')],
    ['an unsupported network', new Error('Network is not supported')],
  ])('ignores %s', (_label, error) => {
    expect(isSnapMethodUnsupported(error)).toBe(false);
  });
});
