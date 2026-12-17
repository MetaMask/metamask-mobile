import React, { type ReactNode } from 'react';
import {
  Box,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { InlineInfo } from '#app/components/UI/InlineInfo/InlineInfo';

export interface StatItem {
  label: string;
  value?: string | null;
  info?: ReactNode;
}

interface Props {
  stats: StatItem[];
}

export function StatsRow({ stats }: Props) {
  return (
    <Box className="w-full flex-row">
      {stats.map(({ label, value, info }, index) => (
        <Box
          key={label}
          className={
            index > 0
              ? 'flex-1 items-center border-l border-border-muted'
              : 'flex-1 items-center'
          }
        >
          <Text fontWeight={FontWeight.Bold} className="text-center">
            {value === '' ? '-' : (value ?? '-')}
          </Text>
          {info ? (
            <InlineInfo
              title={label}
              variant={TextVariant.BodyXs}
              content={info}
            >
              {label}
            </InlineInfo>
          ) : (
            <Text
              variant={TextVariant.BodyXs}
              color={TextColor.TextAlternative}
              className="text-center"
            >
              {label}
            </Text>
          )}
        </Box>
      ))}
    </Box>
  );
}
