import React from 'react';
import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import { TitleStandard } from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import HeaderStandardGlass from '../../../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';
import { strings } from '../../../../../../locales/i18n';
import { BankWithdrawPlaceholderTestIds } from './BankWithdrawPlaceholder.testIds';

/**
 * Stands in for each bank withdrawal step until that step's screen is built.
 * Laid out like the bank transfer details screen: glass back button, then the
 * title in the content.
 */
const BankWithdrawPlaceholder = () => {
  const navigation = useNavigation();
  const tw = useTailwind();
  const isGlassHeader = useSelector(selectGlassHeadersEnabled);

  return (
    <SafeAreaView
      edges={['right', 'bottom', 'left']}
      style={tw.style('flex-1 bg-default')}
    >
      <HeaderStandardGlass
        isGlass={isGlassHeader}
        isFloating={false}
        onBack={navigation.goBack}
        backButtonProps={{
          testID: BankWithdrawPlaceholderTestIds.BACK_BUTTON,
          accessibilityLabel: strings('navigation.back'),
        }}
        includesTopInset
      />
      <ScrollView contentContainerStyle={tw.style('flex-grow px-4 pb-4')}>
        <TitleStandard
          title={strings('bank_withdraw.title')}
          bottomLabel={strings('bank_withdraw.placeholder')}
        />
      </ScrollView>
    </SafeAreaView>
  );
};

export default BankWithdrawPlaceholder;
