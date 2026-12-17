import { Keys } from '../../../Base/Keypad';
import { applyKeyAtCursor } from './applyKeyAtCursor';

describe('applyKeyAtCursor', () => {
  it('deletes at cursor position', () => {
    expect(
      applyKeyAtCursor({
        currentValue: '1234',
        pressedKey: Keys.Back,
        cursorPosition: 2,
        decimals: 18,
      }),
    ).toEqual({
      value: '134',
      cursorPosition: 1,
    });
  });

  it('inserts digits at cursor position', () => {
    expect(
      applyKeyAtCursor({
        currentValue: '1234',
        pressedKey: Keys.Digit9,
        cursorPosition: 2,
        decimals: 18,
      }),
    ).toEqual({
      value: '12934',
      cursorPosition: 3,
    });
  });

  it('inserts decimal at cursor position', () => {
    expect(
      applyKeyAtCursor({
        currentValue: '1234',
        pressedKey: Keys.Period,
        cursorPosition: 2,
        decimals: 18,
      }),
    ).toEqual({
      value: '12.34',
      cursorPosition: 3,
    });
  });

  it('does not insert more decimal places than allowed', () => {
    expect(
      applyKeyAtCursor({
        currentValue: '12.34',
        pressedKey: Keys.Digit5,
        cursorPosition: 5,
        decimals: 2,
      }),
    ).toEqual({
      value: '12.34',
      cursorPosition: 5,
    });
  });

  it.each([
    {
      currentValue: '1234567890',
      cursorPosition: 1,
      decimals: 6,
    },
    { currentValue: '1234', cursorPosition: 1, decimals: 2 },
    { currentValue: '100', cursorPosition: 0, decimals: 2 },
  ])(
    'rejects decimal insertion in $currentValue at $cursorPosition when the fraction would exceed $decimals decimals',
    ({ currentValue, cursorPosition, decimals }) => {
      expect(
        applyKeyAtCursor({
          currentValue,
          pressedKey: Keys.Period,
          cursorPosition,
          decimals,
        }),
      ).toEqual({
        value: currentValue,
        cursorPosition,
      });
    },
  );

  it.each([
    {
      currentValue: '1234567890',
      cursorPosition: 4,
      decimals: 6,
      expected: { value: '1234.567890', cursorPosition: 5 },
    },
    {
      currentValue: '1234',
      cursorPosition: 2,
      decimals: 2,
      expected: { value: '12.34', cursorPosition: 3 },
    },
    {
      currentValue: '10',
      cursorPosition: 0,
      decimals: 2,
      expected: { value: '0.10', cursorPosition: 2 },
    },
  ])(
    'inserts decimal in $currentValue at $cursorPosition when the fraction fits $decimals decimals',
    ({ currentValue, cursorPosition, decimals, expected }) => {
      expect(
        applyKeyAtCursor({
          currentValue,
          pressedKey: Keys.Period,
          cursorPosition,
          decimals,
        }),
      ).toEqual(expected);
    },
  );

  it('normalizes leading decimal insertion', () => {
    expect(
      applyKeyAtCursor({
        currentValue: '123',
        pressedKey: Keys.Period,
        cursorPosition: 0,
        decimals: 18,
      }),
    ).toEqual({
      value: '0.123',
      cursorPosition: 2,
    });
  });

  it('resets value for Initial key', () => {
    expect(
      applyKeyAtCursor({
        currentValue: '12.34',
        pressedKey: Keys.Initial,
        cursorPosition: 4,
        decimals: 18,
      }),
    ).toEqual({
      value: '0',
      cursorPosition: 0,
    });
  });

  it('normalizes leading zeros after backspace deletion', () => {
    expect(
      applyKeyAtCursor({
        currentValue: '100',
        pressedKey: Keys.Back,
        cursorPosition: 1,
        decimals: 18,
      }),
    ).toEqual({
      value: '0',
      cursorPosition: 0,
    });
  });

  it('normalizes leading zeros after digit insertion', () => {
    expect(
      applyKeyAtCursor({
        currentValue: '10',
        pressedKey: Keys.Digit0,
        cursorPosition: 0,
        decimals: 18,
      }),
    ).toEqual({
      value: '10',
      cursorPosition: 0,
    });
  });
});
