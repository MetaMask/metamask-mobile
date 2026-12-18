import { socialScopeKey, getSocialScope } from '../session';
import { socialQuery } from './socialQuery';

export const markerPrefix = (scope = getSocialScope()) =>
  [...socialScopeKey(scope), 'markers'] as const;

export const supportedNetworksOptions = (scope = getSocialScope()) =>
  socialQuery('fetchSupportedNetworks', scope);
