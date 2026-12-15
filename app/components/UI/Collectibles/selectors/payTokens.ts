import { formatChainIdToCaip } from '@metamask/bridge-controller';
import { selectSelectedSourceChainIds } from '../../../../core/redux/slices/bridge';
import { createDeepEqualSelector } from '../../../../selectors/util';

export const selectSelectedSourceCaipChainIds = createDeepEqualSelector(
  [selectSelectedSourceChainIds],
  (chainIds) => chainIds.map((chainId) => formatChainIdToCaip(chainId)),
);
