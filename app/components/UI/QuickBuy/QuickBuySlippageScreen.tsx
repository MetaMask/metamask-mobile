import React, { useCallback } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { strings } from '../../../../locales/i18n';
import {
  selectSlippage,
  setSlippageUserOverride,
} from '../../../core/redux/slices/bridge';
import { DefaultSlippageModalBody } from '../Bridge/components/SlippageModal/DefaultSlippageModal';
import QuickBuySubScreenHeader from './components/QuickBuySubScreenHeader';
import { useQuickBuyContext } from './useQuickBuyContext';
import type { QuickBuyScreen } from './types';

interface QuickBuySlippageScreenProps {
  /** Screen to go back to once slippage is set or dismissed. */
  returnScreen: QuickBuyScreen;
}

/**
 * In-sheet slippage picker. Bridge's slippage route is a separate modal that
 * Android draws under sheets, so Quick Buy renders the same body here.
 */
const QuickBuySlippageScreen: React.FC<QuickBuySlippageScreenProps> = ({
  returnScreen,
}) => {
  const dispatch = useDispatch();
  const slippage = useSelector(selectSlippage);
  const { sourceToken, destToken, setActiveScreen } = useQuickBuyContext();

  const handleSubmitSlippage = useCallback(
    (nextSlippage: string | undefined) => {
      dispatch(setSlippageUserOverride(nextSlippage));
      setActiveScreen(returnScreen);
    },
    [dispatch, returnScreen, setActiveScreen],
  );

  return (
    <>
      <QuickBuySubScreenHeader
        title={strings('bridge.slippage')}
        onBack={() => setActiveScreen(returnScreen)}
      />
      <DefaultSlippageModalBody
        initialSlippage={slippage}
        sourceChainId={sourceToken?.chainId}
        destChainId={destToken?.chainId}
        onSubmitSlippage={handleSubmitSlippage}
        onOpenCustomSlippage={() => setActiveScreen('customSlippage')}
      />
    </>
  );
};

export default QuickBuySlippageScreen;
