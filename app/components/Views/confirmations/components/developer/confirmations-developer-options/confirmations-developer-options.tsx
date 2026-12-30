import React, { useCallback } from 'react';
import { useStyles } from '../../../../../../component-library/hooks';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import styleSheet from '../../../../Settings/DeveloperOptions/DeveloperOptions.styles';
import { Hex } from '@metamask/byte-utils';
import {
  Box,
  Text,
  TextVariant,
  TextColor,
  Text as DSText,
  TextColor as DSTextColor,
  TextVariant as DSTextVariant,
} from '@metamask/design-system-react-native';
import { useTheme } from '@react-navigation/native';
import { addTransactionBatch } from '../../../../../../util/transaction-controller';
import { useSelector, useDispatch } from 'react-redux';
import { StyleSheet, Switch, View } from 'react-native';
import { ORIGIN_METAMASK } from '@metamask/controller-utils';
import { v1 as random } from 'uuid';
import Engine from '../../../../../../core/Engine';
import { ApprovalTypes } from '../../../../../../core/RPCMethods/RPCMethodMiddleware';
import Routes from '../../../../../../constants/navigation/Routes';
import { ConfirmationLoader } from '../../confirm/confirm-component';
import { CHAIN_IDS, TransactionType } from '@metamask/transaction-controller';
import { selectDefaultEndpointByChainId } from '../../../../../../selectors/networkController';
import { generateTransferData } from '../../../../../../util/transactions';
import { useConfirmNavigation } from '../../../hooks/useConfirmNavigation';
import { selectSelectedInternalAccountAddress } from '../../../../../../selectors/accountsController';
import { RootState } from '../../../../../../reducers';
import { ConfirmationsDeveloperOptionsTestIds } from './confirmations-developer-options.testIds';
import {
  selectMoneyAccountDepositEnabledFlag,
  selectMoneyAccountWithdrawEnabledFlag,
} from '../../../../../../selectors/featureFlagController/moneyAccount';
import { usePerpsWithdrawConfirmation } from '../../../../../../components/UI/Perps/hooks/usePerpsWithdrawConfirmation';
import { usePerpsTrading } from '../../../../../UI/Perps/hooks/usePerpsTrading';
import { useMoneyAccountDeposit } from '../../../../../UI/Money/hooks/useMoneyAccount';
import Logger from '../../../../../../util/Logger';
import { selectMmPayDebugEnabled } from '../../../../../../reducers/experimentalSettings/selectors';
import { setMmPayDebugEnabled } from '../../../../../../actions/experimental';
import { isRc, isTestEnvironment } from '../../../../../../util/test/utils';
import { DeveloperButton } from '../developer-button';
import { NonEvmTargetOption } from '../non-evm-target';

const POLYGON_USDCE_ADDRESS =
  '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174' as Hex;

// Update as needed.
const PROXY_ADDRESS = '0x13032833b30f3388208cda38971fdc839936b042' as Hex;

const localStyles = StyleSheet.create({
  toggleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
});

export function ConfirmationsDeveloperOptions() {
  const isMoneyAccountDepositEnabled = useSelector(
    selectMoneyAccountDepositEnabledFlag,
  );
  const isMoneyAccountWithdrawEnabled = useSelector(
    selectMoneyAccountWithdrawEnabledFlag,
  );
  const isMmPayDebugEnabled = useSelector(selectMmPayDebugEnabled);
  const dispatch = useDispatch();

  const showMmPayDebugToggle = isRc || isTestEnvironment;
  const theme = useTheme();
  const { styles } = useStyles(styleSheet, { theme });

  return (
    <>
      <Text
        color={TextColor.TextDefault}
        variant={TextVariant.HeadingLg}
        style={styles.heading}
      >
        Confirmations
      </Text>
      <Box className="mt-4 gap-2">
        {isMoneyAccountDepositEnabled && (
          <>
            <ConfirmMembership />
            <ConfirmMembershipTrial />
            <MembershipSubscription />
            <MoneyAccountDeposit />
          </>
        )}
        {isMoneyAccountWithdrawEnabled && <MoneyAccountWithdraw />}
        <NonEvmTargetOption />
        <PerpsDeposit />
        <PerpsWithdraw />
        <PredictClaim />
        <PredictDeposit />
        <PredictWithdraw />
      </Box>
      {showMmPayDebugToggle && (
        <MmPayDebugToggle
          value={isMmPayDebugEnabled}
          onValueChange={(value: boolean) =>
            dispatch(setMmPayDebugEnabled(value))
          }
        />
      )}
    </>
  );
}

function usePerpsDepositConfirmation() {
  const { depositWithConfirmation: controllerDeposit } = usePerpsTrading();
  const { navigateToConfirmation } = useConfirmNavigation();

  const depositWithConfirmation = useCallback(
    async ({
      forceBottomSheet = false,
      bottomSheetHeightPercentage,
    }: {
      forceBottomSheet?: boolean;
      bottomSheetHeightPercentage?: number;
    } = {}) => {
      navigateToConfirmation({
        stack: Routes.PERPS.ROOT,
        forceBottomSheet,
        bottomSheetHeightPercentage,
      });

      try {
        await controllerDeposit();
      } catch (error) {
        Logger.error(
          error as Error,
          'usePerpsDepositConfirmation: deposit initiation failed',
        );
      }
    },
    [controllerDeposit, navigateToConfirmation],
  );

  return { depositWithConfirmation };
}

function PerpsDeposit() {
  const { depositWithConfirmation } = usePerpsDepositConfirmation();

  const handleDeposit = useCallback(() => {
    depositWithConfirmation().catch(logError('Perps deposit'));
  }, [depositWithConfirmation]);

  const handleDepositBottomSheet = useCallback(() => {
    depositWithConfirmation({ forceBottomSheet: true }).catch(
      logError('Perps deposit'),
    );
  }, [depositWithConfirmation]);

  return (
    <>
      <DeveloperButton
        label="Perps Deposit"
        onPress={handleDeposit}
        testID={ConfirmationsDeveloperOptionsTestIds.PERPS_DEPOSIT_BUTTON}
      />
      <DeveloperButton
        label="Perps Deposit (Bottom Sheet)"
        onPress={handleDepositBottomSheet}
        testID={
          ConfirmationsDeveloperOptionsTestIds.PERPS_DEPOSIT_BOTTOM_SHEET_BUTTON
        }
      />
    </>
  );
}

function PerpsWithdraw() {
  const { withdrawWithConfirmation } = usePerpsWithdrawConfirmation();

  const handleWithdraw = useCallback(() => {
    withdrawWithConfirmation().catch(logError('Perps withdraw'));
  }, [withdrawWithConfirmation]);

  return (
    <DeveloperButton
      label="Perps Withdraw"
      onPress={handleWithdraw}
      testID={ConfirmationsDeveloperOptionsTestIds.PERPS_WITHDRAW_BUTTON}
    />
  );
}

function PredictWithdraw() {
  const { addTransactionBatchAndNavigate } = useAddTransactionBatch();

  const handleWithdraw = useCallback(() => {
    addTransactionBatchAndNavigate({
      loader: ConfirmationLoader.CustomAmount,
      transactionType: TransactionType.predictWithdraw,
    }).catch(logError('Predict withdraw'));
  }, [addTransactionBatchAndNavigate]);

  return <DeveloperButton label="Predict Withdraw" onPress={handleWithdraw} />;
}

function PredictClaim() {
  const { addTransactionBatchAndNavigate } = useAddTransactionBatch();

  const handleClaim = useCallback(() => {
    addTransactionBatchAndNavigate({
      headerShown: false,
      transactionType: TransactionType.predictClaim,
      loader: ConfirmationLoader.PredictClaim,
    }).catch(logError('Predict claim'));
  }, [addTransactionBatchAndNavigate]);

  return <DeveloperButton label="Predict Claim" onPress={handleClaim} />;
}

function PredictDeposit() {
  const { addTransactionBatchAndNavigate } = useAddTransactionBatch();

  const handleDeposit = useCallback(() => {
    addTransactionBatchAndNavigate({
      loader: ConfirmationLoader.CustomAmount,
      transactionType: TransactionType.predictDeposit,
    }).catch(logError('Predict deposit'));
  }, [addTransactionBatchAndNavigate]);

  return <DeveloperButton label="Predict Deposit" onPress={handleDeposit} />;
}

function MoneyAccountDeposit() {
  const { initiateDeposit } = useMoneyAccountDeposit();

  const handleDeposit = useCallback(() => {
    initiateDeposit().catch((error) => {
      Logger.error(error as Error, 'Developer Options: Money deposit failed');
    });
  }, [initiateDeposit]);

  const handleDepositBottomSheet = useCallback(() => {
    initiateDeposit({ forceBottomSheet: true }).catch((error) => {
      Logger.error(error as Error, 'Developer Options: Money deposit failed');
    });
  }, [initiateDeposit]);

  const handleDepositFiveDollars = useCallback(() => {
    initiateDeposit({ forceBottomSheet: true, amount: '5' }).catch((error) => {
      Logger.error(error as Error, 'Developer Options: Money deposit failed');
    });
  }, [initiateDeposit]);

  return (
    <>
      <DeveloperButton
        label="Money Account Deposit"
        onPress={handleDeposit}
        testID={
          ConfirmationsDeveloperOptionsTestIds.MONEY_ACCOUNT_DEPOSIT_BUTTON
        }
      />
      <DeveloperButton
        label="Money Account Deposit (Bottom Sheet)"
        onPress={handleDepositBottomSheet}
        testID={
          ConfirmationsDeveloperOptionsTestIds.MONEY_ACCOUNT_DEPOSIT_BOTTOM_SHEET_BUTTON
        }
      />
      <DeveloperButton
        label="Money Account Deposit (Prefilled)"
        onPress={handleDepositFiveDollars}
        testID={
          ConfirmationsDeveloperOptionsTestIds.MONEY_ACCOUNT_DEPOSIT_FIVE_DOLLARS_BUTTON
        }
      />
    </>
  );
}

function MembershipSubscription() {
  const { initiateDeposit } = useMoneyAccountDeposit();

  const handleMembershipSubscription = useCallback(() => {
    initiateDeposit({
      forceBottomSheet: true,
      amount: '1',
      transactionType: TransactionType.membershipSubscription,
    }).catch((error) => {
      Logger.error(
        error as Error,
        'Developer Options: Membership subscription failed',
      );
    });
  }, [initiateDeposit]);

  return (
    <DeveloperButton
      label="Membership Subscription"
      onPress={handleMembershipSubscription}
      testID={
        ConfirmationsDeveloperOptionsTestIds.MONEY_ACCOUNT_MEMBERSHIP_TOP_UP_BUTTON
      }
    />
  );
}

function ConfirmMembership() {
  const handleConfirmMembership = useCallback(() => {
    Engine.context.ApprovalController.add({
      id: random(),
      origin: ORIGIN_METAMASK,
      type: ApprovalTypes.CONFIRM_MEMBERSHIP,
      requestData: {
        monthlyAmount: '4.99',
        totalAmount: '49.99',
        renewDate: 'Nov 5, 2026',
      },
    })
      .then(() => {
        Logger.log('Developer Options: Confirm membership approved');
      })
      .catch((error) => {
        Logger.log(
          error as Error,
          'Developer Options: Confirm membership rejected',
        );
      });
  }, []);

  return (
    <DeveloperButton
      label="Confirm Membership"
      onPress={handleConfirmMembership}
      testID={ConfirmationsDeveloperOptionsTestIds.CONFIRM_MEMBERSHIP_BUTTON}
    />
  );
}

function ConfirmMembershipTrial() {
  const handleConfirmMembershipTrial = useCallback(() => {
    Engine.context.ApprovalController.add({
      id: random(),
      origin: ORIGIN_METAMASK,
      type: ApprovalTypes.CONFIRM_MEMBERSHIP,
      requestData: {
        monthlyAmount: '4.99',
        totalAmount: '49.99',
        renewDate: 'Nov 5, 2026',
        isTrial: true,
        billedOn: '05.10.2026',
      },
    })
      .then(() => {
        Logger.log('Developer Options: Confirm membership (trial) approved');
      })
      .catch((error) => {
        Logger.log(
          error as Error,
          'Developer Options: Confirm membership (trial) rejected',
        );
      });
  }, []);

  return (
    <DeveloperButton
      label="Confirm Membership (Trial)"
      onPress={handleConfirmMembershipTrial}
      testID={
        ConfirmationsDeveloperOptionsTestIds.CONFIRM_MEMBERSHIP_TRIAL_BUTTON
      }
    />
  );
}

function MoneyAccountWithdraw() {
  const { addTransactionBatchAndNavigate } = useAddTransactionBatch();

  const handleWithdraw = useCallback(() => {
    addTransactionBatchAndNavigate({
      loader: ConfirmationLoader.CustomAmount,
      transactionType: TransactionType.moneyAccountWithdraw,
    }).catch(logError('Money Account withdraw'));
  }, [addTransactionBatchAndNavigate]);

  return (
    <DeveloperButton
      label="Money Account Withdraw"
      onPress={handleWithdraw}
      testID={
        ConfirmationsDeveloperOptionsTestIds.MONEY_ACCOUNT_WITHDRAW_BUTTON
      }
    />
  );
}

function useAddTransactionBatch() {
  const selectedAccount = useSelector(selectSelectedInternalAccountAddress);
  const { navigateToConfirmation } = useConfirmNavigation();

  const { networkClientId } =
    useSelector((state: RootState) =>
      selectDefaultEndpointByChainId(state, CHAIN_IDS.POLYGON),
    ) ?? {};

  const transferData = generateTransferData('transfer', {
    toAddress: PROXY_ADDRESS,
    amount: '0xF4240',
  }) as Hex;

  const addTransactionBatchAndNavigate = useCallback(
    async ({
      headerShown,
      loader,
      transactionType,
    }: {
      headerShown?: boolean;
      loader?: ConfirmationLoader;
      transactionType: TransactionType;
    }) => {
      navigateToConfirmation({
        headerShown,
        loader,
        stack: Routes.PREDICT.ROOT,
      });

      const overwriteUpgrade =
        transactionType === TransactionType.predictDeposit ||
        transactionType === TransactionType.predictDepositAndOrder ||
        transactionType === TransactionType.predictClaim ||
        transactionType === TransactionType.predictWithdraw;

      addTransactionBatch({
        from: selectedAccount as Hex,
        origin: ORIGIN_METAMASK,
        networkClientId,
        disableHook: true,
        disableSequential: true,
        ...(overwriteUpgrade ? { overwriteUpgrade: true } : {}),
        transactions: [
          {
            params: {
              to: PROXY_ADDRESS,
              data: '0x',
              value: '0x1',
            },
          },
          {
            params: {
              to: POLYGON_USDCE_ADDRESS,
              data: transferData,
            },
            type: transactionType,
          },
        ],
      }).catch((e) => {
        console.error('Predict transaction error', e);
      });
    },
    [navigateToConfirmation, networkClientId, selectedAccount, transferData],
  );

  return {
    addTransactionBatchAndNavigate,
  };
}

function MmPayDebugToggle({
  value,
  onValueChange,
}: {
  value: boolean;
  onValueChange: (value: boolean) => void;
}) {
  const navigationTheme = useTheme();
  const { styles } = useStyles(styleSheet, { theme: navigationTheme });

  return (
    <>
      <View style={styles.heading}>
        <View style={localStyles.toggleRow}>
          <DSText
            color={DSTextColor.TextDefault}
            variant={DSTextVariant.HeadingLg}
          >
            {'MMPay Debug Modal'}
          </DSText>
          <Switch
            value={value}
            onValueChange={onValueChange}
            testID="mm-pay-debug-toggle"
            trackColor={{
              true: navigationTheme.colors.primary,
              false: navigationTheme.colors.border,
            }}
            thumbColor={navigationTheme.colors.card}
            ios_backgroundColor={navigationTheme.colors.border}
          />
        </View>
      </View>
      <DSText
        color={DSTextColor.TextAlternative}
        variant={DSTextVariant.BodyMd}
        style={styles.desc}
      >
        {'Show a debug button on MMPay confirmations (dev/RC)'}
      </DSText>
    </>
  );
}

function logError(action: string) {
  return (error: unknown) =>
    Logger.error(error as Error, `Developer Options: ${action} failed`);
}
