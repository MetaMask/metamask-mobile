import { BridgeViewSelectorsIDs } from '../../../../app/components/UI/Bridge/Views/BridgeView/BridgeView.testIds';
import {
  appendAppStateRestorationFailure,
  extractInteractionText,
  findButtonByLabel,
  findVisibleRefAbove,
  findVisibleTestId,
  parseMetroPort,
  stopDiagnosticsThenRestoreAppState,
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

  it('stops diagnostics before restoring app state', async () => {
    const calls: string[] = [];

    const result = await stopDiagnosticsThenRestoreAppState(
      () => {
        calls.push('stop-diagnostics');
        return { renders: 3 };
      },
      async () => {
        calls.push('restore-app-state');
      },
    );

    expect(calls).toEqual(['stop-diagnostics', 'restore-app-state']);
    expect(result).toEqual({
      capture: { renders: 3 },
      restorationError: null,
    });
  });

  it('preserves the capture when app-state restoration fails', async () => {
    const restorationError = new Error('back navigation failed');

    const result = await stopDiagnosticsThenRestoreAppState(
      () => ({ renders: 3 }),
      async () => {
        throw restorationError;
      },
    );

    expect(result).toEqual({
      capture: { renders: 3 },
      restorationError,
    });
  });

  it('turns a restoration error into a scenario failure', () => {
    expect(
      appendAppStateRestorationFailure(null, 'back navigation failed'),
    ).toBe(
      'App-state restoration failed: back navigation failed The next run may not start from clean Swaps state.',
    );
    expect(
      appendAppStateRestorationFailure(
        'Quote timed out.',
        'back navigation failed',
      ),
    ).toContain('Quote timed out. App-state restoration failed');
  });
});
