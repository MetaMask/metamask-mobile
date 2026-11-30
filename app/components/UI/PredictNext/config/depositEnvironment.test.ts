import {
  BASE_DEPOSIT_NETWORK,
  BASE_SEPOLIA_DEPOSIT_NETWORK,
  getPredictDepositTestAddress,
  resolvePredictDepositEnvironment,
  resolvePredictDepositTestAddress,
} from './depositEnvironment';
import type { PredictHex } from '../types';

const TEST_ADDRESS: PredictHex = '0x2222222222222222222222222222222222222222';
const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

const SIMULATED_ON_BASE_SEPOLIA = {
  network: BASE_SEPOLIA_DEPOSIT_NETWORK,
  transferMode: 'simulated',
};
const WALLET_ON_BASE = {
  network: BASE_DEPOSIT_NETWORK,
  transferMode: 'wallet',
};

describe('resolvePredictDepositEnvironment', () => {
  it('simulates the transfer on Base Sepolia when catalog environment is sandbox', () => {
    expect(resolvePredictDepositEnvironment('sandbox')).toStrictEqual(
      SIMULATED_ON_BASE_SEPOLIA,
    );
  });

  it('sends a real wallet transfer on Base when catalog environment is production', () => {
    expect(resolvePredictDepositEnvironment('production')).toStrictEqual(
      WALLET_ON_BASE,
    );
  });

  it('returns undefined when catalog environment is omitted', () => {
    expect(resolvePredictDepositEnvironment(undefined)).toBeUndefined();
  });

  it('returns stable environment references across calls', () => {
    expect(resolvePredictDepositEnvironment('sandbox')).toBe(
      resolvePredictDepositEnvironment('sandbox'),
    );
    expect(resolvePredictDepositEnvironment('production')).toBe(
      resolvePredictDepositEnvironment('production'),
    );
  });

  it('resolves Base mainnet wallet mode when a dev test address override is active', () => {
    expect(
      resolvePredictDepositEnvironment('sandbox', TEST_ADDRESS),
    ).toStrictEqual(WALLET_ON_BASE);
    expect(
      resolvePredictDepositEnvironment(undefined, TEST_ADDRESS),
    ).toStrictEqual(WALLET_ON_BASE);
  });

  it('names the known USDC contract for each chain', () => {
    expect(BASE_DEPOSIT_NETWORK).toStrictEqual({
      chainId: 8453,
      networkName: 'Base',
      usdc: {
        address: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
        symbol: 'USDC',
        decimals: 6,
      },
    });
    expect(BASE_SEPOLIA_DEPOSIT_NETWORK).toStrictEqual({
      chainId: 84532,
      networkName: 'Base Sepolia',
      usdc: {
        address: '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
        symbol: 'USDC',
        decimals: 6,
      },
    });
  });
});

describe('resolvePredictDepositTestAddress', () => {
  it('returns the trimmed address in dev non-production builds', () => {
    expect(
      resolvePredictDepositTestAddress({
        isDevelopment: true,
        metamaskEnvironment: 'dev',
        rawAddress: `  ${TEST_ADDRESS}  `,
      }),
    ).toBe(TEST_ADDRESS);
    expect(
      resolvePredictDepositTestAddress({
        isDevelopment: true,
        metamaskEnvironment: undefined,
        rawAddress: TEST_ADDRESS,
      }),
    ).toBe(TEST_ADDRESS);
  });

  it('returns undefined outside dev or in production environment', () => {
    expect(
      resolvePredictDepositTestAddress({
        isDevelopment: false,
        metamaskEnvironment: 'dev',
        rawAddress: TEST_ADDRESS,
      }),
    ).toBeUndefined();
    expect(
      resolvePredictDepositTestAddress({
        isDevelopment: true,
        metamaskEnvironment: 'production',
        rawAddress: TEST_ADDRESS,
      }),
    ).toBeUndefined();
  });

  it('returns undefined when address is unset, malformed, zero, or the USDC contract', () => {
    expect(
      resolvePredictDepositTestAddress({
        isDevelopment: true,
        metamaskEnvironment: 'dev',
        rawAddress: undefined,
      }),
    ).toBeUndefined();
    expect(
      resolvePredictDepositTestAddress({
        isDevelopment: true,
        metamaskEnvironment: 'dev',
        rawAddress: '   ',
      }),
    ).toBeUndefined();
    expect(
      resolvePredictDepositTestAddress({
        isDevelopment: true,
        metamaskEnvironment: 'dev',
        rawAddress: '0xnot-an-address',
      }),
    ).toBeUndefined();
    expect(
      resolvePredictDepositTestAddress({
        isDevelopment: true,
        metamaskEnvironment: 'dev',
        rawAddress: ZERO_ADDRESS,
      }),
    ).toBeUndefined();
    expect(
      resolvePredictDepositTestAddress({
        isDevelopment: true,
        metamaskEnvironment: 'dev',
        rawAddress: BASE_DEPOSIT_NETWORK.usdc.address,
      }),
    ).toBeUndefined();
  });
});

describe('getPredictDepositTestAddress', () => {
  const originalTestAddress = process.env.MM_PREDICT_DEPOSIT_TEST_ADDRESS;
  const originalEnvironment = process.env.METAMASK_ENVIRONMENT;
  const devGlobal = globalThis as unknown as Record<
    string,
    boolean | undefined
  >;
  const originalDev = devGlobal.__DEV__;

  afterEach(() => {
    if (originalTestAddress === undefined) {
      delete process.env.MM_PREDICT_DEPOSIT_TEST_ADDRESS;
    } else {
      process.env.MM_PREDICT_DEPOSIT_TEST_ADDRESS = originalTestAddress;
    }
    if (originalEnvironment === undefined) {
      delete process.env.METAMASK_ENVIRONMENT;
    } else {
      process.env.METAMASK_ENVIRONMENT = originalEnvironment;
    }
    devGlobal.__DEV__ = originalDev;
  });

  it('reads MM_PREDICT_DEPOSIT_TEST_ADDRESS in dev and ignores it in production or non-dev builds', () => {
    devGlobal.__DEV__ = true;
    process.env.METAMASK_ENVIRONMENT = 'dev';
    process.env.MM_PREDICT_DEPOSIT_TEST_ADDRESS = TEST_ADDRESS;

    expect(getPredictDepositTestAddress()).toBe(TEST_ADDRESS);

    process.env.METAMASK_ENVIRONMENT = 'production';
    expect(getPredictDepositTestAddress()).toBeUndefined();

    process.env.METAMASK_ENVIRONMENT = 'dev';
    devGlobal.__DEV__ = false;
    expect(getPredictDepositTestAddress()).toBeUndefined();
  });
});
