import { resolvePackPartnerUrl } from './environment';

describe('Pack Partner website', () => {
  it.each([
    undefined,
    '',
    ' ',
    'not a URL',
    '/api',
    'http://pack-partner.example/api',
    'https://user:password@pack-partner.example/api',
    'https://pack-partner.example/api?key=secret',
    'https://pack-partner.example/api?',
    'https://pack-partner.example/api#section',
    'https://pack-partner.example/api#',
  ])('rejects an unusable or unsafe endpoint %p', (value) => {
    const result = resolvePackPartnerUrl(value);

    expect(result).toBeUndefined();
  });

  it.each([
    ['https://pack-partner.example/', 'https://pack-partner.example'],
    ['https://pack-partner.example/api/', 'https://pack-partner.example/api'],
    ['https://pack-partner.example/api', 'https://pack-partner.example/api'],
  ])('normalizes an HTTPS endpoint %s to %s', (value, expected) => {
    const result = resolvePackPartnerUrl(value);

    expect(result).toBe(expected);
  });
});
