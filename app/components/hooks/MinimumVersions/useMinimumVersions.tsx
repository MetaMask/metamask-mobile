import { useEffect } from 'react';
import { getBuildNumber } from 'react-native-device-info';
import { createUpdateNeededNavDetails } from '../../UI/UpdateNeeded/UpdateNeeded';
import { useSelector } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../core/NavigationService/types';
import { RootState } from '../../../reducers';
import { selectAppMinimumBuild } from '../../../selectors/featureFlagController/minimumAppVersion';
import { navigateWithDetails } from '../../../util/navigation/navUtils';
import useScreenTransitionComplete from '../useScreenTransitionComplete';

const useMinimumVersions = () => {
  const appMinimumBuild = useSelector((state: RootState) =>
    selectAppMinimumBuild(state),
  );
  const currentBuildNumber = Number(getBuildNumber());
  const navigation = useNavigation<AppNavigationProp>();
  const shouldTriggerUpdateFlow = appMinimumBuild > currentBuildNumber;
  const isNavigationSettled = useScreenTransitionComplete();

  useEffect(() => {
    if (!shouldTriggerUpdateFlow || !isNavigationSettled) {
      return undefined;
    }

    let cancelled = false;
    let didNavigate = false;
    const showUpdateScreen = () => {
      if (cancelled || didNavigate || !navigation.isFocused()) {
        return;
      }
      didNavigate = true;
      navigateWithDetails(navigation, createUpdateNeededNavDetails());
    };

    showUpdateScreen();
    const unsubscribe = navigation.addListener('focus', showUpdateScreen);

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [isNavigationSettled, navigation, shouldTriggerUpdateFlow]);
};

export default useMinimumVersions;
