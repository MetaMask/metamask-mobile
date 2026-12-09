import React from 'react';
import HeaderStandardGlass from '../../../../../component-library/components-temp/HeaderStandardGlass';

interface Props {
  title: string;
  onBack?: () => void;
  onClose?: () => void;
}

/** Plain (non-glass) Money sub-page header used across the prototype. */
const BankWithdrawHeader = ({ title, onBack, onClose }: Props) => (
  <HeaderStandardGlass
    isGlass={false}
    isFloating={false}
    includesTopInset
    title={title}
    onBack={onBack}
    onClose={onClose}
  />
);

export default BankWithdrawHeader;
