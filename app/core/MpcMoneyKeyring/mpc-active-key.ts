import { MPC_CLOUD_URL } from './mpc-money-keyring-builder';

/**
 * Whether the MPC service has an activated key for the profile. Keyring setup
 * imports that key; without one it creates a new key.
 *
 * @param token - Profile bearer token.
 * @returns Whether the profile has an active key.
 */
export async function hasActiveMpcKey(token: string): Promise<boolean> {
  const response = await fetch(`${MPC_CLOUD_URL}/check-key-share`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({}),
  });
  if (!response.ok) {
    throw new Error(`Failed to check key share: ${response.status}`);
  }
  const { activeEpoch } = (await response.json()) as { activeEpoch?: unknown };
  return typeof activeEpoch === 'number';
}
