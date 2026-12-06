import { NativeModules } from 'react-native';
import { resolveHost } from './dnsResolver';

const nativeModules = NativeModules as Record<string, unknown>;

describe('resolveHost', () => {
  afterEach(() => {
    delete nativeModules.DnsResolver;
  });

  it('rejects when the native module is unavailable', async () => {
    await expect(resolveHost('a.example', 500)).rejects.toThrow(
      'DnsResolver native module is unavailable',
    );
  });

  it('calls the native module with the hostname and timeout', async () => {
    const nativeResolve = jest
      .fn()
      .mockResolvedValue({ a: ['104.16.0.1'], aaaa: ['2606:4700::1'] });
    nativeModules.DnsResolver = { resolveHost: nativeResolve };

    const answers = await resolveHost('a.example', 500);

    expect(nativeResolve).toHaveBeenCalledWith('a.example', 500);
    expect(answers).toEqual({ a: ['104.16.0.1'], aaaa: ['2606:4700::1'] });
  });

  it('drops non-string entries and tolerates missing arrays', async () => {
    nativeModules.DnsResolver = {
      resolveHost: jest.fn().mockResolvedValue({ a: ['1.1.1.1', 7, null] }),
    };

    await expect(resolveHost('a.example', 500)).resolves.toEqual({
      a: ['1.1.1.1'],
      aaaa: [],
    });
  });

  it('tolerates an empty native answer', async () => {
    nativeModules.DnsResolver = {
      resolveHost: jest.fn().mockResolvedValue(undefined),
    };

    await expect(resolveHost('a.example', 500)).resolves.toEqual({
      a: [],
      aaaa: [],
    });
  });

  it('propagates native lookup failures', async () => {
    nativeModules.DnsResolver = {
      resolveHost: jest.fn().mockRejectedValue(new Error('TIMEOUT')),
    };

    await expect(resolveHost('a.example', 500)).rejects.toThrow('TIMEOUT');
  });
});
