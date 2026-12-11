import { sanitizeContractsInput } from './sanitizeContractsInput';

describe('sanitizeContractsInput', () => {
  it.each([
    ['6', '6'],
    ['6.45', '6.45'],
    ['0.', '0.'],
    ['0.5', '0.5'],
    ['0.45', '0.45'],
    ['.', '0.'],
    ['.5', '0.5'],
    ['10.', '10.'],
    ['6.455', '6.45'],
    ['1..2', '1.2'],
    ['1234567890', '123456789'],
    ['12a', '12'],
    ['abc', ''],
  ])('reads %p as %p', (input, expected) => {
    expect(sanitizeContractsInput(input)).toBe(expected);
  });

  it.each([
    ['05', '0'],
    ['00', '0'],
    ['005', '0'],
    ['05.5', '0.5'],
  ])(
    'keeps a leading zero as the start of a fraction: %p reads as %p, never a whole count',
    (input, expected) => {
      expect(sanitizeContractsInput(input)).toBe(expected);
    },
  );

  it('types 0 then . then 5 as 0.5, one key at a time', () => {
    const typed = ['0', '.', '5'].reduce(
      (current, key) => sanitizeContractsInput(`${current}${key}`),
      '',
    );

    expect(typed).toBe('0.5');
  });

  it('drops a digit typed straight after a leading 0', () => {
    const typed = ['0', '5'].reduce(
      (current, key) => sanitizeContractsInput(`${current}${key}`),
      '',
    );

    expect(typed).toBe('0');
  });
});
