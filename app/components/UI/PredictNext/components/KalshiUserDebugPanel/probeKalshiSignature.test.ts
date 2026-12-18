import { Platform } from 'react-native';
import Engine from '../../../../../core/Engine';
import { analytics } from '../../../../../util/analytics/analytics';
import packageJSON from '../../../../../../package.json';
import {
  PredictApiReadClient,
  PredictHttpError,
  type PredictApiReadClientOptions,
} from '../../adapters/remote/PredictApiReadClient';
import { getPredictApiUrl } from '../../config/predictClusterUrls';
import { probeKalshiSignature } from './probeKalshiSignature';

const mockFetchBalance = jest.fn();

jest.mock('../../../../../util/analytics/analytics', () => ({
  analytics: { isEnabled: jest.fn() },
}));

jest.mock('../../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      AuthenticationController: {
        getBearerToken: jest.fn(),
      },
    },
    controllerMessenger: {
      call: jest.fn(),
    },
  },
}));

jest.mock('../../adapters/remote/PredictApiReadClient', () => {
  const actual = jest.requireActual(
    '../../adapters/remote/PredictApiReadClient',
  );
  return {
    ...actual,
    PredictApiReadClient: jest.fn(() => ({
      fetchBalance: mockFetchBalance,
    })),
  };
});

const getBearerToken = Engine.context.AuthenticationController
  .getBearerToken as jest.Mock;
const messengerCall = Engine.controllerMessenger.call as jest.Mock;
const MockClient = PredictApiReadClient as unknown as jest.Mock;

const classificationCases: [number, string | undefined, string][] = [
  [
    403,
    'venue_account_not_enabled',
    'Kalshi accepted signature · account not enabled (venue_account_not_enabled)',
  ],
  [
    502,
    'venue_auth_rejected',
    'Kalshi rejected signature (venue_auth_rejected)',
  ],
  [
    403,
    'venue_authorization_invalid',
    'predict-api rejected signature (venue_authorization_invalid)',
  ],
  [
    400,
    'venue_authorization_malformed',
    'predict-api rejected request (venue_authorization_malformed)',
  ],
  [
    403,
    'venue_authorization_required',
    'predict-api rejected request (venue_authorization_required)',
  ],
  [
    409,
    'venue_signature_expired',
    'signature expired (venue_signature_expired)',
  ],
  [
    409,
    'venue_profile_update_required',
    'signing profile unavailable (venue_profile_update_required)',
  ],
  [
    503,
    'venue_profile_not_ready',
    'signing profile unavailable (venue_profile_not_ready)',
  ],
  [400, 'venue_signing_refused', 'not signed (venue_signing_refused)'],
  [400, 'venue_signing_unavailable', 'not signed (venue_signing_unavailable)'],
  [401, undefined, 'signed out (HTTP 401)'],
  [503, 'venue_unavailable', 'HTTP 503 venue_unavailable'],
];

const proposed = {
  method: 'GET' as const,
  path: '/trade-api/v2/portfolio/balance',
  query: '',
};

const signReadHeader = {
  name: 'Venue-Authorization',
  value: 'signed-header',
};

type SigningStep = 'sign' | 'invalidate';

/** Makes the next balance read drive the probe client's signing hooks the
 * way the signed-read flow would, then succeed. */
const resolveBalanceAfter = (steps: SigningStep[]): void => {
  mockFetchBalance.mockImplementationOnce(async () => {
    const options = MockClient.mock.calls.at(
      -1,
    )?.[0] as PredictApiReadClientOptions;
    for (const step of steps) {
      if (step === 'sign') {
        await options.signRead?.(proposed);
      } else {
        options.invalidateSigningSession?.();
      }
    }
    return { kind: 'result' };
  });
};

describe('probeKalshiSignature', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getBearerToken.mockResolvedValue('mm-token');
    messengerCall.mockImplementation(async (method: string) =>
      method === 'PredictDeviceAuthService:signRead'
        ? signReadHeader
        : undefined,
    );
  });

  it('wires a device-signed balance read to the active client and Engine', async () => {
    resolveBalanceAfter(['sign']);
    jest.mocked(analytics.isEnabled).mockReturnValue(true);

    await expect(probeKalshiSignature()).resolves.toBe(
      'Kalshi accepted signature (HTTP 200)',
    );

    const options = MockClient.mock.calls[0][0] as PredictApiReadClientOptions;

    expect(options.baseUrl).toBe(getPredictApiUrl());
    expect(options.clientVersion).toBe(packageJSON.version);
    expect(options.clientPlatform).toBe(Platform.OS);
    expect(options.getAnalyticsEnabled()).toBe(true);
    await expect(options.getBearerToken()).resolves.toBe('mm-token');
    await expect(options.signRead?.(proposed)).resolves.toEqual(signReadHeader);
    options.invalidateSigningSession?.();

    expect(getBearerToken).toHaveBeenCalledTimes(1);
    expect(messengerCall).toHaveBeenCalledWith(
      'PredictDeviceAuthService:signRead',
      proposed,
    );
    expect(messengerCall).toHaveBeenCalledWith(
      'PredictDeviceAuthService:invalidateA2t',
    );
    expect(mockFetchBalance).toHaveBeenCalledWith('kalshi');
  });

  it('does not claim acceptance when the 200 needed no signature', async () => {
    resolveBalanceAfter([]);

    await expect(probeKalshiSignature()).resolves.toBe(
      'HTTP 200 without a signature request (signature not tested)',
    );
  });

  it('does not count a read the Engine could not sign', async () => {
    messengerCall.mockResolvedValue(undefined);
    resolveBalanceAfter(['sign']);

    await expect(probeKalshiSignature()).resolves.toBe(
      'HTTP 200 without a signature request (signature not tested)',
    );
  });

  it('reports a success that needed a re-sign after an invalid signature', async () => {
    resolveBalanceAfter(['sign', 'invalidate', 'sign']);

    await expect(probeKalshiSignature()).resolves.toBe(
      'Kalshi accepted signature after re-sign (first was venue_authorization_invalid)',
    );
  });

  it('reports how many signatures a success took when more than one', async () => {
    resolveBalanceAfter(['sign', 'sign']);

    await expect(probeKalshiSignature()).resolves.toBe(
      'Kalshi accepted signature (HTTP 200, 2 signatures)',
    );
  });

  it.each(classificationCases)(
    'classifies %s %s',
    async (status, code, expected) => {
      mockFetchBalance.mockRejectedValueOnce(
        new PredictHttpError(status, code),
      );

      await expect(probeKalshiSignature()).resolves.toBe(expected);
    },
  );

  it('reports an unexpected error inline', async () => {
    mockFetchBalance.mockRejectedValueOnce(new Error('boom'));

    await expect(probeKalshiSignature()).resolves.toBe('error: boom');
  });
});
