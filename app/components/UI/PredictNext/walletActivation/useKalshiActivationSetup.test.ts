import { renderHook } from '@testing-library/react-native';
import { toChecksumHexAddress } from '@metamask/controller-utils';

import { useKalshiActivationSetup } from './useKalshiActivationSetup';

const mockClient = { activate: jest.fn(), getStatus: jest.fn() };
const mockCreateClient = jest.fn(() => mockClient);
let mockSignedIn = true;
let mockUnlocked = true;
let mockProfile: object | undefined = { id: 'profile' };
let mockAddress = '0xabc';
let mockAccounts = [
  { address: '0xABC', metadata: { name: 'Main' } },
  { address: '0xdef', metadata: { name: 'Other' } },
];
let mockDestination:
  | { status: 'ready'; mode: Record<string, unknown> }
  | { status: 'loading' }
  | { status: 'unavailable'; reason: 'error'; retry: () => void } = {
  status: 'ready',
  mode: { kind: 'demo', address: '0xdemo', network: 'base' },
};

jest.mock('react-redux', () => ({
  useSelector: (selector: () => unknown) => selector(),
}));
jest.mock('../../../../selectors/accountsController', () => ({
  selectEvmAddress: () => mockAddress,
  selectInternalEvmAccounts: () => mockAccounts,
}));
jest.mock('../../../../selectors/identity', () => ({
  selectIsSignedIn: () => mockSignedIn,
}));
jest.mock('../../../../selectors/keyringController', () => ({
  selectIsUnlocked: () => mockUnlocked,
}));
jest.mock('../selectors/predictConfig', () => ({
  selectPredictConfig: () => ({ venueAuthProfiles: mockProfile }),
}));
jest.mock('../config/predictConfig', () => ({
  resolveVenueAuthProfile: () => mockProfile,
}));
jest.mock('../accountReadiness', () => {
  const actual = jest.requireActual('../accountReadiness');
  return {
    ...actual,
    createKalshiOnboardingClient: () => mockCreateClient(),
  };
});
jest.mock('./useKalshiPayoutDestinationMode', () => ({
  useKalshiPayoutDestinationMode: () => mockDestination,
}));

describe('useKalshiActivationSetup', () => {
  beforeEach(() => {
    mockCreateClient.mockClear();
    mockSignedIn = true;
    mockUnlocked = true;
    mockProfile = { id: 'profile' };
    mockAddress = '0xabc';
    mockAccounts = [
      { address: '0xABC', metadata: { name: 'Main' } },
      { address: '0xdef', metadata: { name: 'Other' } },
    ];
    mockDestination = {
      status: 'ready',
      mode: { kind: 'demo', address: '0xdemo', network: 'base' },
    };
  });

  it('uses the demo wallet in the sandbox, without an account name', () => {
    const { result } = renderHook(() => useKalshiActivationSetup());

    expect(result.current).toEqual({
      status: 'ready',
      setup: {
        client: mockClient,
        walletAddress: '0xdemo',
        mode: { kind: 'demo', address: '0xdemo', network: 'base' },
        accountName: undefined,
      },
    });
  });

  it('uses the selected account in production, with its name', () => {
    mockDestination = {
      status: 'ready',
      mode: { kind: 'production', network: 'base' },
    };

    const { result } = renderHook(() => useKalshiActivationSetup());

    expect(result.current).toMatchObject({
      status: 'ready',
      setup: {
        walletAddress: toChecksumHexAddress('0xABC'),
        accountName: 'Main',
      },
    });
  });

  it.each([
    { status: 'loading' },
    { status: 'unavailable', reason: 'error', retry: jest.fn() },
  ] as const)(
    'preserves the payout destination state while $status',
    (destination) => {
      mockDestination = destination;

      const { result } = renderHook(() => useKalshiActivationSetup());

      expect(result.current).toEqual(destination);
    },
  );

  const unavailableCases: [string, () => void][] = [
    ['signed out', () => (mockSignedIn = false)],
    ['locked', () => (mockUnlocked = false)],
    ['without an auth profile', () => (mockProfile = undefined)],
    [
      'without a matching account',
      () => {
        mockAccounts = [];
        mockDestination = {
          status: 'ready',
          mode: { kind: 'production', network: 'base' },
        };
      },
    ],
  ];

  it.each(unavailableCases)(
    'reports unavailable when %s',
    (_label, arrange) => {
      arrange();

      const { result } = renderHook(() => useKalshiActivationSetup());

      expect(result.current).toEqual({ status: 'unavailable' });
    },
  );

  it('keeps the one client across re-renders, and creates it once ready', () => {
    mockSignedIn = false;
    const { result, rerender } = renderHook(() => useKalshiActivationSetup());
    expect(result.current.status).toBe('unavailable');
    expect(mockCreateClient).not.toHaveBeenCalled();

    mockSignedIn = true;
    rerender(undefined);

    const client =
      result.current.status === 'ready' && result.current.setup.client;
    rerender(undefined);

    expect(client).toBe(mockClient);
    expect(
      result.current.status === 'ready' && result.current.setup.client,
    ).toBe(client);
    expect(mockCreateClient).toHaveBeenCalledTimes(1);
  });
});
