// Third party dependencies.
import React, {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Modal, Platform, useWindowDimensions } from 'react-native';
import { StackActions, useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../core/NavigationService/types';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Box,
  ButtonIconSize,
  FontWeight,
  IconName,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';

// External dependencies.
import BottomSheet, {
  BottomSheetRef,
} from '../../../component-library/components/BottomSheets/BottomSheet';
import MultichainAccountSelectorList from '../../../component-library/components-temp/MultichainAccounts/MultichainAccountSelectorList';
import { MultichainAddWalletActions } from '../../../component-library/components-temp/MultichainAccounts';
import Engine from '../../../core/Engine';
import { store } from '../../../store';
import { MetaMetricsEvents } from '../../../core/Analytics';
import { strings } from '../../../../locales/i18n';
import { useAccounts } from '../../hooks/useAccounts';
import { AccountListBottomSheetSelectorsIDs } from './AccountListBottomSheet.testIds';
import { CommonSelectorsIDs } from '../../../util/Common.testIds';
import { selectSelectedAccountGroup } from '../../../selectors/multichainAccounts/accountTreeController';
import { selectVisibleAccountGroupsByWallet } from '../../../selectors/multichainAccounts/manageAccounts';
import { selectInternalAccountsById } from '../../../selectors/accountsController';
import { AccountGroupObject } from '@metamask/account-tree-controller';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { createAccountGroupDetailsNavigationDetails } from '../MultichainAccounts/sheets/MultichainAccountActions/MultichainAccountActions';
import { navigateWithDetails } from '../../../util/navigation/navUtils';
import { isEvmAccountType } from '@metamask/keyring-api';

// Internal dependencies.
import {
  AccountSelectorProps,
  AccountSelectorScreens,
} from './AccountSelector.types';
import { useDispatch, useSelector } from 'react-redux';
import { setReloadAccounts } from '../../../actions/accounts';
import { RootState } from '../../../reducers';
import { useAnalytics } from '../../../components/hooks/useAnalytics/useAnalytics';
import { ManageAccountsViewedSource } from '../../../core/Analytics/events/accounts';
import {
  TraceName,
  TraceOperation,
  endTrace,
  trace,
} from '../../../util/trace';
import { getTraceTags } from '../../../util/sentry/tags';
import { useSyncSRPs } from '../../hooks/useSyncSRPs';
import Routes from '../../../constants/navigation/Routes';
import AccountListBalanceProviders from '../../hooks/AccountListBalanceProviders';
import ButtonIconGlass from '../../../component-library/components-temp/ButtonIconGlass';
import HeaderStandardGlass from '../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../selectors/featureFlagController/glassHeaders';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { setReopenAccountSelector } from '../../../hooks/prototypeProfileState';

const AccountSelector = ({ route }: AccountSelectorProps) => {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const dispatch = useDispatch();
  const navigation = useNavigation<AppNavigationProp>();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const sheetRef = useRef<BottomSheetRef>(null);
  const { trackEvent, createEventBuilder } = useAnalytics();
  const routeParams = useMemo(() => route?.params, [route?.params]);

  const {
    navigateToAddAccountActions,
    disableAddAccountButton,
    isEvmOnly,
    onSelectAccount: onSelectAccountFromRoute,
  } = routeParams || {};

  const reloadAccounts = useSelector(
    (state: RootState) => state.accounts.reloadAccounts,
  );
  const selectedAccountGroup = useSelector(selectSelectedAccountGroup);
  const accountSections = useSelector(selectVisibleAccountGroupsByWallet);
  const internalAccountsById = useSelector(selectInternalAccountsById);

  // Hide groups that have no EVM account. A group that also holds SOL stays,
  // because the row is the account, not the chain.
  const evmOnlyAccountSections = useMemo(() => {
    if (!isEvmOnly) {
      return undefined;
    }

    return accountSections
      .map((section) => ({
        ...section,
        data: section.data.filter((group) =>
          group.accounts.some((accountId) => {
            const account = internalAccountsById[accountId];
            return Boolean(account && isEvmAccountType(account.type));
          }),
        ),
      }))
      .filter((section) => section.data.length > 0);
  }, [accountSections, internalAccountsById, isEvmOnly]);

  // Stable array reference so the memoized list isn't re-rendered (and its
  // selectedIdSet / renderItem rebuilt) on every parent render.
  const selectedAccountGroups = useMemo(
    () => (selectedAccountGroup ? [selectedAccountGroup] : []),
    [selectedAccountGroup],
  );

  useSyncSRPs();

  // Memoize useAccounts parameters to prevent unnecessary recalculations
  const accountsParams = useMemo(
    () => ({
      isLoading: reloadAccounts,
      fetchENS: false,
    }),
    [reloadAccounts],
  );

  const { accounts } = useAccounts(accountsParams);
  const shouldRedirectToAddWallet =
    navigateToAddAccountActions ===
    AccountSelectorScreens.MultichainAddWalletActions;

  const [screen, setScreen] = useState<AccountSelectorScreens>(
    shouldRedirectToAddWallet
      ? AccountSelectorScreens.MultichainAddWalletActions
      : AccountSelectorScreens.AccountSelector,
  );
  const [keyboardAvoidingViewEnabled, setKeyboardAvoidingViewEnabled] =
    useState(false);

  useLayoutEffect(() => {
    if (shouldRedirectToAddWallet) {
      navigation.dispatch(StackActions.replace(Routes.SHEET.ADD_WALLET));
    }
  }, [navigation, shouldRedirectToAddWallet]);

  const isAccountSelector = useMemo(
    () => screen === AccountSelectorScreens.AccountSelector,
    [screen],
  );

  // The X, a swipe down, and a scrim tap all funnel here: the sheet animates
  // closed, then `onClose` navigates back. shouldNavigateBack stays off so the
  // pushed AddWallet / ManageAccounts / social screens aren't popped.
  const handleClose = useCallback(() => {
    sheetRef.current?.onCloseBottomSheet();
  }, []);

  // Unmount the sheet (and its scrim) once the close animation has finished,
  // so the overlay can't outlive the sheet while the route is popping.
  const [isSheetMounted, setIsSheetMounted] = useState(true);

  const handleSheetClosed = useCallback(() => {
    setIsSheetMounted(false);
    navigation.goBack();
  }, [navigation]);

  const closeSheetThen = useCallback((action: () => void) => {
    if (sheetRef.current) {
      sheetRef.current.onCloseBottomSheet(action);
    } else {
      action();
    }
  }, []);

  const handleManageAccountsPress = useCallback(() => {
    // TMCU-1969 prototype: flag so AccountsMenu reopens the selector on return.
    setReopenAccountSelector(true);
    closeSheetThen(() => {
      navigation.navigate(Routes.MANAGE_ACCOUNTS_VIEW, {
        source: ManageAccountsViewedSource.AccountList,
      });
    });
  }, [closeSheetThen, navigation]);

  const handleAccountMenuPress = useCallback(
    (accountGroup: AccountGroupObject) => {
      // TMCU-1969 prototype: flag so AccountsMenu reopens the selector on return.
      setReopenAccountSelector(true);
      closeSheetThen(() => {
        navigateWithDetails(
          { navigate: navigation.navigate },
          createAccountGroupDetailsNavigationDetails({ accountGroup }),
        );
      });
    },
    [closeSheetThen, navigation],
  );

  useEffect(() => {
    if (reloadAccounts) {
      dispatch(setReloadAccounts(false));
    }
  }, [dispatch, reloadAccounts]);

  // Tracing for the account list: start at layout flush, end after paint (the
  // `useEffect` below). The `useLayoutEffect` cleanup is a leak-safety fallback
  // that ends the span if the view unmounts before the passive effect runs;
  // `endTrace` is idempotent, so the normal path only records one span.
  useLayoutEffect(() => {
    if (!isAccountSelector) {
      return undefined;
    }
    trace({
      name: TraceName.ShowAccountList,
      op: TraceOperation.AccountUi,
      tags: getTraceTags(store.getState()),
    });
    return () => {
      endTrace({
        name: TraceName.ShowAccountList,
      });
    };
  }, [isAccountSelector]);

  useEffect(() => {
    if (!isAccountSelector) {
      return;
    }
    endTrace({
      name: TraceName.ShowAccountList,
    });
  }, [isAccountSelector]);

  const _onSelectMultichainAccount = useCallback(
    (accountGroup: AccountGroupObject) => {
      Engine.context.AccountTreeController.setSelectedAccountGroup(
        accountGroup.id,
      );
      onSelectAccountFromRoute?.(accountGroup);

      handleClose();

      trackEvent(
        createEventBuilder(MetaMetricsEvents.SWITCHED_ACCOUNT)
          .addProperties({
            source: 'Wallet Tab',
            number_of_accounts: accounts?.length,
          })
          .build(),
      );
    },
    [
      accounts?.length,
      trackEvent,
      createEventBuilder,
      handleClose,
      onSelectAccountFromRoute,
    ],
  );

  const handleBackToSelector = useCallback(() => {
    setScreen(AccountSelectorScreens.AccountSelector);
  }, []);

  const renderAccountSelector = useCallback(
    () => (
      <Fragment>
        {selectedAccountGroup ? (
          <Box className="flex-1">
            <AccountListBalanceProviders>
              <MultichainAccountSelectorList
                onSelectAccount={_onSelectMultichainAccount}
                selectedAccountGroups={selectedAccountGroups}
                accountSections={evmOnlyAccountSections}
                testID={AccountListBottomSheetSelectorsIDs.ACCOUNT_LIST_ID}
                setKeyboardAvoidingViewEnabled={setKeyboardAvoidingViewEnabled}
                showFooter={false}
                hideSearch
                hideBalance
                hideSectionHeaders
                onAccountMenuPress={handleAccountMenuPress}
                isLinkedAccount
              />
            </AccountListBalanceProviders>
          </Box>
        ) : null}
      </Fragment>
    ),
    [
      selectedAccountGroup,
      selectedAccountGroups,
      evmOnlyAccountSections,
      _onSelectMultichainAccount,
      setKeyboardAvoidingViewEnabled,
      handleAccountMenuPress,
    ],
  );

  const renderMultichainAddWalletActions = useCallback(
    () => <MultichainAddWalletActions onBack={handleBackToSelector} />,
    [handleBackToSelector],
  );

  const showAddWalletModal =
    screen === AccountSelectorScreens.MultichainAddWalletActions;

  if (shouldRedirectToAddWallet) {
    return null;
  }

  return (
    <>
      {isSheetMounted && (
        <BottomSheet
          ref={sheetRef}
          onClose={handleSheetClosed}
          shouldNavigateBack={false}
          keyboardAvoidingViewEnabled={keyboardAvoidingViewEnabled}
          // TMCU-1969 prototype: explicit 80% viewport height so the flex
          // containers in the list expand instead of collapsing to 0.
          style={{ height: Math.round(windowHeight * 0.8) }}
        >
          <HeaderStandardGlass
            isGlass={isGlassHeader}
            isFloating={false}
            startButtonIconProps={{
              iconName: IconName.Close,
              onPress: handleClose,
              testID: CommonSelectorsIDs.BACK_ARROW_BUTTON,
            }}
            endAccessory={
              <ButtonIconGlass
                isCapsule={isGlassHeader}
                iconName={IconName.Setting}
                size={ButtonIconSize.Md}
                onPress={handleManageAccountsPress}
                testID={
                  AccountListBottomSheetSelectorsIDs.MANAGE_ACCOUNTS_BUTTON
                }
                accessibilityLabel={strings(
                  'multichain_accounts.manage_accounts.title',
                )}
                accessibilityRole="button"
              />
            }
          />
          <Box className="px-4 py-3">
            <Text
              variant={TextVariant.HeadingMd}
              fontWeight={FontWeight.Medium}
              color={TextColor.TextDefault}
            >
              Select account
            </Text>
          </Box>
          {renderAccountSelector()}
        </BottomSheet>
      )}

      <Modal
        visible={showAddWalletModal}
        animationType="slide"
        onRequestClose={handleBackToSelector}
      >
        {showAddWalletModal ? (
          <Box
            className="flex-1 bg-default"
            style={{
              paddingTop: insets.top,
              paddingBottom: insets.bottom,
            }}
          >
            <HeaderStandardGlass
              isGlass={isGlassHeader}
              isFloating={false}
              title={strings('multichain_accounts.add_wallet')}
              onBack={handleBackToSelector}
              backButtonProps={{
                testID: CommonSelectorsIDs.BACK_ARROW_BUTTON,
              }}
            />
            {renderMultichainAddWalletActions()}
          </Box>
        ) : null}
      </Modal>
    </>
  );
};

export default React.memo(AccountSelector);
