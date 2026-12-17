import React from 'react';
import { Box, Skeleton } from '@metamask/design-system-react-native';

export function CardTileSkeleton() {
  return (
    <Box className="gap-2">
      <Skeleton className="h-60 w-full rounded-xl" />
      <Skeleton className="h-5 w-3/4" />
      <Skeleton className="h-5 w-1/3" />
    </Box>
  );
}
