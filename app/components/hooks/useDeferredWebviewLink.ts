import { useNavigation } from '@react-navigation/native';
import { useCallback } from 'react';
import { InteractionManager } from 'react-native';
import { strings } from '../../../locales/i18n';
import type { AppNavigationProp } from '../../core/NavigationService/types';
import createWebviewNavDetails from '../Views/SimpleWebview/SimpleWebview.types';

export function useDeferredWebviewLink(
  url: string,
  titleKey: Parameters<typeof strings>[0],
): () => void {
  const navigation = useNavigation<AppNavigationProp>();

  return useCallback(() => {
    InteractionManager.runAfterInteractions(() => {
      navigation.navigate(
        ...createWebviewNavDetails({ url, title: strings(titleKey) }),
      );
    });
  }, [navigation, titleKey, url]);
}
