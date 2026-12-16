import React, { type ComponentProps } from 'react';
import { useWindowDimensions } from 'react-native';
import { FlatList } from 'react-native-gesture-handler';
import { useSelector } from 'react-redux';

import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { Box } from '@metamask/design-system-react-native';

import { strings } from '../../../../locales/i18n';
import { RootState } from '../../../reducers';
import { SRPListProps } from './SRPList.types';
import SRPListItem from '../SRPListItem';
import { SRPListSelectorsIDs } from './SRPList.testIds';
import { useHdKeyringsWithSnapAccounts } from '../../hooks/useHdKeyringsWithSnapAccounts';
import { MetaMetricsEvents } from '../../../core/Analytics/MetaMetrics.events';
import { useAnalytics } from '../../hooks/useAnalytics/useAnalytics';
import { useSyncSRPs } from '../../hooks/useSyncSRPs';

const SRPList = ({
  onKeyringSelect,
  containerStyle,
  showArrowName = '',
}: SRPListProps) => {
  useSyncSRPs();

  const { height: windowHeight } = useWindowDimensions();
  const maxHeight = windowHeight * 0.7;
  const tw = useTailwind();
  const hdKeyringsWithSnapAccounts = useHdKeyringsWithSnapAccounts();
  const seedphraseBackedUp = useSelector(
    (state: RootState) => state.user.seedphraseBackedUp,
  );
  const srpBackupState = useSelector(
    (state: RootState) => state.user.srpBackupState,
  );
  const { trackEvent, createEventBuilder } = useAnalytics();

  return (
    <Box
      className="m-2 bg-default p-4"
      style={
        {
          maxHeight,
          ...(containerStyle ?? {}),
        } as ComponentProps<typeof Box>['style']
      }
      testID={SRPListSelectorsIDs.SRP_LIST}
    >
      <FlatList
        style={tw.style('flex-grow-0')}
        data={hdKeyringsWithSnapAccounts}
        contentContainerStyle={tw.style('py-1 gap-y-4')}
        renderItem={({ item, index }) => {
          const isBackedUp =
            index === 0
              ? seedphraseBackedUp
              : !Object.prototype.hasOwnProperty.call(
                  srpBackupState ?? {},
                  item.metadata.id,
                ) || Boolean(srpBackupState?.[item.metadata.id]);

          return (
            <SRPListItem
              key={item.metadata.id}
              keyring={item}
              name={`${strings('accounts.secret_recovery_phrase')} ${index + 1}`}
              showArrowName={showArrowName}
              isBackedUp={isBackedUp}
              onActionComplete={() => {
                onKeyringSelect(item.metadata.id);
                trackEvent(
                  createEventBuilder(
                    MetaMetricsEvents.SECRET_RECOVERY_PHRASE_PICKER_CLICKED,
                  )
                    .addProperties({
                      button_type: 'srp_select',
                    })
                    .build(),
                );
              }}
            />
          );
        }}
        scrollEnabled
        nestedScrollEnabled
      />
    </Box>
  );
};

export default SRPList;
