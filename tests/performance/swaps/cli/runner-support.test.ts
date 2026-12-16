import { BridgeViewSelectorsIDs } from '../../../../app/components/UI/Bridge/Views/BridgeView/BridgeView.testIds';
import {
  captureBefore,
  extractInteractionText,
  finalizeRun,
  findButtonByLabel,
  findVisibleRefAbove,
  findVisibleTestId,
  parseMetroPort,
  requireBootedIosSession,
  requireSessionMetroPort,
} from './runner-support';

describe('Swaps performance runner support', () => {
  it('extracts text for the requested test ID', () => {
    const output = {
      observation: {
        testIds: [
          { testId: BridgeViewSelectorsIDs.SOURCE_TOKEN_INPUT, text: '0' },
          { testId: BridgeViewSelectorsIDs.SOURCE_TOKEN_AREA, text: 'ETH' },
        ],
      },
    };

    const result = extractInteractionText(
      output,
      BridgeViewSelectorsIDs.SOURCE_TOKEN_AREA,
    );

    expect(result).toBe('ETH');
  });

  it.each(['Application', 'Other'])(
    'chooses a visible exact test ID with an %s root',
    (role) => {
      const output = {
        a11y: {
          nodes: [
            {
              role,
              bounds: { x: 0, y: 0, width: 400, height: 800 },
            },
            {
              testId: 'wallet-swap-button',
              bounds: { x: 60, y: -50, width: 48, height: 48 },
            },
            {
              testId: 'grid-swap-button-old',
              bounds: { x: 60, y: 50, width: 48, height: 48 },
            },
            {
              testId: 'grid-swap-button',
              bounds: { x: 120, y: 50, width: 48, height: 48 },
            },
          ],
        },
      };

      expect(
        findVisibleTestId(output, ['wallet-swap-button', 'grid-swap-button']),
      ).toBe('grid-swap-button');
      expect(findVisibleTestId(output, ['wallet-swap-button'])).toBeNull();
    },
  );

  it('only resolves a unique visible button with the exact label', () => {
    const bounds = { x: 17, y: 612, width: 115, height: 48 };
    const digit = { role: 'Button', name: '1', ref: 'e39', bounds };
    const nodes = [
      { role: 'Other', bounds: { x: 0, y: 0, width: 402, height: 874 } },
      { ...digit, ref: 'e8', role: 'TextField' },
      { ...digit, ref: 'e10', name: '10' },
      { ...digit, ref: 'e11', bounds: { ...bounds, y: 900 } },
      digit,
    ];

    expect(findButtonByLabel({ a11y: { nodes } }, '1')?.ref).toBe('e39');
    expect(
      findButtonByLabel(
        { a11y: { nodes: [...nodes, { ...digit, ref: 'e40' }] } },
        '1',
      ),
    ).toBeNull();
  });

  it('finds the offscreen All pill for scrolling without treating it as visible', () => {
    const bounds = { x: -64, y: 210, width: 48, height: 40 };
    const output = {
      a11y: {
        nodes: [
          { role: 'Other', bounds: { x: 0, y: 0, width: 402, height: 874 } },
          { role: 'Button', name: 'All', ref: 'e8', bounds },
        ],
      },
    };

    expect(findButtonByLabel(output, 'All')).toBeNull();
    expect(
      findButtonByLabel(output, 'All', { includeOffscreen: true }),
    ).toEqual({ ref: 'e8', bounds });
  });

  it('only resolves a unique header icon above the picker search', () => {
    const icon = {
      testId: 'button-icon',
      ref: 'e3',
      bounds: { x: 20, y: 74, width: 32, height: 32 },
    };
    const nodes = [
      { role: 'Other', bounds: { x: 0, y: 0, width: 402, height: 874 } },
      icon,
      {
        testId: 'textfield',
        bounds: { x: 16, y: 122, width: 370, height: 48 },
      },
      { ...icon, ref: 'e27', bounds: { ...icon.bounds, y: 275 } },
    ];

    expect(
      findVisibleRefAbove({ a11y: { nodes } }, 'button-icon', 'textfield'),
    ).toBe('e3');
    expect(
      findVisibleRefAbove(
        { a11y: { nodes: [...nodes, { ...icon, ref: 'e4' }] } },
        'button-icon',
        'textfield',
      ),
    ).toBeNull();
  });

  it.each([
    [[], 8081],
    [['--metro-port', '8082'], 8082],
  ])('parses Metro arguments from %j', (argv, expected) => {
    const result = parseMetroPort(argv);

    expect(result).toBe(expected);
  });

  it('rejects a Metro port outside the valid range', () => {
    expect(() => parseMetroPort(['--metro-port', '70000'])).toThrow(
      '--metro-port must be an integer between 1 and 65535',
    );
  });

  it('rejects a Metro port different from the active session', () => {
    const targets = { sessionMetroPort: 8081, metroPort: 8082 };
    expect(() => requireSessionMetroPort(targets, 8082)).toThrow(
      'uses Metro port 8081, but the run requested 8082',
    );
    expect(() => requireSessionMetroPort(undefined, 8081)).toThrow(
      'Could not verify',
    );
    expect(() => requireSessionMetroPort(targets, 8081)).not.toThrow();
  });

  it('requires the session device to be a booted iOS simulator', () => {
    const simulatorList = {
      devices: {
        'com.apple.CoreSimulator.SimRuntime.iOS-18-6': [
          { udid: 'BOOTED-IOS-UDID', state: 'Booted' },
          { udid: 'SHUTDOWN-IOS-UDID', state: 'Shutdown' },
        ],
        'com.apple.CoreSimulator.SimRuntime.tvOS-18-6': [
          { udid: 'BOOTED-TVOS-UDID', state: 'Booted' },
        ],
      },
    };

    for (const deviceId of [
      'emulator-5554',
      undefined,
      'SHUTDOWN-IOS-UDID',
      'BOOTED-TVOS-UDID',
    ]) {
      const targets = { sessionMetroPort: 8081, deviceId };
      expect(() => requireSessionMetroPort(targets, 8081)).not.toThrow();
      expect(() => requireBootedIosSession(targets, simulatorList)).toThrow(
        'does not match a booted iOS simulator',
      );
    }

    expect(() =>
      requireBootedIosSession({ deviceId: 'BOOTED-IOS-UDID' }, simulatorList),
    ).not.toThrow();
  });

  it('stops diagnostics before the screenshot and app restoration', async () => {
    const calls: string[] = [];

    await finalizeRun({
      failure: null,
      drain: () => {
        calls.push('stop-diagnostics');
        return { renders: 3 };
      },
      screenshot: () => calls.push('screenshot'),
      restore: async () => {
        calls.push('restore-app-state');
      },
      writeArtifact: () => calls.push('write-artifact'),
      cleanupSession: () => calls.push('cleanup-session'),
      describeError: String,
      log: jest.fn(),
    });

    expect(calls).toEqual([
      'stop-diagnostics',
      'screenshot',
      'restore-app-state',
      'cleanup-session',
      'write-artifact',
    ]);
  });

  it('restores Wallet and writes a failed artifact even when the drain fails', async () => {
    const restore = jest.fn(async () => {
      throw new Error('back navigation failed');
    });
    const writeArtifact = jest.fn();
    const cleanupSession = jest.fn();

    await expect(
      finalizeRun({
        failure: 'Quote timed out.',
        drain: () => {
          throw new Error('CDP disconnected');
        },
        restore,
        writeArtifact,
        cleanupSession,
        describeError: String,
        log: jest.fn(),
      }),
    ).rejects.toThrow(
      'Quote timed out. Diagnostics drain failed: Error: CDP disconnected',
    );
    expect(restore).toHaveBeenCalledTimes(1);
    expect(writeArtifact).toHaveBeenCalledWith(
      null,
      expect.stringContaining('App-state restoration failed'),
    );
    expect(cleanupSession).toHaveBeenCalledTimes(1);
  });

  it('writes one failed artifact with the capture when mm cleanup fails', async () => {
    const capture = { renders: 3 };
    const writeArtifact = jest.fn();

    await expect(
      finalizeRun({
        failure: null,
        drain: () => capture,
        cleanupSession: () => {
          throw new Error('device disconnected');
        },
        writeArtifact,
        describeError: String,
        log: jest.fn(),
      }),
    ).rejects.toThrow('mm session cleanup failed: Error: device disconnected');
    expect(writeArtifact).toHaveBeenCalledTimes(1);
    expect(writeArtifact).toHaveBeenCalledWith(
      capture,
      'mm session cleanup failed: Error: device disconnected',
    );
  });

  it('has already ended the mm session when writing the report fails', async () => {
    const cleanupSession = jest.fn();

    await expect(
      finalizeRun({
        failure: null,
        writeArtifact: () => {
          throw new Error('disk full');
        },
        cleanupSession,
        describeError: String,
        log: jest.fn(),
      }),
    ).rejects.toThrow('Could not write artifact: Error: disk full');
    expect(cleanupSession).toHaveBeenCalledTimes(1);
  });

  it('excludes work after quote visibility, including late completions', () => {
    const request = {
      timestamp: 90,
      method: 'GET',
      host: 'example.com',
      path: '/test',
    };
    const result = captureBefore(
      {
        enabled: false,
        startedAt: 10,
        renders: { BridgeView: { count: 2, timestamps: [50, 103] } },
        network: [
          { ...request, status: 200, durationMs: 20 },
          { ...request, timestamp: 101 },
        ],
        console: [{ timestamp: 104, level: 'warn', message: 'after quote' }],
        markers: [],
      },
      100,
    );

    expect(result.renders.BridgeView).toEqual({ count: 1, timestamps: [50] });
    expect(result.network).toEqual([request]);
    expect(result.console).toEqual([]);
  });
});
