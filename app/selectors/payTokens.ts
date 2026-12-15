import { formatChainIdToCaip } from '@metamask/bridge-controller';
import { selectSelectedSourceChainIds } from '../core/redux/slices/bridge';
import { createDeepEqualSelector } from './util';

export const selectSelectedSourceCaipChainIds = createDeepEqualSelector(
  [selectSelectedSourceChainIds],
  (chainIds) => chainIds.map((chainId) => formatChainIdToCaip(chainId)),
);
