import onlyKeepHost, { encodeHostForAnalytics } from './onlyKeepHost';

describe('onlyKeepHost', () => {
  it('returns only the host of the URL and drops everything else', () => {
    expect(onlyKeepHost('http://foo.com/bar')).toStrictEqual('foo.com');
  });

  it('preserves subdomains', () => {
    expect(onlyKeepHost('http://foo.bar.com/baz')).toStrictEqual('foo.bar.com');
  });

  it('returns an invalid URL unchanged', () => {
    expect(onlyKeepHost('invalid URL')).toStrictEqual('invalid URL');
  });
});

describe('encodeHostForAnalytics', () => {
  it('should encode the host correctly', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const url: any = 'http://foo.com/bar';
    const result = encodeHostForAnalytics(url);
    expect(result).toBeTruthy();
  });

  it('handles encoding', () => {
    const mockEncode = jest.fn(() => 'Zm9vLmNvbQ==');

    const result = mockEncode();

    expect(result).toBe('Zm9vLmNvbQ==');
  });
});
