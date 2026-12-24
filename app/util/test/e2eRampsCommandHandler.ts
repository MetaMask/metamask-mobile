import { E2ECommandTypes } from '../../../tests/framework/types';
import Engine from '../../core/Engine';
import Logger from '../Logger';
import DevLogger from '../../core/SDKConnect/utils/DevLogger';
import { storeProviderToken } from '../../components/UI/Ramp/utils/ProviderTokenVault';
import type { NativeTransakAccessToken } from '../../components/UI/Ramp/types/legacyDeposit';

function parseAccessToken(
  args: Record<string, unknown>,
): NativeTransakAccessToken | undefined {
  const { accessToken, ttl, created } = args;
  if (typeof accessToken !== 'string' || !accessToken) {
    return undefined;
  }
  if (typeof ttl !== 'number' || !Number.isFinite(ttl) || ttl <= 0) {
    return undefined;
  }
  const createdDate = new Date(
    typeof created === 'string' || typeof created === 'number'
      ? created
      : Date.now(),
  );
  if (Number.isNaN(createdDate.getTime())) {
    return undefined;
  }
  return { accessToken, ttl, created: createdDate };
}

/**
 * Stores a Transak access token the same way OTP sign-in does, so the next
 * native ramps quote skips VerifyIdentity, EnterEmail and OTP. Only reachable
 * through E2E command polling, which runs when HAS_TEST_OVERRIDES is true.
 */
export async function dispatchRampsCommand(item: {
  type: string;
  args: Record<string, unknown>;
}): Promise<void> {
  if (item.type !== E2ECommandTypes.seedTransakAccessToken) {
    return;
  }

  const token = parseAccessToken(item.args ?? {});
  if (!token) {
    DevLogger.log('[E2E Ramps] Ignoring seed command with an invalid token');
    return;
  }

  try {
    const result = await storeProviderToken(token);
    if (!result.success) {
      DevLogger.log('[E2E Ramps] Failed to store Transak access token');
      return;
    }
    Engine.context.RampsController?.transakSetAccessToken(token);
    DevLogger.log('[E2E Ramps] Seeded Transak access token');
  } catch (error) {
    Logger.error(
      new Error(
        `E2E seed-transak-access-token failed: ${
          error instanceof Error ? error.name : 'unknown'
        }`,
      ),
    );
  }
}
