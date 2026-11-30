import React, { useEffect, useRef, useState } from 'react';
import { View, TextInput } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  Label,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import Engine from '../../../../../core/Engine';
import { connect, useSelector } from 'react-redux';
import { KeyboardAwareScrollView } from 'react-native-keyboard-aware-scroll-view';
import { strings } from '../../../../../../locales/i18n';
import {
  areAddressesEqual,
  toChecksumAddress,
} from '../../../../../util/address';
import ActionSheet from '@metamask/react-native-actionsheet';
import { useTheme } from '../../../../../util/theme';
import {
  CONTACT_ALREADY_SAVED,
  SYMBOL_ERROR,
} from '../../../../../constants/error';
import Routes from '../../../../../constants/navigation/Routes';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { createQRScannerNavDetails } from '../../../QRTabSwitcher';
import {
  selectEvmChainId,
  selectNetworkConfigurations,
} from '../../../../../selectors/networkController';
import { AddContactViewSelectorsIDs } from '../AddContactView.testIds';
import { CommonSelectorsIDs } from '../../../../../util/Common.testIds';
import { selectInternalAccounts } from '../../../../../selectors/accountsController';
import { selectAddressBook } from '../../../../../selectors/addressBookController';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import type { AddressBookControllerState } from '@metamask/address-book-controller';
import type { InternalAccount } from '@metamask/keyring-internal-api';
import type {
  MultichainNetworkConfiguration,
  SupportedCaipChainId,
} from '@metamask/multichain-network-controller';
import type { Hex } from '@metamask/utils';
import type {
  NavigationProp,
  ParamListBase,
  RouteProp,
} from '@react-navigation/native';
import type { RootState } from '../../../../../reducers';
import type { RootStackParamList } from '../../../../../core/NavigationService/types';
import type { BottomSheetRef } from '../../../../../component-library/components/BottomSheets/BottomSheet';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import NetworkListBottomSheet from '../../../AddAsset/components/NetworkListBottomSheet/NetworkListBottomSheet';
import { ContactNetworkSelector } from './ContactNetworkSelector';
import { ContactFormFields } from './ContactFormFields';
import {
  useContactValidation,
  type ValidationResult,
} from './useContactValidation';
import HeaderStandardGlass from '../../../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';

const ADD = 'add';
const EDIT = 'edit';

type ContactMode = typeof ADD | typeof EDIT;
type AddressBook = AddressBookControllerState['addressBook'];
type NetworkConfigurations = Record<string, MultichainNetworkConfiguration>;
const isHexChainId = (value: string): value is Hex =>
  /^0x[0-9a-f]+$/iu.test(value);

interface ContactFormState {
  name: string | null;
  address: string | null;
  originalContactChainId: Hex | '';
  contactChainId: Hex | '';
  addressError: ValidationResult['addressError'] | null;
  toEnsName: ValidationResult['toEnsName'] | null;
  toEnsAddress: ValidationResult['toEnsAddress'] | null;
  addressReady: boolean;
  errorContinue?: ValidationResult['errorContinue'];
  mode: ContactMode;
  memo: string | null;
  editable: boolean;
  openNetworkSelector: boolean;
}

interface ContactFormStateProps {
  internalAccounts: InternalAccount[];
  addressBook: AddressBook;
  networkConfigurations: NetworkConfigurations;
  chainId: Hex;
}

interface ContactFormOwnProps {
  navigation: Pick<NavigationProp<ParamListBase>, 'navigate'> & {
    pop: () => void;
  };
  route: Pick<RouteProp<RootStackParamList, 'ContactForm'>, 'params'>;
}

type ContactFormProps = ContactFormOwnProps & ContactFormStateProps;

const getNetworkConfiguration = (
  networkConfigurations: NetworkConfigurations,
  chainId: string,
): MultichainNetworkConfiguration | undefined => {
  if (!chainId) return undefined;

  return (
    networkConfigurations[chainId] ||
    (/^\d+$/.test(chainId)
      ? networkConfigurations[`0x${Number(chainId).toString(16)}`]
      : undefined)
  );
};

const createInitialState = ({
  address,
  addressBook,
  chainId,
  internalAccounts,
  mode,
}: {
  address: string;
  addressBook: AddressBook;
  chainId: Hex;
  internalAccounts: InternalAccount[];
  mode: ContactMode;
}): ContactFormState => {
  const initialState: ContactFormState = {
    name: null,
    address: null,
    originalContactChainId: '',
    contactChainId: '',
    addressError: null,
    toEnsName: null,
    toEnsAddress: null,
    addressReady: false,
    mode,
    memo: null,
    editable: true,
    openNetworkSelector: false,
  };

  if (mode !== EDIT) {
    return initialState;
  }

  const savedContact = Object.entries(addressBook)
    .filter(([addressBookChainId]) => addressBookChainId !== '*')
    .flatMap(([, addressDictionary]) => Object.values(addressDictionary))
    .find((contact) => contact.address === address);
  const internalAccount = address
    ? internalAccounts.find((account) =>
        areAddressesEqual(account.address, address),
      )
    : undefined;
  const contact = savedContact ?? internalAccount;
  const savedContactChainId =
    contact && 'chainId' in contact ? contact.chainId : chainId;

  return {
    ...initialState,
    address,
    name:
      contact && 'name' in contact && typeof contact.name === 'string'
        ? contact.name
        : '',
    memo: contact && 'memo' in contact ? (contact.memo ?? '') : '',
    contactChainId: savedContactChainId,
    originalContactChainId: savedContactChainId,
    addressReady: true,
    editable: false,
  };
};

/**
 * View that contains app information
 */
const ContactForm = ({
  navigation,
  internalAccounts,
  addressBook,
  networkConfigurations,
  chainId,
  route,
}: ContactFormProps) => {
  const { bottom: bottomInset } = useSafeAreaInsets();
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const { themeAppearance = 'light' } = useTheme();
  const tw = useTailwind();
  const [state, setState] = useState<ContactFormState>(() =>
    createInitialState({
      address: route.params?.address ?? '',
      addressBook,
      chainId,
      internalAccounts,
      mode: route.params?.mode ?? ADD,
    }),
  );
  const stateRef = useRef(state);
  const actionSheet = useRef<typeof ActionSheet>(null);
  const addressInput = useRef<TextInput>(null);
  const memoInput = useRef<TextInput>(null);
  const sheetRef = useRef<BottomSheetRef>(null);
  const contactAddressToRemove = useRef<string | null>(null);

  const updateState = (updates: Partial<ContactFormState>) => {
    setState((currentState) => ({ ...currentState, ...updates }));
  };

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const onEdit = () => {
    updateState({ editable: true });
  };

  const onCancel = () => {
    updateState({ editable: false });
  };

  const onDelete = () => {
    contactAddressToRemove.current = state.address;
    actionSheet.current?.show();
  };

  const onChangeName = (name: string) => {
    updateState({ name });
  };

  const scheduleAddressValidation = useContactValidation({
    addressBook,
    chainId,
    contactChainId: state.contactChainId,
    internalAccounts,
    onResult: (
      { addressError, toEnsName, addressReady, toEnsAddress, errorContinue },
      validatedAddress,
    ) => {
      if (stateRef.current.address !== validatedAddress) {
        return;
      }
      updateState({
        addressError,
        toEnsName,
        addressReady,
        toEnsAddress,
        errorContinue,
      });
    },
  });

  const onChangeAddress = (address: string) => {
    updateState({
      address,
      toEnsName: null,
      toEnsAddress: null,
      addressError: null,
      addressReady: false,
    });

    scheduleAddressValidation(address);
  };

  const onChangeMemo = (memo: string) => {
    updateState({ memo });
  };

  const saveContact = () => {
    const {
      name,
      address,
      memo,
      toEnsAddress,
      contactChainId,
      originalContactChainId,
    } = state;
    const { AddressBookController } = Engine.context;

    const wasChainIdChanged = contactChainId !== originalContactChainId;

    if (!name || !address) return;

    if (wasChainIdChanged && originalContactChainId) {
      AddressBookController.delete(
        originalContactChainId,
        toChecksumAddress(address),
      );
    }

    const setAddressBookContact = AddressBookController.set.bind(
      AddressBookController,
    ) as (
      contactAddress: string,
      contactName: string,
      contactChainId: Hex,
      contactMemo: string | null,
    ) => void;
    setAddressBookContact(
      toChecksumAddress(toEnsAddress || address),
      name,
      contactChainId || chainId,
      memo,
    );
    navigation.pop();
  };

  const deleteContact = () => {
    const { AddressBookController } = Engine.context;
    const { originalContactChainId } = state;
    const addressToRemove = contactAddressToRemove.current;

    if (!addressToRemove) {
      return;
    }

    if (!originalContactChainId) {
      return;
    }

    AddressBookController.delete(originalContactChainId, addressToRemove);
    route.params?.onDelete?.();
    navigation.pop();
  };

  const onScan = () => {
    navigation.navigate(
      ...createQRScannerNavDetails({
        onScanSuccess: (meta) => {
          if (meta.target_address) {
            onChangeAddress(meta.target_address);
          }
        },
        origin: Routes.SETTINGS.CONTACT_FORM,
      }),
    );
  };

  const setSelectedNetwork = (selectedChainId: SupportedCaipChainId | Hex) => {
    if (isHexChainId(selectedChainId)) {
      updateState({ contactChainId: selectedChainId });
    }
  };

  const setOpenNetworkSelector = (openNetworkSelector: boolean) => {
    updateState({ openNetworkSelector });
  };

  const renderErrorMessage = (addressError: string): string => {
    let errorMessage = addressError;

    if (addressError === CONTACT_ALREADY_SAVED) {
      errorMessage = strings('address_book.address_already_saved');
    }
    if (addressError === SYMBOL_ERROR) {
      errorMessage = `${
        strings('transaction.tokenContractAddressWarning_1') +
        strings('transaction.tokenContractAddressWarning_2') +
        strings('transaction.tokenContractAddressWarning_3')
      }`;
    }

    return errorMessage;
  };

  const onErrorContinue = () => {
    updateState({ addressError: null });
  };

  const {
    address,
    addressError,
    toEnsName,
    name,
    mode,
    addressReady,
    memo,
    editable,
    toEnsAddress,
    errorContinue,
    contactChainId,
  } = state;

  const contactNetworkConfiguration = getNetworkConfiguration(
    networkConfigurations,
    contactChainId,
  );
  const currentNetworkConfiguration = getNetworkConfiguration(
    networkConfigurations,
    chainId,
  );
  const networkName =
    contactNetworkConfiguration?.name ||
    (contactChainId
      ? strings('address_book.custom')
      : currentNetworkConfiguration?.name || '');
  const isAddMode = editable && mode === ADD;
  const headerTitle = strings(
    `address_book.${route.params?.mode ?? ADD}_contact_title`,
  );

  return (
    <View
      style={tw.style('flex-1 bg-default')}
      testID={AddContactViewSelectorsIDs.CONTAINER}
    >
      <HeaderStandardGlass
        isGlass={isGlassHeader}
        isFloating={false}
        includesTopInset
        title={headerTitle}
        onBack={() => navigation.pop()}
        backButtonProps={{
          testID: CommonSelectorsIDs.EDIT_CONTACT_BACK_BUTTON,
        }}
      />
      <KeyboardAwareScrollView
        contentContainerStyle={[
          tw.style('px-4'),
          { paddingBottom: bottomInset },
        ]}
        style={tw.style('flex-1')}
      >
        <Box twClassName="flex-1 gap-4 py-3">
          <ContactFormFields
            address={address}
            addressError={
              addressError ? renderErrorMessage(addressError) : null
            }
            addressInputRef={addressInput}
            editable={editable}
            errorContinue={!!errorContinue}
            isAddMode={isAddMode}
            memo={memo}
            memoInputRef={memoInput}
            name={name}
            onChangeAddress={onChangeAddress}
            onChangeMemo={onChangeMemo}
            onChangeName={onChangeName}
            onErrorContinue={onErrorContinue}
            onScan={onScan}
            themeAppearance={themeAppearance}
            toEnsAddress={toEnsAddress}
            toEnsName={toEnsName}
          />

          <Box twClassName="gap-2">
            <Label>{strings('address_book.network')}</Label>
            <ContactNetworkSelector
              chainId={contactChainId || chainId}
              editable={editable}
              networkName={networkName}
              onOpen={() => setOpenNetworkSelector(true)}
            />
          </Box>
        </Box>

        {mode === EDIT && !editable ? (
          <Box twClassName="py-3">
            <Button
              variant={ButtonVariant.Primary}
              size={ButtonSize.Lg}
              isFullWidth
              onPress={onEdit}
              testID={AddContactViewSelectorsIDs.EDIT_BUTTON}
            >
              {strings('address_book.edit')}
            </Button>
          </Box>
        ) : (
          <Box twClassName="gap-2 py-3">
            <Button
              variant={ButtonVariant.Primary}
              size={ButtonSize.Lg}
              isFullWidth
              isDisabled={!addressReady || !name || !!addressError}
              onPress={saveContact}
              testID={AddContactViewSelectorsIDs.ADD_BUTTON}
            >
              {strings(
                mode === ADD ? 'address_book.add_contact' : 'address_book.save',
              )}
            </Button>
            {mode === EDIT ? (
              <>
                <Button
                  variant={ButtonVariant.Secondary}
                  size={ButtonSize.Lg}
                  isFullWidth
                  onPress={onCancel}
                  testID={AddContactViewSelectorsIDs.CANCEL_BUTTON}
                >
                  {strings('address_book.cancel')}
                </Button>
                <Button
                  variant={ButtonVariant.Tertiary}
                  size={ButtonSize.Lg}
                  isFullWidth
                  isDanger
                  onPress={onDelete}
                  testID={AddContactViewSelectorsIDs.DELETE_BUTTON}
                >
                  {strings('address_book.delete')}
                </Button>
              </>
            ) : null}
          </Box>
        )}
        <ActionSheet
          ref={actionSheet}
          title={strings('address_book.delete_contact')}
          options={[
            strings('address_book.delete'),
            strings('address_book.cancel'),
          ]}
          cancelButtonIndex={1}
          destructiveButtonIndex={0}
          // eslint-disable-next-line react/jsx-no-bind
          onPress={(index: number) => (index === 0 ? deleteContact() : null)}
          theme={themeAppearance}
        />
      </KeyboardAwareScrollView>
      {state.openNetworkSelector ? (
        <NetworkListBottomSheet
          selectedNetwork={state.contactChainId || null}
          setSelectedNetwork={setSelectedNetwork}
          setOpenNetworkSelector={setOpenNetworkSelector}
          sheetRef={sheetRef}
        />
      ) : null}
    </View>
  );
};

const mapStateToProps = (state: RootState): ContactFormStateProps => ({
  addressBook: selectAddressBook(state),
  internalAccounts: selectInternalAccounts(state),
  chainId: selectEvmChainId(state),
  networkConfigurations: selectNetworkConfigurations(state),
});

export default connect(mapStateToProps)(ContactForm);
