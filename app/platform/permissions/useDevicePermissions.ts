import { request, requestMultiple } from './permissions';

const actions = Object.freeze({ request, requestMultiple });

/** Returns stable actions so callers decide when to request permissions. */
export function useDevicePermissions(): typeof actions {
  return actions;
}
