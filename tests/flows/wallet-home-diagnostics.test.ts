jest.mock('@playwright/test', () => {
  const info = jest.fn();
  return {
    __esModule: true,
    default: { info },
    test: { info },
  };
});

jest.mock('../framework/AppiumUtilities', () => ({
  getDriver: jest.fn(),
  isOptionalElementVisible: jest.fn(),
}));

jest.mock('../framework/ai-locator/ClaudeLocatorRecoveryProvider', () => ({
  pageSourceContainsSecrets: jest.fn(() => false),
}));

jest.mock('../framework/logger', () => ({
  createLogger: jest.fn(() => ({
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
  })),
  LogLevel: { ERROR: 0, WARN: 1, INFO: 2, DEBUG: 3, TRACE: 4 },
}));

jest.mock('../page-objects/wallet/WalletView', () => ({
  __esModule: true,
  default: { container: {}, headerRoot: {} },
}));

jest.mock('../page-objects/Predict/PredictDetailsPage', () => ({
  __esModule: true,
  default: { container: {} },
}));

jest.mock('../page-objects/Predict/PredictHome', () => ({
  __esModule: true,
  default: { container: {} },
}));

jest.mock('../page-objects/wallet/TabBarComponent', () => ({
  __esModule: true,
  default: { tabBarActivityButton: {}, tabBarWalletButton: {} },
}));

jest.mock('../page-objects/wallet/AccountListBottomSheet', () => ({
  __esModule: true,
  default: { accountList: {} },
}));

jest.mock('../page-objects/wallet/ToastModal', () => ({
  __esModule: true,
  default: { container: {} },
}));

import { test as playwrightTest } from '@playwright/test';
import { pageSourceContainsSecrets } from '../framework/ai-locator/ClaudeLocatorRecoveryProvider';
import {
  getDriver,
  isOptionalElementVisible,
} from '../framework/AppiumUtilities';
import { createLogger } from '../framework/logger';
import {
  WALLET_HOME_DIAGNOSTICS_ENV,
  attachWalletHomeFailureDiagnostics,
  describeVisibleScreens,
  formatScreenProbeLine,
  isWalletHomeDiagnosticsEnabled,
  logWalletHomeAttempt,
} from './wallet-home-diagnostics';

const mockIsOptionalElementVisible = jest.mocked(isOptionalElementVisible);
const mockGetDriver = jest.mocked(getDriver);
const mockPageSourceContainsSecrets = jest.mocked(pageSourceContainsSecrets);
const mockLogger = jest.mocked(createLogger).mock.results[0].value;
const mockTestInfo = {
  attach: jest.fn(),
} as unknown as ReturnType<typeof playwrightTest.info>;
const mockDriver = {
  getPageSource: jest.fn(),
  takeScreenshot: jest.fn(),
} as unknown as ReturnType<typeof getDriver>;

const restoreEnv = (value: string | undefined) => {
  if (value === undefined) {
    delete process.env[WALLET_HOME_DIAGNOSTICS_ENV];
  } else {
    process.env[WALLET_HOME_DIAGNOSTICS_ENV] = value;
  }
};

describe('isWalletHomeDiagnosticsEnabled', () => {
  const originalValue = process.env[WALLET_HOME_DIAGNOSTICS_ENV];

  afterEach(() => {
    restoreEnv(originalValue);
  });

  it('is disabled unless the env variable is exactly "1"', () => {
    delete process.env[WALLET_HOME_DIAGNOSTICS_ENV];
    expect(isWalletHomeDiagnosticsEnabled()).toBe(false);

    process.env[WALLET_HOME_DIAGNOSTICS_ENV] = '0';
    expect(isWalletHomeDiagnosticsEnabled()).toBe(false);

    process.env[WALLET_HOME_DIAGNOSTICS_ENV] = '1';
    expect(isWalletHomeDiagnosticsEnabled()).toBe(true);
  });
});

describe('formatScreenProbeLine', () => {
  it('formats visible screens as 1 and absent screens as 0', () => {
    expect(
      formatScreenProbeLine([
        ['wallet-header', true],
        ['predict-details', false],
        ['toast', true],
      ]),
    ).toBe('wallet-header=1 predict-details=0 toast=1');
  });

  it('returns an empty line when no screens were probed', () => {
    expect(formatScreenProbeLine([])).toBe('');
  });
});

describe('describeVisibleScreens', () => {
  beforeEach(() => {
    mockIsOptionalElementVisible.mockReset();
    mockIsOptionalElementVisible.mockResolvedValue(true);
  });

  it('probes every screen getter and reports each as visible', async () => {
    const line = await describeVisibleScreens();

    expect(mockIsOptionalElementVisible).toHaveBeenCalledTimes(8);
    const states = line.split(' ');
    expect(states).toHaveLength(8);
    for (const state of states) {
      expect(state).toMatch(/^[a-z-]+=\d$/);
      expect(state.endsWith('=1')).toBe(true);
    }
    expect(states).toContain('wallet-header=1');
    expect(states).toContain('toast=1');
  });

  it('reports 0 for screens the probe cannot see', async () => {
    mockIsOptionalElementVisible.mockResolvedValue(false);

    const line = await describeVisibleScreens();

    expect(line.split(' ').every((state) => state.endsWith('=0'))).toBe(true);
  });
});

describe('logWalletHomeAttempt', () => {
  const originalValue = process.env[WALLET_HOME_DIAGNOSTICS_ENV];

  beforeEach(() => {
    mockIsOptionalElementVisible.mockReset();
    mockIsOptionalElementVisible.mockResolvedValue(true);
    jest.mocked(mockLogger.info).mockClear();
  });

  afterEach(() => {
    restoreEnv(originalValue);
  });

  it('does not probe or log anything when the flag is off', async () => {
    delete process.env[WALLET_HOME_DIAGNOSTICS_ENV];

    await logWalletHomeAttempt(1);

    expect(mockIsOptionalElementVisible).not.toHaveBeenCalled();
    expect(mockLogger.info).not.toHaveBeenCalled();
  });

  it('logs one compact line per attempt when the flag is on', async () => {
    process.env[WALLET_HOME_DIAGNOSTICS_ENV] = '1';

    await logWalletHomeAttempt(3);

    expect(mockIsOptionalElementVisible).toHaveBeenCalledTimes(8);
    expect(mockLogger.info).toHaveBeenCalledTimes(1);
    expect(mockLogger.info).toHaveBeenCalledWith(
      expect.stringMatching(/^wallet-home attempt=3( [a-z-]+=\d){8}$/),
    );
  });
});

describe('attachWalletHomeFailureDiagnostics', () => {
  const originalValue = process.env[WALLET_HOME_DIAGNOSTICS_ENV];

  beforeEach(() => {
    process.env[WALLET_HOME_DIAGNOSTICS_ENV] = '1';
    mockPageSourceContainsSecrets.mockClear().mockReturnValue(false);
    jest.mocked(playwrightTest.info).mockClear().mockReturnValue(mockTestInfo);
    jest.mocked(mockTestInfo.attach).mockReset().mockResolvedValue(undefined);
    jest
      .mocked(mockDriver.takeScreenshot)
      .mockReset()
      .mockResolvedValue('c2hvdA==');
    jest
      .mocked(mockDriver.getPageSource)
      .mockReset()
      .mockResolvedValue('<app/>');
    mockGetDriver.mockReset().mockReturnValue(mockDriver);
  });

  afterEach(() => {
    restoreEnv(originalValue);
  });

  it('attaches screenshot, page source and element states', async () => {
    await expect(
      attachWalletHomeFailureDiagnostics('wallet-home-dismiss-timeout'),
    ).resolves.toBeUndefined();

    const attachments = jest.mocked(mockTestInfo.attach).mock.calls;
    expect(attachments.map(([name]) => name)).toEqual([
      'wallet-home-dismiss-timeout-screenshot',
      'wallet-home-dismiss-timeout-page-source',
      'wallet-home-dismiss-timeout-element-states',
    ]);
    expect(attachments[0]).toEqual([
      'wallet-home-dismiss-timeout-screenshot',
      { body: Buffer.from('c2hvdA==', 'base64'), contentType: 'image/png' },
    ]);
    expect(attachments[2]?.[1]).toMatchObject({ contentType: 'text/plain' });
  });

  it('skips the page source attachment when it contains secrets', async () => {
    mockPageSourceContainsSecrets.mockReturnValue(true);

    await attachWalletHomeFailureDiagnostics('wallet-home-wait-timeout');

    const attachmentNames = jest
      .mocked(mockTestInfo.attach)
      .mock.calls.map(([name]) => name);
    expect(attachmentNames).toEqual([
      'wallet-home-wait-timeout-screenshot',
      'wallet-home-wait-timeout-element-states',
    ]);
  });

  it('resolves without attaching when the driver calls fail', async () => {
    jest
      .mocked(mockDriver.takeScreenshot)
      .mockRejectedValue(new Error('driver gone'));
    jest
      .mocked(mockDriver.getPageSource)
      .mockRejectedValue(new Error('driver gone'));

    await expect(
      attachWalletHomeFailureDiagnostics('wallet-home-wait-timeout'),
    ).resolves.toBeUndefined();

    expect(mockTestInfo.attach).not.toHaveBeenCalled();
    expect(mockLogger.warn).toHaveBeenCalled();
  });
});
