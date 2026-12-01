import { isObject } from '@metamask/utils';
import type { PackPartnerEnvironment } from '../constants/environment';
import { PACK_PARTNER_TIMINGS } from '../constants/packPartner';

const rpcUrls = {
  devnet: 'https://api.devnet.solana.com',
  mainnet: 'https://api.mainnet-beta.solana.com',
} as const;

export type SignatureStatus = 'confirmed' | 'failed' | 'unknown';

async function readRpcValue(
  network: PackPartnerEnvironment,
  method: 'getSignatureStatuses' | 'isBlockhashValid',
  params: unknown[],
): Promise<unknown> {
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    PACK_PARTNER_TIMINGS.REQUEST_TIMEOUT,
  );
  try {
    const response = await fetch(rpcUrls[network], {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method,
        params,
      }),
      signal: controller.signal,
    });
    if (!response.ok) return undefined;
    const body: unknown = await response.json();
    return isObject(body) && isObject(body.result)
      ? body.result.value
      : undefined;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timeout);
  }
}

/** Only final failure disproves payment. Missing history and RPC failures are inconclusive. */
export async function readSignatureStatus(
  network: PackPartnerEnvironment,
  signature: string,
): Promise<SignatureStatus> {
  const entries = await readRpcValue(network, 'getSignatureStatuses', [
    [signature],
    { searchTransactionHistory: true },
  ]);
  const status: unknown = Array.isArray(entries) ? entries[0] : undefined;
  if (!isObject(status)) return 'unknown';
  if (status.confirmationStatus === 'finalized' && status.err != null)
    return 'failed';
  return status.err === null &&
    (status.confirmationStatus === 'confirmed' ||
      status.confirmationStatus === 'finalized')
    ? 'confirmed'
    : 'unknown';
}

/** An unavailable RPC cannot establish that a generated transaction has expired. */
export async function readBlockhashValidity(
  network: PackPartnerEnvironment,
  blockhash: string,
): Promise<boolean | undefined> {
  const value = await readRpcValue(network, 'isBlockhashValid', [
    blockhash,
    { commitment: 'processed' },
  ]);
  return typeof value === 'boolean' ? value : undefined;
}
