import { Box } from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import React from 'react';
import SkeletonShell from '../../components/SkeletonShell';

/**
 * Loading placeholder that mirrors a search result row: avatar, name and
 * follower lines, and the Follow button. `SkeletonShell` supplies the row's
 * padding (`px-4 py-3`); the Follow button keeps the Md size (80x40), so the
 * list does not shift when the results arrive.
 */
const TraderSearchRowSkeleton: React.FC = () => {
  const tw = useTailwind();

  return (
    <SkeletonShell>
      <Box style={tw.style('flex-row items-center')}>
        <Box style={tw.style('w-10 h-10 rounded-full mr-3')} />
        <Box style={tw.style('flex-1 gap-1')}>
          <Box style={tw.style('w-24 h-5 rounded')} />
          <Box style={tw.style('w-20 h-4 rounded')} />
        </Box>
        <Box style={tw.style('w-20 h-10 rounded-full ml-3')} />
      </Box>
    </SkeletonShell>
  );
};

export default TraderSearchRowSkeleton;
