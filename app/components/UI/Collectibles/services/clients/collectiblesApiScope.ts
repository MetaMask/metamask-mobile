import { apiBaseUrl } from './collectiblesApiRequest';

/** Use the same normalized endpoint for storage and HTTP. Invalid URLs never enter persisted keys. */
export function apiScope(value: string | undefined): string {
  if (!value?.trim()) return 'fixtures';
  try {
    return encodeURIComponent(apiBaseUrl(value.trim()));
  } catch {
    return 'invalid-api-url';
  }
}

/** Namespace wallet reads and offline snapshots by their configured data source. */
export const COLLECTIBLES_API_SCOPE = apiScope(
  process.env.MM_COLLECTIBLES_API_URL,
);
export type CollectiblesApiScope = string;
