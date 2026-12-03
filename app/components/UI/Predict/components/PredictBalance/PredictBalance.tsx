import {
  Box,
  BoxFlexDirection,
  BoxJustifyContent,
  FontFamily,
  SensitiveText,
  SensitiveTextLength,
  Spinner,
  Text,
  TextVariant,
  TitleHub,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import images from 'images/image-icons';
import React, { useCallback, useEffect, useMemo } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { useQueryClient } from '@tanstack/react-query';
import { useSelector } from 'react-redux';
import { predictQueries } from '../../queries';
import { strings } from '../../../../../../locales/i18n';
import { TextVariant as ComponentTextVariant } from '../../../../../component-library/components/Texts/Text/Text.types';
import { selectPrivacyMode } from '../../../../../selectors/preferencesController';
import { AvatarSize } from '../../../../../component-library/components/Avatars/Avatar';
import AvatarToken from '../../../../../component-library/components/Avatars/Avatar/variants/AvatarToken';
import Badge, {
  BadgeVariant,
} from '../../../../../component-library/components/Badges/Badge';
import BadgeWrapper, {
  BadgePosition,
} from '../../../../../component-library/components/Badges/BadgeWrapper';
import Button, {
  ButtonSize,
  ButtonVariants,
} from '../../../../../component-library/components/Buttons/Button';
import Icon, {
  IconColor,
  IconName,
  IconSize,
} from '../../../../../component-library/components/Icons/Icon';
import { Skeleton } from '../../../../../component-library/components-temp/Skeleton';
import { USDC_SYMBOL, USDC_TOKEN_ICON_URL } from '@metamask/perps-controller';
import { usePredictBalance } from '../../hooks/usePredictBalance';
import { usePredictDeposit } from '../../hooks/usePredictDeposit';
import { formatPrice } from '../../utils/format';
import { usePredictActionGuard } from '../../hooks/usePredictActionGuard';
import { usePredictWithdraw } from '../../hooks/usePredictWithdraw';
import { usePredictAccountState } from '../../hooks/usePredictAccountState';
import { PredictEventValues } from '../../constants/eventNames';
import { selectMetaMaskPayFlags } from '../../../../../selectors/featureFlagController/confirmations';
import { PREDICT_BALANCE_TEST_IDS } from './PredictBalance.testIds';
import { selectPredictPortfolioEnabledFlag } from '../../selectors/featureFlags';
import Routes from '../../../../../constants/navigation/Routes';

interface PredictBalanceProps {
  onLayout?: (height: number) => void;
  onDepositWalletWithdrawPress?: () => void;
}

const PredictBalance: React.FC<PredictBalanceProps> = ({
  onLayout,
  onDepositWalletWithdrawPress,
}) => {
  const tw = useTailwind();
  const privacyMode = useSelector(selectPrivacyMode);
  const { enableDepositWalletWithdraw } = useSelector(selectMetaMaskPayFlags);
  const predictPortfolioEnabled = useSelector(
    selectPredictPortfolioEnabledFlag,
  );

  const navigation = useNavigation<AppNavigationProp>();

  const queryClient = useQueryClient();
  const {
    data: balanceData,
    isLoading,
    isError,
    isFetching,
    refetch,
  } = usePredictBalance();
  const balance = balanceData ?? 0;
  // Only treat the fetch failure as fatal when there is no cached balance to
  // show — rendering a stale balance beats rendering an error (or a fake $0).
  const hasBalanceLoadError = isError && balanceData === undefined;
  const { deposit, isDepositPending } = usePredictDeposit();
  const { withdraw } = usePredictWithdraw();
  const { executeGuardedAction } = usePredictActionGuard({
    navigation,
  });

  const isAddingFunds = isDepositPending;
  const hasBalance = balance > 0;
  const { data: accountState } = usePredictAccountState({
    enabled: hasBalance,
  });
  const walletType = accountState?.walletType;
  const isWithdrawDisabled = hasBalance && !walletType;
  const actionButtonStyle = tw.style(
    'flex-1',
    predictPortfolioEnabled && 'h-12 items-center justify-center px-2',
  );
  const actionButtonSize = predictPortfolioEnabled ? ButtonSize.Lg : undefined;
  const actionButtonLabelTextVariant = predictPortfolioEnabled
    ? ComponentTextVariant.BodySMMedium
    : undefined;

  const amountEndAccessory = useMemo(
    () => (
      <BadgeWrapper
        badgePosition={BadgePosition.BottomRight}
        badgeElement={
          <Badge
            variant={BadgeVariant.Network}
            imageSource={images.POL}
            style={tw.style('border-background-muted')}
            name="Polygon"
          />
        }
        style={tw.style('self-end')}
      >
        <AvatarToken
          name={USDC_SYMBOL}
          imageSource={{ uri: USDC_TOKEN_ICON_URL }}
          size={AvatarSize.Md}
        />
      </BadgeWrapper>
    ),
    [tw],
  );

  useEffect(() => {
    if (!isDepositPending) {
      void queryClient.invalidateQueries({
        queryKey: predictQueries.balance.keys.all(),
      });
    }
  }, [isDepositPending, queryClient]);

  const handleAddFunds = useCallback(() => {
    executeGuardedAction(
      () => {
        void deposit({
          analyticsProperties: {
            entryPoint: PredictEventValues.ENTRY_POINT.HOMEPAGE_BALANCE,
          },
        });
      },
      { attemptedAction: PredictEventValues.ATTEMPTED_ACTION.DEPOSIT },
    );
  }, [deposit, executeGuardedAction]);

  const handlePositionsPress = useCallback(() => {
    navigation.navigate(Routes.PREDICT.POSITIONS);
  }, [navigation]);

  const handleRetryBalance = useCallback(() => {
    void refetch();
  }, [refetch]);

  const handleWithdraw = useCallback(() => {
    if (!walletType) {
      return;
    }

    if (walletType === 'deposit-wallet' && !enableDepositWalletWithdraw) {
      onDepositWalletWithdrawPress?.();
      return;
    }

    void withdraw();
  }, [
    enableDepositWalletWithdraw,
    onDepositWalletWithdrawPress,
    walletType,
    withdraw,
  ]);

  if (isLoading || (hasBalanceLoadError && isFetching)) {
    return (
      <Box className="gap-3 px-4" testID={PREDICT_BALANCE_TEST_IDS.SKELETON}>
        <Box className="gap-2">
          <Skeleton width={120} height={24} style={tw.style('rounded')} />
          <Skeleton width={160} height={48} style={tw.style('rounded')} />
          <Skeleton width={100} height={16} style={tw.style('rounded')} />
        </Box>
        <Box flexDirection={BoxFlexDirection.Row} className="mt-4 gap-3">
          <Skeleton
            width="50%"
            height={40}
            style={tw.style('rounded-xl flex-1')}
          />
          <Skeleton
            width="50%"
            height={40}
            style={tw.style('rounded-xl flex-1')}
          />
        </Box>
      </Box>
    );
  }

  if (hasBalanceLoadError) {
    return (
      <Box
        className="px-4"
        testID={PREDICT_BALANCE_TEST_IDS.ERROR}
        onLayout={(layoutEvent) => {
          const { height } = layoutEvent.nativeEvent.layout;
          onLayout?.(height);
        }}
      >
        <Text variant={TextVariant.HeadingLg} className="text-default">
          {strings('wallet.predict')}
        </Text>
        <Box className="items-center gap-2 py-4">
          <Icon
            name={IconName.Warning}
            size={IconSize.Xl}
            color={IconColor.Muted}
          />
          <Text variant={TextVariant.HeadingMd} className="text-default">
            {strings('predict.balance_error.title')}
          </Text>
          <Text
            variant={TextVariant.BodyMd}
            className="text-center text-alternative"
          >
            {strings('predict.balance_error.description')}
          </Text>
        </Box>
        <Button
          variant={ButtonVariants.Secondary}
          size={ButtonSize.Lg}
          label={strings('predict.balance_error.retry')}
          onPress={handleRetryBalance}
          style={tw.style('w-full')}
          testID={PREDICT_BALANCE_TEST_IDS.RETRY_BUTTON}
        />
      </Box>
    );
  }

  return (
    <Box
      testID={PREDICT_BALANCE_TEST_IDS.CARD}
      onLayout={(layoutEvent) => {
        const { height } = layoutEvent.nativeEvent.layout;
        onLayout?.(height);
      }}
    >
      {isAddingFunds && (
        <Box
          flexDirection={BoxFlexDirection.Row}
          justifyContent={BoxJustifyContent.Between}
          className="border-b border-muted px-4 py-3"
        >
          <Text style={tw.style('text-body-sm')}>
            {strings('predict.deposit.adding_your_funds')}
          </Text>
          <Spinner />
        </Box>
      )}
      <Box className="px-4">
        <TitleHub
          twClassName="w-full"
          title={strings('wallet.predict')}
          amount={
            <SensitiveText
              variant={TextVariant.AmountDisplayLg}
              fontFamily={FontFamily.Hero}
              isHidden={privacyMode}
              length={SensitiveTextLength.Medium}
            >
              {formatPrice(balance, { maximumDecimals: 2 })}
            </SensitiveText>
          }
          bottomLabel={strings('predict.available_balance')}
          amountEndAccessory={amountEndAccessory}
          amountWrapperProps={{
            twClassName: 'w-full justify-between items-end',
          }}
        />
        <Box flexDirection={BoxFlexDirection.Row} className="mt-4 gap-3">
          {predictPortfolioEnabled && (
            <Button
              variant={ButtonVariants.Secondary}
              size={actionButtonSize}
              style={actionButtonStyle}
              labelTextVariant={actionButtonLabelTextVariant}
              label={strings('predict.tabs.positions')}
              onPress={handlePositionsPress}
              testID={PREDICT_BALANCE_TEST_IDS.POSITIONS_BUTTON}
            />
          )}
          <Button
            variant={
              hasBalance ? ButtonVariants.Secondary : ButtonVariants.Primary
            }
            size={actionButtonSize}
            style={actionButtonStyle}
            labelTextVariant={actionButtonLabelTextVariant}
            label={strings('predict.deposit.add_funds')}
            onPress={handleAddFunds}
          />
          {hasBalance && (
            <Button
              variant={ButtonVariants.Secondary}
              size={actionButtonSize}
              style={actionButtonStyle}
              labelTextVariant={actionButtonLabelTextVariant}
              label={strings('predict.deposit.withdraw')}
              onPress={handleWithdraw}
              isDisabled={isWithdrawDisabled}
              testID={PREDICT_BALANCE_TEST_IDS.WITHDRAW_BUTTON}
            />
          )}
        </Box>
      </Box>
    </Box>
  );
};

export default PredictBalance;
