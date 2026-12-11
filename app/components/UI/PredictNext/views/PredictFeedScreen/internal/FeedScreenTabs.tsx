import React from 'react';
import { ScrollView } from 'react-native';
import { Box } from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import type { FeedScreenTab } from '../../../navigation/feedScreens';
import { PredictChip } from '../../../components/PredictChip';
import { PredictFeedScreenTestIds } from '../PredictFeedScreen.testIds';

interface FeedScreenTabsProps {
  tabs: readonly Pick<FeedScreenTab, 'id' | 'label'>[];
  selectedTabId: string;
  onTabSelect: (tabId: string) => void;
}

export const FeedScreenTabs = ({
  tabs,
  selectedTabId,
  onTabSelect,
}: FeedScreenTabsProps) => {
  const tw = useTailwind();

  if (tabs.length === 0) {
    return null;
  }

  return (
    <Box testID={PredictFeedScreenTestIds.TABS} className="pb-4">
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={tw.style('gap-2 px-4')}
      >
        {tabs.map((tab) => (
          <PredictChip
            key={tab.id}
            testID={PredictFeedScreenTestIds.tab(tab.id)}
            label={tab.label}
            selected={tab.id === selectedTabId}
            onPress={() => onTabSelect(tab.id)}
          />
        ))}
      </ScrollView>
    </Box>
  );
};
