import React, { useCallback } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { strings } from '../../../../locales/i18n';
import {
  selectSlippage,
  setSlippageUserOverride,
} from '../../../core/redux/slices/bridge';
import { CustomSlippageModalBody } from '../Bridge/components/SlippageModal/CustomSlippageModal';
import QuickBuySubScreenHeader from './components/QuickBuySubScreenHeader';
import { useQuickBuyContext } from './useQuickBuyContext';
import type { QuickBuyScreen } from './types';

interface QuickBuyCustomSlippageScreenProps {
  /** Screen to go back to once slippage is set or cancelled. */
  returnScreen: QuickBuyScreen;
}

/** In-sheet custom slippage input, opened from the slippage screen. */
const QuickBuyCustomSlippageScreen: React.FC<
  QuickBuyCustomSlippageScreenProps
> = ({ returnScreen }) => {
  const dispatch = useDispatch();
  const slippage = useSelector(selectSlippage);
  const { sourceToken, destToken, setActiveScreen } = useQuickBuyContext();

  const handleConfirmSlippage = useCallback(
    (nextSlippage: string) => {
      dispatch(setSlippageUserOverride(nextSlippage));
      setActiveScreen(returnScreen);
    },
    [dispatch, returnScreen, setActiveScreen],
  );

  return (
    <>
      <QuickBuySubScreenHeader
        title={strings('bridge.slippage')}
        onBack={() => setActiveScreen('slippage')}
      />
      <CustomSlippageModalBody
        initialSlippage={slippage}
        sourceChainId={sourceToken?.chainId}
        destChainId={destToken?.chainId}
        onConfirmSlippage={handleConfirmSlippage}
        onCancel={() => setActiveScreen(returnScreen)}
      />
    </>
  );
};

export default QuickBuyCustomSlippageScreen;
