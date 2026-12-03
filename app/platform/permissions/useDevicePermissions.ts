import { request, requestMultiple } from './permissions';

const actions = Object.freeze({ request, requestMultiple });

/**
 * Returns stable actions for explicitly requesting device permissions.
 * Rendering does not request permissions; the caller controls when to prompt.
 *
 * @returns The single and batch device permission request functions.
 */
export function useDevicePermissions(): typeof actions {
  return actions;
}
