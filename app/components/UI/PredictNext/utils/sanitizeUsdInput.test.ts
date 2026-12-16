import { sanitizeUsdInput } from './sanitizeUsdInput';

describe('sanitizeUsdInput', () => {
  it.each([
    ['25', '25'],
    ['025', '25'],
    ['00010', '10'],
    ['.', '0.'],
    ['.5', '0.5'],
    ['10.', '10.'],
    ['1.234', '1.23'],
    ['10.555', '10.55'],
    ['1..2', '1.2'],
    ['1.2.3', '1.23'],
    ['1234567890', '123456789'],
    ['12a', '12'],
    ['abc', ''],
    ['12,00', '1200'],
  ])('reads %p as %p', (input, expected) => {
    expect(sanitizeUsdInput(input)).toBe(expected);
  });
});
