// Third party dependencies
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  useRoute,
  useNavigation,
  RouteProp,
  ParamListBase,
} from '@react-navigation/native';
import type { AppNavigationProp } from '../../../core/NavigationService/types';
import { useSelector } from 'react-redux';
import { Keyboard } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

// External dependencies
import { InternalAccount } from '@metamask/keyring-internal-api';
import { View } from 'react-native-animatable';
import { strings } from '../../../../locales/i18n';
import { formatAddress, getAddressAccountType } from '../../../util/address';
import { EditAccountNameSelectorIDs } from './EditAccountName.testIds';

import {
  Button,
  ButtonVariant,
  ButtonSize,
  FontWeight,
  Text,
  TextField,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useStyles } from '../../../component-library/hooks';
import { getEditAccountNameNavBarOptions } from '../../../components/UI/Navbar';
import Engine from '../../../core/Engine';
import { MetaMetricsEvents } from '../../../core/Analytics';
import { selectChainId } from '../../../selectors/networkController';
import {
  doENSReverseLookup,
  isDefaultAccountName,
} from '../../../util/ENSUtils';
import { useTheme } from '../../../util/theme';
import { toChecksumHexAddress } from '@metamask/controller-utils';

// Internal dependencies
import styleSheet from './EditAccountName.styles';
import { getDecimalChainId } from '../../../util/networks';
import { useAnalytics } from '../../../components/hooks/useAnalytics/useAnalytics';
import Routes from '../../../constants/navigation/Routes';

interface RootNavigationParamList extends ParamListBase {
  EditAccountName: {
    selectedAccount: InternalAccount;
  };
}

type EditAccountNameRouteProp = RouteProp<
  RootNavigationParamList,
  'EditAccountName'
>;

const EditAccountName = () => {
  const route = useRoute<EditAccountNameRouteProp>();
  const { selectedAccount } = route.params;
  const { colors } = useTheme();
  const { trackEvent, createEventBuilder } = useAnalytics();
  const { styles } = useStyles(styleSheet, {});
  const navigation = useNavigation<AppNavigationProp>();
  const { setOptions, goBack, navigate } = navigation;
  const [accountName, setAccountName] = useState<string>();
  const [ens, setEns] = useState<string>();
  const saveInFlightRef = useRef(false);
  const saveCancelledRef = useRef(false);
  const completingSaveRef = useRef(false);
  const saveCompletedRef = useRef(false);
  const hideSubscriptionRef = useRef<{ remove: () => void } | null>(null);

  const selectedChecksummedAddress = selectedAccount?.address
    ? toChecksumHexAddress(selectedAccount.address)
    : undefined;

  const chainId = useSelector(selectChainId);

  const lookupEns = useCallback(async () => {
    if (selectedChecksummedAddress) {
      try {
        const accountEns = await doENSReverseLookup(
          selectedChecksummedAddress,
          chainId,
        );

        setEns(accountEns);
        // eslint-disable-next-line no-empty
      } catch {}
    }
  }, [selectedChecksummedAddress, chainId]);

  useEffect(() => {
    void lookupEns();
  }, [lookupEns]);

  const updateNavBar = useCallback(() => {
    setOptions(getEditAccountNameNavBarOptions(goBack, colors));
  }, [setOptions, goBack, colors]);

  useEffect(() => {
    updateNavBar();
  }, [updateNavBar]);

  useEffect(() => {
    const name = selectedAccount?.metadata.name;
    setAccountName(isDefaultAccountName(name) && ens ? ens : name);
  }, [ens, selectedAccount?.metadata.name]);

  const onChangeName = (name: string) => {
    setAccountName(name);
  };

  const cancelPendingSave = useCallback(() => {
    if (completingSaveRef.current) {
      return;
    }
    saveCancelledRef.current = true;
    saveInFlightRef.current = false;
    hideSubscriptionRef.current?.remove();
    hideSubscriptionRef.current = null;
  }, []);

  useEffect(() => {
    if (typeof navigation.addListener !== 'function') {
      return undefined;
    }
    const unsubscribe = navigation.addListener('blur', cancelPendingSave);
    return () => {
      unsubscribe();
      cancelPendingSave();
    };
  }, [cancelPendingSave, navigation]);

  const saveAccountName = () => {
    if (
      saveInFlightRef.current ||
      !accountName ||
      accountName.length === 0 ||
      !selectedAccount?.address
    ) {
      return;
    }

    saveInFlightRef.current = true;
    saveCancelledRef.current = false;
    saveCompletedRef.current = false;
    const address = selectedAccount.address;
    const savedName = accountName;
    Engine.setAccountLabel(address, savedName);

    const completeSave = async () => {
      if (saveCancelledRef.current || saveCompletedRef.current) {
        return;
      }
      saveCompletedRef.current = true;
      completingSaveRef.current = true;
      navigate(Routes.WALLET.HOME);

      try {
        if (saveCancelledRef.current) {
          return;
        }
        const accountType = getAddressAccountType(address);
        const account_type =
          accountType === 'QR Hardware' ? 'hardware' : accountType;
        trackEvent(
          createEventBuilder(MetaMetricsEvents.ACCOUNT_RENAMED)
            .addProperties({
              account_type,
              chain_id: getDecimalChainId(chainId),
            })
            .build(),
        );
      } catch {
        return;
      } finally {
        completingSaveRef.current = false;
      }
    };

    const keyboardIsVisible =
      typeof Keyboard.isVisible === 'function' && Keyboard.isVisible();
    if (!keyboardIsVisible) {
      void completeSave();
      return;
    }

    const subscription = Keyboard.addListener('keyboardDidHide', () => {
      subscription.remove();
      hideSubscriptionRef.current = null;
      void completeSave();
    });
    hideSubscriptionRef.current = subscription;
    Keyboard.dismiss();
  };

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.inputsContainer}>
        <View style={styles.inputContainer}>
          <Text variant={TextVariant.BodyLg} fontWeight={FontWeight.Medium}>
            {strings('address_book.name')}
          </Text>
          <TextField
            value={accountName ?? ''}
            onChangeText={onChangeName}
            inputProps={{
              testID: EditAccountNameSelectorIDs.ACCOUNT_NAME_INPUT,
            }}
            autoFocus
          />
        </View>
        <View style={styles.inputContainer}>
          <Text variant={TextVariant.BodyLg} fontWeight={FontWeight.Medium}>
            {strings('address_book.address')}
          </Text>
          {selectedAccount?.address ? (
            <TextField
              value=""
              isDisabled
              placeholder={formatAddress(selectedAccount?.address, 'mid')}
              autoFocus
              inputProps={{ testID: 'input' }}
            />
          ) : null}
        </View>
      </View>
      <View style={styles.buttonsContainer}>
        <Button
          variant={ButtonVariant.Secondary}
          size={ButtonSize.Lg}
          isFullWidth
          onPress={goBack}
          style={styles.cancelButton}
        >
          {strings('address_book.cancel')}
        </Button>
        <Button
          variant={ButtonVariant.Primary}
          size={ButtonSize.Lg}
          isFullWidth
          onPress={saveAccountName}
          style={
            !accountName?.length
              ? { ...styles.saveButton, ...styles.saveButtonDisabled }
              : styles.saveButton
          }
          isDisabled={!accountName?.length || accountName?.trim() === ''}
          testID={EditAccountNameSelectorIDs.EDIT_ACCOUNT_NAME_SAVE}
        >
          {strings('address_book.save')}
        </Button>
      </View>
    </SafeAreaView>
  );
};

export default EditAccountName;
