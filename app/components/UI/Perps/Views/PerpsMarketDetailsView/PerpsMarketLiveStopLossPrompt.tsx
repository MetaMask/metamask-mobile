import React, { useEffect, useRef, useState } from 'react';
import { Box } from '@metamask/design-system-react-native';
import type { PerpsProviderType, Position } from '@metamask/perps-controller';
import PerpsStopLossPromptBanner from '../../components/PerpsStopLossPromptBanner';
import { PerpsMarketDetailsViewSelectorsIDs } from '../../Perps.testIds';
import { usePerpsMarketPrice } from '../../hooks/usePerpsMarketPrice';
import {
  useStopLossPrompt,
  type StopLossPromptVariant,
} from '../../hooks/useStopLossPrompt';

interface Props {
  symbol: string;
  providerId?: PerpsProviderType;
  position: Position | null;
  positionOpenedTimestamp?: number;
  onSetStopLoss: (price: string) => Promise<boolean | undefined>;
  onAddMargin: () => void;
}

/** Keeps the live mark price and prompt animation in the banner subtree. */
export default function PerpsMarketLiveStopLossPrompt({
  symbol,
  providerId,
  position,
  positionOpenedTimestamp,
  onSetStopLoss,
  onAddMargin,
}: Props) {
  const currentPrice = usePerpsMarketPrice({
    symbol,
    providerId,
    enabled: Boolean(position),
  });
  const {
    variant,
    liquidationDistance,
    suggestedStopLossPrice,
    suggestedStopLossPercent,
    isVisible,
    onDismissComplete,
  } = useStopLossPrompt({ position, currentPrice, positionOpenedTimestamp });
  const [status, setStatus] = useState<'idle' | 'saving' | 'success'>('idle');
  const lastVariant = useRef<StopLossPromptVariant | null>(null);

  useEffect(() => {
    if (variant && status !== 'success') lastVariant.current = variant;
  }, [status, variant]);

  const isSuccess = status === 'success';
  const displayVariant = isSuccess ? lastVariant.current : variant;
  if ((!isVisible && !isSuccess) || !displayVariant) return null;

  const handleSetStopLoss = async () => {
    if (!suggestedStopLossPrice || status !== 'idle') return;
    setStatus('saving');
    let success: boolean | undefined;
    try {
      success = await onSetStopLoss(suggestedStopLossPrice);
    } finally {
      setStatus(success ? 'success' : 'idle');
    }
  };

  return (
    <Box className="mb-4 px-4">
      <PerpsStopLossPromptBanner
        variant={displayVariant}
        liquidationDistance={liquidationDistance ?? 0}
        suggestedStopLossPrice={suggestedStopLossPrice ?? undefined}
        suggestedStopLossPercent={suggestedStopLossPercent ?? undefined}
        onSetStopLoss={() => {
          void handleSetStopLoss();
        }}
        onAddMargin={onAddMargin}
        isLoading={status === 'saving'}
        isSuccess={isSuccess}
        onFadeOutComplete={() => {
          setStatus('idle');
          onDismissComplete();
        }}
        testID={PerpsMarketDetailsViewSelectorsIDs.STOP_LOSS_PROMPT_BANNER}
      />
    </Box>
  );
}
