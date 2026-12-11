import React from 'react';
import { ScrollView } from 'react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { Box } from '@metamask/design-system-react-native';
import { Skeleton } from '../../../../../component-library/components-temp/Skeleton';
import { MarketInsightsSelectorsIDs } from '../../MarketInsights.testIds';
import MarketInsightsViewHeader from './MarketInsightsViewHeader';

interface MarketInsightsViewSkeletonProps {
  insets: { top: number; bottom: number };
  onBackPress: () => void;
}

const MarketInsightsViewSkeleton: React.FC<MarketInsightsViewSkeletonProps> = ({
  insets,
  onBackPress,
}) => {
  const tw = useTailwind();

  return (
    <Box
      // eslint-disable-next-line tailwindcss/classnames-order, tailwindcss/no-custom-classname
      className={`flex-1 bg-default pt-[${insets.top}px]`}
      testID={MarketInsightsSelectorsIDs.VIEW_SKELETON}
    >
      <MarketInsightsViewHeader onBackPress={onBackPress} />

      <ScrollView
        contentContainerStyle={tw.style(`pb-[${insets.bottom + 8}px]`)}
        showsVerticalScrollIndicator={false}
      >
        <Skeleton
          width="100%"
          style={tw.style('w-full', { aspectRatio: 786 / 340 })}
        />

        <Box className="px-4 pb-3 pt-4" gap={2}>
          <Skeleton height={28} width="90%" />
          <Skeleton height={28} width="62%" />
        </Box>

        <Box className="px-4 pb-6" gap={2}>
          <Skeleton height={16} width="94%" />
          <Skeleton height={16} width="85%" />
          <Skeleton height={16} width="88%" />
          <Skeleton height={16} width="56%" />
        </Box>

        <Box className="pb-6">
          <Box className="px-4" gap={3}>
            <Skeleton height={64} width="100%" style={tw.style('rounded-xl')} />
            <Skeleton height={64} width="100%" style={tw.style('rounded-xl')} />
            <Skeleton height={64} width="100%" style={tw.style('rounded-xl')} />
          </Box>
        </Box>

        <Box className="pb-6">
          <Box className="p-4">
            <Skeleton height={16} width={150} />
          </Box>

          <Box className="px-4" gap={3}>
            <Skeleton
              height={120}
              width="100%"
              style={tw.style('rounded-2xl bg-alternative')}
            />
            <Skeleton
              height={120}
              width="100%"
              style={tw.style('rounded-2xl bg-alternative')}
            />
          </Box>
        </Box>
      </ScrollView>
    </Box>
  );
};

export default MarketInsightsViewSkeleton;
