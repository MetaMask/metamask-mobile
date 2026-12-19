import React, { type ReactNode } from 'react';
import { SectionHeader } from '@metamask/design-system-react-native';
import { View } from '#app/components/UI/primitives/View';

interface Props {
  title: string;
  children?: ReactNode;
}

export function LandingSection({ title, children }: Props) {
  return (
    <View>
      <SectionHeader title={title} />
      {children}
    </View>
  );
}
