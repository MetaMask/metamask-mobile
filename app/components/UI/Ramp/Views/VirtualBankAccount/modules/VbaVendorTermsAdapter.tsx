import React, { useCallback } from 'react';
import { useDispatch } from 'react-redux';
import { setVbaSplashSeen } from '../../../../../../actions/user';
import CreateVirtualBankAccount from '../CreateVirtualBankAccount';
import { useOpenVbaOnboarding } from '../hooks/useVbaOnboardingRouting';

const VbaVendorTermsAdapter = () => {
  const dispatch = useDispatch();
  const advance = useOpenVbaOnboarding('vendor-terms-complete');
  // The first-time splash keeps showing until the user accepts vendor terms.
  const handleSuccess = useCallback(() => {
    dispatch(setVbaSplashSeen(true));
    return advance();
  }, [advance, dispatch]);

  return <CreateVirtualBankAccount onSuccess={handleSuccess} />;
};

export default VbaVendorTermsAdapter;
