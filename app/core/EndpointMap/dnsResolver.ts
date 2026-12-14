import { NativeModules } from 'react-native';
import type { DnsAnswers } from '@metamask/config-registry-controller/endpoint-map';

interface DnsResolverNativeModule {
  resolveHost(hostname: string, timeoutMs: number): Promise<DnsAnswers>;
}

function getNativeModule(): DnsResolverNativeModule | undefined {
  const nativeModule = (
    NativeModules as { DnsResolver?: DnsResolverNativeModule }
  ).DnsResolver;
  return nativeModule && typeof nativeModule.resolveHost === 'function'
    ? nativeModule
    : undefined;
}

function toStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string')
    : [];
}

/**
 * Resolves A and AAAA answers for `hostname` with the system resolver (the one
 * that connections use), without opening a connection.
 *
 * Rejects when the native module is missing, the lookup fails, or it times out.
 */
export async function resolveHost(
  hostname: string,
  timeoutMs: number,
): Promise<DnsAnswers> {
  const nativeModule = getNativeModule();
  if (!nativeModule) {
    throw new Error('DnsResolver native module is unavailable');
  }
  const answers = await nativeModule.resolveHost(hostname, timeoutMs);
  return { a: toStringArray(answers?.a), aaaa: toStringArray(answers?.aaaa) };
}
