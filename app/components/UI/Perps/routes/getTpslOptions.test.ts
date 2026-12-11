import { getTpslOptions } from './index';

jest.mock('../../../../../locales/i18n', () => ({
  strings: (key: string) => key,
}));

describe('getTpslOptions', () => {
  it('clears the stack animation so only the sheet animates', () => {
    const options = getTpslOptions();

    expect(options.animation).toBe('none');
    expect(options.presentation).toBe('transparentModal');
    expect(options.title).toBe('perps.tpsl.title');
  });
});
