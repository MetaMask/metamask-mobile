import { useEffect } from 'react';
import { getBuildNumber } from 'react-native-device-info';
import { createUpdateNeededNavDetails } from '../../UI/UpdateNeeded/UpdateNeeded';
import { useSelector } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../core/NavigationService/types';
import { RootState } from '../../../reducers';
import { selectAppMinimumBuild } from '../../../selectors/featureFlagController/minimumAppVersion';
import { navigateWithDetails } from '../../../util/navigation/navUtils';

const useMinimumVersions = () => {
  const appMinimumBuild = useSelector((state: RootState) =>
    selectAppMinimumBuild(state),
  );
  const currentBuildNumber = Number(getBuildNumber());
  const navigation = useNavigation<AppNavigationProp>();
  const shouldTriggerUpdateFlow = appMinimumBuild > currentBuildNumber;

  useEffect(() => {
    if (!shouldTriggerUpdateFlow) {
      return undefined;
    }

    let pending = true;
    const promptId = setImmediate(() => {
      pending = false;
      try {
        navigateWithDetails(navigation, createUpdateNeededNavDetails());
      } catch (error) {
        // Preserve React Native's separate error turn for deferred navigation.
        setTimeout(() => {
          throw error instanceof Error ? error : new Error(String(error));
        }, 0);
      }
    });

    return () => {
      if (pending) {
        clearImmediate(promptId);
      }
    };
  }, [navigation, shouldTriggerUpdateFlow]);
};

export default useMinimumVersions;
