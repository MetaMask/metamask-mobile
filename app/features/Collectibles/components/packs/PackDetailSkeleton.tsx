import React from 'react';
import { Box, Skeleton } from '@metamask/design-system-react-native';

export function PackDetailSkeleton() {
  return (
    <Box className="items-center gap-4 px-4">
      <Skeleton className="h-[420px] w-[250px] rounded-xl" />
      <Skeleton className="h-7 w-2/3" />
      <Skeleton className="h-12 w-full rounded-xl" />
      <Skeleton className="h-4 w-1/2" />
    </Box>
  );
}
