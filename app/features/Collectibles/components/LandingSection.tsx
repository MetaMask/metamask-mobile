import React, { type ReactNode } from 'react';
import { SectionHeader } from '@metamask/design-system-react-native';
import { View } from '#app/components/UI/primitives/View';
import { collectiblesTestIds } from '../Collectibles.testIds';

interface Props {
  name: string;
  title: string;
  children?: ReactNode;
}

export function LandingSection({ name, title, children }: Props) {
  return (
    <View testID={collectiblesTestIds.landingSection(name)}>
      <SectionHeader title={title} />
      {children}
    </View>
  );
}
