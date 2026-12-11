/**
 * Refreshes the endpoint map snapshot bundled in the app
 * (`app/core/EndpointMap/endpointMapSnapshot.json`) from the registry.
 * The app falls back to this snapshot when it has never loaded the map.
 *
 * - `yarn endpoint-map:snapshot` writes the latest published map.
 * - `yarn endpoint-map:snapshot --check` exits 1 when the snapshot is stale.
 * - `yarn endpoint-map:snapshot --url <endpoint-map URL>` reads another URL.
 */
import { readFileSync, writeFileSync } from 'fs';
import path from 'path';
import {
  CLIENT_CONFIG_HOST,
  ENDPOINT_MAP_PATH,
  ENDPOINT_MAP_PUBLIC_KEYS,
} from '../app/core/EndpointMap/config';
import { validateEndpointMapDocument } from '../app/core/EndpointMap/endpointMapValidation';

const SNAPSHOT_PATH = path.join(
  __dirname,
  '..',
  'app',
  'core',
  'EndpointMap',
  'endpointMapSnapshot.json',
);
const DEFAULT_URL = `https://${CLIENT_CONFIG_HOST}${ENDPOINT_MAP_PATH}`;

function readArg(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

async function main(): Promise<void> {
  const url = readArg('--url') ?? DEFAULT_URL;
  const check = process.argv.includes('--check');

  const response = await fetch(url, { headers: { accept: 'application/json' } });
  if (response.status !== 200) {
    throw new Error(`GET ${url} returned HTTP ${response.status}`);
  }
  const payload = (await response.json()) as { data?: unknown };
  const result = validateEndpointMapDocument(payload.data, {
    publicKeys: ENDPOINT_MAP_PUBLIC_KEYS,
  });
  if (!result.ok) {
    throw new Error(`Published endpoint map is invalid: ${result.reason}`);
  }

  const next = `${JSON.stringify(result.document, null, 2)}\n`;
  const current = readFileSync(SNAPSHOT_PATH, 'utf8');

  if (check) {
    if (current !== next) {
      console.error(
        `Endpoint map snapshot is stale. Run: yarn endpoint-map:snapshot`,
      );
      process.exit(1);
    }
    console.log('Endpoint map snapshot is up to date.');
    return;
  }

  writeFileSync(SNAPSHOT_PATH, next);
  console.log(
    current === next
      ? 'Endpoint map snapshot already up to date.'
      : `Updated ${path.relative(process.cwd(), SNAPSHOT_PATH)} (version ${
          result.document.version ?? 'unstamped'
        }).`,
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
