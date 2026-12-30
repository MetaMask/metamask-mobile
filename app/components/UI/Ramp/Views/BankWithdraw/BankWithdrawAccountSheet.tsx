import React, { useRef } from 'react';
import { ScrollView } from 'react-native-gesture-handler';
import { CommonActions, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSelector } from 'react-redux';
import {
  ActionListItem,
  AvatarIcon,
  AvatarIconSize,
  BottomSheet,
  type BottomSheetRef,
  FontWeight,
  IconName,
} from '@metamask/design-system-react-native';
import BottomSheetHeaderGlass from '../../../../../component-library/components-temp/BottomSheetHeaderGlass';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';
import { useParams } from '../../../../../util/navigation/navUtils';
import { strings } from '../../../../../../locales/i18n';
import BankWithdrawAccountRow from './BankWithdrawAccountRow';
import { BankWithdrawAccountSheetTestIds } from './BankWithdrawAmount.testIds';
import {
  BankWithdrawRoutes,
  getAddAccountRoute,
  type BankWithdrawAccountSheetParams,
  type BankWithdrawParamList,
} from './routes';
import { useBankWithdrawAccounts } from './useBankWithdrawAccounts';

/** Switches the account of a withdrawal, among those of the same recipient. */
const BankWithdrawAccountSheet = () => {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled);
  const navigation =
    useNavigation<NativeStackNavigationProp<BankWithdrawParamList>>();
  const { recipient, currency, accountId } =
    useParams<BankWithdrawAccountSheetParams>();
  const { state } = useBankWithdrawAccounts(recipient);
  const sheetRef = useRef<BottomSheetRef>(null);

  const handleSelect = (id: string) => {
    navigation
      .getState()
      .routes.filter(
        ({ name }) =>
          name === BankWithdrawRoutes.AMOUNT ||
          name === BankWithdrawRoutes.REVIEW,
      )
      .forEach(({ key }) =>
        navigation.dispatch({
          ...CommonActions.setParams({ accountId: id }),
          source: key,
        }),
      );
    sheetRef.current?.onCloseBottomSheet();
  };

  return (
    <BottomSheet
      ref={sheetRef}
      goBack={navigation.goBack}
      testID={BankWithdrawAccountSheetTestIds.SHEET}
    >
      <BottomSheetHeaderGlass
        isGlass={isGlassHeader}
        onClose={() => sheetRef.current?.onCloseBottomSheet()}
        closeButtonProps={{ accessibilityLabel: strings('navigation.close') }}
      >
        {strings('bank_withdraw.amount.withdraw_to')}
      </BottomSheetHeaderGlass>
      <ScrollView>
        {state.status === 'loaded' &&
          state.accounts.map(({ account, status }) => (
            <BankWithdrawAccountRow
              key={account.id}
              account={account}
              status={status}
              isSelected={account.id === accountId}
              onPress={() => handleSelect(account.id)}
              testID={BankWithdrawAccountSheetTestIds.row(account.id)}
            />
          ))}
        <ActionListItem
          label={strings(`bank_withdraw.accounts.add.${recipient}`)}
          labelTextProps={{ fontWeight: FontWeight.Medium }}
          startAccessory={
            <AvatarIcon iconName={IconName.Add} size={AvatarIconSize.Lg} />
          }
          onPress={() =>
            sheetRef.current?.onCloseBottomSheet(() =>
              navigation.navigate(getAddAccountRoute(currency), { recipient }),
            )
          }
          accessibilityRole="button"
          testID={BankWithdrawAccountSheetTestIds.ADD_ROW}
        />
      </ScrollView>
    </BottomSheet>
  );
};

export default BankWithdrawAccountSheet;
