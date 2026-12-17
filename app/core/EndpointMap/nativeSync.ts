import { NativeModules } from 'react-native';
import {
  isHostInAllowedDomains,
  type EndpointMapDefinition,
  type EndpointMapService,
} from '@metamask/config-registry-controller/endpoint-map';

/** Host-only rule mirrored to the native image and XHR transports. */
export interface NativeHostRule {
  match: 'exact' | 'suffix';
  from: string;
  to: string;
}

interface EndpointMapNativeModule {
  setActiveHostMap(payload: string): void;
  clear(): void;
}

export interface NativeEndpointMapSyncOptions {
  allowedTargetDomains: readonly string[];
  cirruswayKey?: string;
  nativeModule?: EndpointMapNativeModule;
}

function getNativeModule(): EndpointMapNativeModule | undefined {
  const nativeModule = (
    NativeModules as { EndpointMapNative?: EndpointMapNativeModule }
  ).EndpointMapNative;
  return nativeModule &&
    typeof nativeModule.setActiveHostMap === 'function' &&
    typeof nativeModule.clear === 'function'
    ? nativeModule
    : undefined;
}

/**
 * Converts the active map into the rules the native transports apply.
 * Native transports only swap the hostname, so path-prefix rules stay JS-only,
 * and targets outside the allowlist are dropped as a second line of defense.
 *
 * @param map - Active endpoint map.
 * @param allowedTargetDomains - Domains a rewrite target must belong to.
 * @returns Native host rules.
 */
export function toNativeHostRules(
  map: EndpointMapDefinition,
  allowedTargetDomains: readonly string[],
): NativeHostRule[] {
  const rules: NativeHostRule[] = [];
  for (const rule of map.rules) {
    if (rule.pathPrefix) {
      continue;
    }
    let nativeRule: NativeHostRule | undefined;
    if (rule.match.exact !== undefined && rule.to.host !== undefined) {
      nativeRule = { match: 'exact', from: rule.match.exact, to: rule.to.host };
    } else if (
      rule.match.suffix !== undefined &&
      rule.to.suffix !== undefined
    ) {
      nativeRule = {
        match: 'suffix',
        from: rule.match.suffix,
        to: rule.to.suffix,
      };
    }
    if (
      nativeRule &&
      isHostInAllowedDomains(nativeRule.to, allowedTargetDomains)
    ) {
      rules.push({
        match: nativeRule.match,
        from: nativeRule.from.toLowerCase(),
        to: nativeRule.to.toLowerCase(),
      });
    }
  }
  return rules;
}

/**
 * Creates a function that pushes the active endpoint map to native, so images
 * and XHR (which bypass `global.fetch`) and the pre-JS cold-start prefetch use
 * the same hosts. Identical consecutive payloads are not re-sent.
 *
 * @param service - App-wide endpoint map service.
 * @param options - Allowlist, Cirrusway key, and native module override.
 * @returns A sync function; a no-op when the native module is missing.
 */
export function createNativeEndpointMapSync(
  service: Pick<EndpointMapService, 'isEnabled' | 'getActiveMap'>,
  options: NativeEndpointMapSyncOptions,
): () => void {
  const nativeModule = options.nativeModule ?? getNativeModule();
  let lastPayload: string | undefined;

  return () => {
    if (!nativeModule) {
      return;
    }
    const rules = service.isEnabled()
      ? toNativeHostRules(service.getActiveMap(), options.allowedTargetDomains)
      : [];
    const payload =
      rules.length === 0
        ? ''
        : JSON.stringify({ rules, key: options.cirruswayKey?.trim() ?? '' });
    if (payload === lastPayload) {
      return;
    }
    lastPayload = payload;
    if (payload === '') {
      nativeModule.clear();
    } else {
      nativeModule.setActiveHostMap(payload);
    }
  };
}

let activeSync: (() => void) | undefined;

/**
 * Starts mirroring the endpoint map to native: once now, then on every map
 * switch. Remote map refreshes keep the same map id, so they call
 * {@link requestNativeEndpointMapSync} instead.
 *
 * @param service - App-wide endpoint map service.
 * @param options - Allowlist, Cirrusway key, and native module override.
 */
export function startNativeEndpointMapSync(
  service: Pick<
    EndpointMapService,
    'isEnabled' | 'getActiveMap' | 'onMapChange'
  >,
  options: NativeEndpointMapSyncOptions,
): void {
  const sync = createNativeEndpointMapSync(service, options);
  activeSync = sync;
  service.onMapChange(() => sync());
  sync();
}

/**
 * Re-syncs native after the China map rules change without a map switch.
 * Deferred so it runs after the service finishes applying the new map.
 */
export function requestNativeEndpointMapSync(): void {
  const sync = activeSync;
  if (sync) {
    Promise.resolve()
      .then(sync)
      .catch(() => undefined);
  }
}

/** Test-only reset of the module-level sync. */
export function resetNativeEndpointMapSyncForTesting(): void {
  activeSync = undefined;
}
