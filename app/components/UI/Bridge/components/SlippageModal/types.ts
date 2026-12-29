import { CaipAssetType, CaipChainId } from '@metamask/utils';
import { Hex } from '@metamask/byte-utils';

export interface SwapSlippageModalParams {
  sourceChainId?: CaipChainId | Hex;
  destChainId?: CaipChainId | Hex;
}

export interface BatchSellSlippageModalParams extends SwapSlippageModalParams {
  batchSellAssetId: CaipAssetType;
}
