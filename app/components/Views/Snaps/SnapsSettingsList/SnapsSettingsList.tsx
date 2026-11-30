import React, { useCallback } from 'react';
import { View, ScrollView } from 'react-native';
import { useSelector } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SnapElement } from '../components/SnapElement';
import { createNavigationDetails } from '../../../../util/navigation/navUtils';
import Routes from '../../../../constants/navigation/Routes';
import { strings } from '../../../../../locales/i18n';
import { useStyles } from '../../../../component-library/hooks';
import stylesheet from './SnapsSettingsList.styles';
import { Snap } from '@metamask/snaps-utils';
import { selectSnaps } from '../../../../selectors/snaps/snapController';
import {
  SNAPS_HEADER_TITLE_PROPS,
  SNAPS_SETTINGS_LIST_BACK_BUTTON,
  SNAPS_SETTINGS_LIST_HEADER,
} from './SnapsSettingsList.constants';
import HeaderStandardGlass from '../../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../../selectors/featureFlagController/glassHeaders';

export const createSnapsSettingsListNavDetails = createNavigationDetails(
  Routes.SNAPS.SNAPS_SETTINGS_LIST,
);

const SnapsSettingsList = () => {
  const { bottom: bottomInset } = useSafeAreaInsets();
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const navigation = useNavigation<AppNavigationProp>();
  const { styles } = useStyles(stylesheet, {});
  const snaps = useSelector(selectSnaps);

  const handleBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  return (
    <View style={styles.container}>
      <HeaderStandardGlass
        isGlass={isGlassHeader}
        isFloating={false}
        title={strings('app_settings.snaps.title')}
        titleProps={SNAPS_HEADER_TITLE_PROPS}
        onBack={handleBack}
        includesTopInset
        testID={SNAPS_SETTINGS_LIST_HEADER}
        backButtonProps={{
          testID: SNAPS_SETTINGS_LIST_BACK_BUTTON,
        }}
      />
      <ScrollView contentContainerStyle={{ paddingBottom: bottomInset }}>
        {(Object.values(snaps) as Snap[]).map((snap: Snap) => (
          <SnapElement {...snap} key={snap.id} />
        ))}
      </ScrollView>
    </View>
  );
};

export default React.memo(SnapsSettingsList);
