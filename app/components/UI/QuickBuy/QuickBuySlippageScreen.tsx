import React, { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { strings } from '../../../../locales/i18n';
import {
  selectSlippage,
  setSlippageUserOverride,
} from '../../../core/redux/slices/bridge';
import { CustomSlippageModalBody } from '../Bridge/components/SlippageModal/CustomSlippageModal';
import { DefaultSlippageModalBody } from '../Bridge/components/SlippageModal/DefaultSlippageModal';
import QuickBuySubScreenHeader from './components/QuickBuySubScreenHeader';
import { useQuickBuyContext } from './useQuickBuyContext';

// In-sheet slippage, since Android draws Bridge's slippage modal under sheets.
function QuickBuySlippageScreen() {
  const dispatch = useDispatch();
  const slippage = useSelector(selectSlippage);
  const { sourceToken, destToken, setActiveScreen } = useQuickBuyContext();

  const [isCustom, setIsCustom] = useState(false);

  function handleSubmit(nextSlippage: string | undefined) {
    dispatch(setSlippageUserOverride(nextSlippage));
    setActiveScreen('amount');
  }

  function handleBack() {
    if (isCustom) {
      setIsCustom(false);
      return;
    }

    setActiveScreen('amount');
  }

  return (
    <>
      <QuickBuySubScreenHeader
        title={strings('bridge.slippage')}
        onBack={handleBack}
      />
      {isCustom ? (
        <CustomSlippageModalBody
          initialSlippage={slippage}
          sourceChainId={sourceToken?.chainId}
          destChainId={destToken?.chainId}
          onConfirmSlippage={handleSubmit}
          onCancel={() => setActiveScreen('amount')}
        />
      ) : (
        <DefaultSlippageModalBody
          initialSlippage={slippage}
          sourceChainId={sourceToken?.chainId}
          destChainId={destToken?.chainId}
          onSubmitSlippage={handleSubmit}
          onOpenCustomSlippage={() => setIsCustom(true)}
        />
      )}
    </>
  );
}

export default QuickBuySlippageScreen;
