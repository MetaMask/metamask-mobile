import { checkNavigationScheme, isSchemeCheckedUrl } from './schemeCheckedUrl';

describe('isSchemeCheckedUrl', () => {
  const allowlist = { protocols: ['https:', 'http:'] } as const;

  it.each([
    ['https://example.com/a', true],
    ['http://example.com', true],
    // eslint-disable-next-line no-script-url
    ['javascript:alert(1)', false],
    ['ethereum:0xdead@1', false],
    ['metamask://send/0xdead', false],
    ['not a url', false],
    ['', false],
  ])('reports %p as scheme-checked: %s', (url, expected) => {
    expect(isSchemeCheckedUrl(url, allowlist)).toBe(expected);
  });

  it('checks the hostname when the allowlist names hosts', () => {
    const hostAllowlist = {
      protocols: ['https:'],
      hostnames: ['tradingview.com'],
    } as const;

    expect(isSchemeCheckedUrl('https://tradingview.com/x', hostAllowlist)).toBe(
      true,
    );
    expect(isSchemeCheckedUrl('https://attacker.com/x', hostAllowlist)).toBe(
      false,
    );
    expect(isSchemeCheckedUrl('http://tradingview.com/x', hostAllowlist)).toBe(
      false,
    );
  });
});

describe('checkNavigationScheme', () => {
  it('allows only allowlisted protocols', () => {
    const allowlist = { protocols: ['about:', 'https:'] } as const;

    expect(checkNavigationScheme('about:blank', allowlist)).toBe(true);
    expect(checkNavigationScheme('https://example.com', allowlist)).toBe(true);
    expect(checkNavigationScheme('wc:abc@2', allowlist)).toBe(false);
  });
});
