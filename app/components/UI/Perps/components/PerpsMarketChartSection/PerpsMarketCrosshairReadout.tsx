import React, { useImperativeHandle, useState, type Ref } from 'react';
import { Box } from '@metamask/design-system-react-native';
import type { OhlcData } from '../PerpsCandlestickChart';
import PerpsOHLCVBar from '../PerpsOHLCVBar';

export interface PerpsCrosshairReadoutHandle {
  show: (data: OhlcData | null) => void;
}

interface PerpsMarketCrosshairReadoutProps {
  ref: Ref<PerpsCrosshairReadoutHandle>;
  testID?: string;
}

/** Keeps scrub updates local to the OHLCV overlay. */
export default function PerpsMarketCrosshairReadout({
  ref,
  testID,
}: PerpsMarketCrosshairReadoutProps) {
  const [data, setData] = useState<OhlcData | null>(null);
  useImperativeHandle(ref, () => ({ show: setData }), []);

  if (!data) return null;

  return (
    <Box className="absolute inset-x-0 top-0 z-10">
      <PerpsOHLCVBar {...data} testID={testID} />
    </Box>
  );
}
