import React, {
  forwardRef,
  useCallback,
  useImperativeHandle,
  useMemo,
  useRef,
} from 'react';
import {
  StyleSheet,
  ImageSourcePropType,
  TextInput,
  StyleProp,
  ViewStyle,
  Platform,
  TextInputSelectionChangeEvent,
  TouchableOpacity,
} from 'react-native';
import { useSelector } from 'react-redux';
import { useStyles } from '../../../../../component-library/hooks';
import { colors as importedColors } from '../../../../../styles/common';
import { Box } from '../../../Box/Box';
import Text, {
  getFontFamily,
  TextColor,
  TextVariant,
} from '../../../../../component-library/components/Texts/Text';
import Icon, {
  IconColor,
  IconName,
  IconSize,
} from '../../../../../component-library/components/Icons/Icon';
import Input from '../../../../../component-library/components/Form/TextField/foundation/Input';
import { TokenButton } from '../TokenButton';
import { selectCurrentCurrency } from '../../../../../selectors/currencyRateController';
import { BigNumber } from 'ethers';
import { BridgeToken, TokenSelectorType } from '../../types';
import { Skeleton } from '../../../../../component-library/components-temp/Skeleton';
import { Button, ButtonVariant } from '@metamask/design-system-react-native';
import OldButton, {
  ButtonVariants as OldButtonVariants,
} from '../../../../../component-library/components/Buttons/Button';
import { strings } from '../../../../../../locales/i18n';
import {
  setDestTokenExchangeRate,
  setSourceTokenExchangeRate,
} from '../../../../../core/redux/slices/bridge';
import { useBridgeExchangeRates } from '../../hooks/useBridgeExchangeRates';
import useIsInsufficientBalance from '../../hooks/useInsufficientBalance';
import { isCaipAssetType, parseCaipAssetType } from '@metamask/utils';
import { renderShortAddress } from '../../../../../util/address';
import { FlexDirection } from '../../../Box/box.types';
import {
  formatAddressToAssetId,
  isNativeAddress,
  UnifiedSwapBridgeEventName,
} from '@metamask/bridge-controller';
import { useSwapsFeatureId } from '../../hooks/useSwapsFeatureId';
import { useTokenAddress } from '../../hooks/useTokenAddress';
import { useShouldRenderMaxOption } from '../../hooks/useShouldRenderMaxOption';
import { useAutoSizingFont } from '../../hooks/useAutoSizingFont';
import { formatAmountWithLocaleSeparators } from '../../utils/formatAmountWithLocaleSeparators';
import { useFormattedBalanceWithThreshold } from '../../hooks/useFormattedBalanceWithThreshold';
import { useDisplayCurrencyValue } from '../../hooks/useDisplayCurrencyValue';
import { useTokenFiatRate } from '../../hooks/useTokenFiatRate';
import { hasMissingTokenFiatRate } from '../../utils/hasMissingTokenFiatRate';
import { formatSecondaryTokenAmount } from '../../utils/sourceAmountInputMode';
import { normalizeTokenAddress } from '../../utils/tokenUtils';
import Engine from '../../../../../core/Engine';
import DottedUnderline from '../../../DottedUnderline';
import { useTheme } from '../../../../../util/theme';

export const MAX_INPUT_LENGTH = 36;

const createStyles = ({
  vars,
}: {
  vars: { fontSize: number; hidden: boolean };
}) =>
  StyleSheet.create({
    content: {
      paddingVertical: 0,
    },
    row: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: 0,
    },
    columnLeft: {
      flexDirection: 'column',
      justifyContent: 'space-between',
      gap: 8,
      flex: 1,
      minWidth: 0,
    },
    columnRight: {
      flexDirection: 'column',
      justifyContent: 'space-between',
      alignItems: 'flex-end',
      gap: 8,
    },
    amountContainer: {
      flex: 1,
    },
    amountInputWrapper: {
      flexDirection: 'row',
      alignItems: 'center',
      flex: 1,
      minWidth: 0,
    },
    input: {
      borderWidth: 0,
      lineHeight: vars.fontSize * 1.25,
      height: vars.fontSize * 1.25,
      fontSize: vars.fontSize,
      fontFamily: getFontFamily(TextVariant.BodyMD, '500'),
      paddingVertical: Platform.OS === 'ios' ? 2 : 1,
      backgroundColor: importedColors.transparent,
      flex: 1,
      flexShrink: 1,
    },
    inputPrefix: {
      lineHeight: vars.fontSize * 1.25,
      height: vars.fontSize * 1.25,
      fontSize: vars.fontSize,
      fontFamily: getFontFamily(TextVariant.BodyMD, '500'),
      paddingVertical: Platform.OS === 'ios' ? 2 : 1,
      transform: [{ translateY: -vars.fontSize * 0.08 }],
      ...(Platform.OS === 'android' && {
        includeFontPadding: false,
        textAlignVertical: 'center',
        paddingVertical: 0,
        paddingTop: 1,
      }),
    },
    secondaryValueContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 1,
      alignSelf: 'flex-start',
      paddingVertical: 4,
      paddingHorizontal: 4,
    },
    currencyContainer: {
      flex: 1,
    },
    hidden: {
      opacity: vars.hidden ? 0 : 1,
    },
  });

export enum TokenInputAreaType {
  Source = 'source',
  Destination = 'destination',
}

const formatAddress = (address?: string) => {
  if (!address) return undefined;

  if (isCaipAssetType(address)) {
    const { assetReference } = parseCaipAssetType(address);
    return renderShortAddress(assetReference, 4);
  }
  return renderShortAddress(address, 4);
};

export interface TokenInputAreaRef {
  blur: () => void;
  focus: () => void;
  isFocused: () => boolean;
}

interface TokenInputAreaProps {
  amount?: string;
  token?: BridgeToken;
  tokenBalance?: string;
  networkImageSource?: ImageSourcePropType;
  networkName?: string;
  testID?: string;
  tokenType?: TokenInputAreaType;
  onTokenPress?: () => void;
  isLoading?: boolean;
  onFocus?: () => void;
  onBlur?: () => void;
  onInputPress?: () => void;
  onMaxPress?: () => void;
  selection?: { start: number; end: number };
  onSelectionChange?: (event: TextInputSelectionChangeEvent) => void;
  latestAtomicBalance?: BigNumber;
  isSourceToken?: boolean;
  style?: StyleProp<ViewStyle>;
  isQuoteSponsored?: boolean;
  inputPrefix?: string;
  secondaryValue?: string | null;
  tokenFiatRate?: number;
  balanceCheckAmount?: string;
  onAmountTypeTogglePress?: () => void;
  amountTypeToggleTestID?: string;
  showFiatAmountAsPrimary?: boolean;
  /**
   * When true, no fiat value is shown for a token that has no fiat rate,
   * rather than the "$0.00" such a token would otherwise be priced at.
   */
  hideFiatValueWhenUnpriced?: boolean;
  /**
   * When true, the amount input, loading skeleton, fiat row, and subtitle
   * are omitted. Used by Recurring dest to show a static label instead of
   * the quoted dest amount. Limit and Market must leave this unset.
   */
  hideAmount?: boolean;
  /**
   * Label rendered in place of the amount when `hideAmount` is true.
   */
  amountReplacementLabel?: string;
  /**
   * Test ID for the `amountReplacementLabel` text.
   */
  amountReplacementLabelTestID?: string;
  subtitle?: string;
}

export const TokenInputArea = forwardRef<
  TokenInputAreaRef,
  TokenInputAreaProps
>(
  (
    {
      amount,
      token,
      tokenBalance,
      networkImageSource,
      networkName,
      testID,
      tokenType,
      onTokenPress,
      isLoading = false,
      onFocus,
      onBlur,
      onInputPress,
      onMaxPress,
      selection,
      onSelectionChange,
      latestAtomicBalance,
      isSourceToken,
      style,
      isQuoteSponsored = false,
      inputPrefix,
      secondaryValue,
      tokenFiatRate: tokenFiatRateOverride,
      balanceCheckAmount,
      onAmountTypeTogglePress,
      amountTypeToggleTestID,
      showFiatAmountAsPrimary = false,
      hideFiatValueWhenUnpriced = false,
      hideAmount = false,
      amountReplacementLabel,
      amountReplacementLabelTestID,
      subtitle: subtitleOverride,
    },
    ref,
  ) => {
    const featureId = useSwapsFeatureId();
    const currentCurrency = useSelector(selectCurrentCurrency);

    // Need to fetch the exchange rate for the token if we don't have it already
    useBridgeExchangeRates({
      token,
      currencyOverride: currentCurrency,
      action:
        tokenType === TokenInputAreaType.Source
          ? setSourceTokenExchangeRate
          : setDestTokenExchangeRate,
    });

    const inputRef = useRef<TextInput>(null);

    useImperativeHandle(ref, () => ({
      blur: () => {
        if (inputRef.current) {
          inputRef.current.blur();
          onBlur?.();
        }
      },
      focus: () => {
        if (inputRef.current) {
          inputRef.current.focus();
          onFocus?.();
        }
      },
      isFocused: () => !!inputRef.current?.isFocused(),
    }));

    const tokenSelectorType =
      tokenType === TokenInputAreaType.Source || isSourceToken
        ? TokenSelectorType.Source
        : TokenSelectorType.Dest;

    const trackAssetPickerOpened = useCallback(
      (type: TokenSelectorType) => {
        Engine.context.BridgeController.trackUnifiedSwapBridgeEvent(
          UnifiedSwapBridgeEventName.AssetPickerOpened,
          {
            asset_location:
              type === TokenSelectorType.Source ? 'source' : 'destination',
            feature_id: featureId,
          },
        );
      },
      [featureId],
    );

    const handleTokenButtonPress = useCallback(() => {
      trackAssetPickerOpened(tokenSelectorType);
      onTokenPress?.();
    }, [onTokenPress, tokenSelectorType, trackAssetPickerOpened]);

    const tokenAmount = balanceCheckAmount ?? amount;
    const isInsufficientBalance = useIsInsufficientBalance({
      amount: tokenAmount,
      token,
      latestAtomicBalance,
    });

    const defaultCurrencyValue = useDisplayCurrencyValue(
      tokenAmount,
      token,
      tokenFiatRateOverride,
    );
    const polledTokenFiatRate = useTokenFiatRate(token);
    const tokenFiatRate = tokenFiatRateOverride ?? polledTokenFiatRate;
    // Without a rate the currency value is formatted as a bare "$0.00", which
    // reads as the token being worthless rather than unpriced.
    const shouldHideFiatValue =
      hideFiatValueWhenUnpriced &&
      hasMissingTokenFiatRate(token, tokenFiatRate);
    const shouldShowFiatAmountAsPrimary = Boolean(
      tokenType === TokenInputAreaType.Destination &&
        showFiatAmountAsPrimary &&
        !shouldHideFiatValue &&
        token &&
        amount &&
        Number(amount) > 0,
    );
    // Ensures the secondary amount is displayed with the same precision as the source amount
    const secondaryTokenAmountDisplayValue = shouldShowFiatAmountAsPrimary
      ? `${formatAmountWithLocaleSeparators(
          formatSecondaryTokenAmount(amount) ?? amount ?? '0',
        )} ${token?.symbol}`
      : undefined;
    const defaultSecondaryAmountDisplayValue =
      secondaryTokenAmountDisplayValue ??
      (shouldHideFiatValue ? undefined : defaultCurrencyValue);
    const secondaryAmountDisplayValue =
      secondaryValue === undefined
        ? defaultSecondaryAmountDisplayValue
        : secondaryValue;
    const shouldShowSecondaryAmount =
      token &&
      secondaryAmountDisplayValue &&
      (secondaryValue !== undefined ||
        shouldShowFiatAmountAsPrimary ||
        (amount && Number(amount) > 0));

    const formattedBalance = useFormattedBalanceWithThreshold(
      tokenBalance,
      token,
    );
    const { colors } = useTheme();

    const tokenAddress = useTokenAddress(token);

    const isNativeAsset = isNativeAddress(tokenAddress);

    const shouldShowMaxButton =
      useShouldRenderMaxOption(token, tokenBalance, isQuoteSponsored) &&
      !token?.isMoneyToken;

    const formattedAddress =
      tokenAddress && !isNativeAsset ? formatAddress(tokenAddress) : undefined;

    const tokenSecurityBadgeAssetId = useMemo(
      () =>
        token
          ? formatAddressToAssetId(
              normalizeTokenAddress(token.address, token.chainId),
              token.chainId,
            )
          : undefined,
      [token],
    );

    const subtitle =
      tokenType === TokenInputAreaType.Source
        ? formattedBalance
        : formattedAddress;

    const primaryAmountDisplayValue = useMemo(() => {
      if (shouldShowFiatAmountAsPrimary) {
        return defaultCurrencyValue;
      }

      if (!amount || amount === '0') {
        return amount;
      }

      const displayAmount =
        tokenType === TokenInputAreaType.Destination
          ? (formatSecondaryTokenAmount(amount) ?? amount)
          : amount;

      return formatAmountWithLocaleSeparators(displayAmount);
    }, [
      amount,
      defaultCurrencyValue,
      shouldShowFiatAmountAsPrimary,
      tokenType,
    ]);

    const { fontSize, onContainerLayout } = useAutoSizingFont({
      text: `${inputPrefix ?? ''}${primaryAmountDisplayValue || '0'}`,
    });
    const { styles } = useStyles(createStyles, { fontSize, hidden: !subtitle });

    let tokenButtonText = 'bridge.swap_to';
    if (isSourceToken) {
      tokenButtonText = 'bridge.swap_from';
    }

    return (
      <Box style={style}>
        <Box style={styles.row}>
          <Box style={styles.columnLeft}>
            <Box
              style={styles.amountContainer}
              onLayout={hideAmount ? undefined : onContainerLayout}
            >
              {hideAmount ? (
                <Text
                  variant={TextVariant.BodySMMedium}
                  color={TextColor.Alternative}
                  testID={amountReplacementLabelTestID}
                >
                  {amountReplacementLabel}
                </Text>
              ) : isLoading ? (
                <Skeleton width="50%" height="80%" style={styles.input} />
              ) : (
                <Box style={styles.amountInputWrapper}>
                  {inputPrefix ? (
                    <Text style={styles.inputPrefix}>{inputPrefix}</Text>
                  ) : null}
                  <Input
                    ref={inputRef}
                    value={primaryAmountDisplayValue}
                    style={styles.input}
                    isDisabled={false}
                    isReadonly={tokenType === TokenInputAreaType.Destination}
                    showSoftInputOnFocus={false}
                    caretHidden={false}
                    autoFocus={false}
                    placeholder="0"
                    testID={`${testID}-input`}
                    onPressIn={() => {
                      onInputPress?.();
                    }}
                    onFocus={() => {
                      onFocus?.();
                      onInputPress?.();
                    }}
                    onBlur={() => {
                      onBlur?.();
                    }}
                    // Source selection is controlled so Bridge can keep the
                    // visible caret aligned with the raw cursor used by keypad
                    // edits. On iOS you have to use the press-and-drag magnifier
                    // handle; Android supports direct tap placement.
                    selection={
                      // Android only issue, for long numbers, the input field will focus on the right hand side
                      // Force it to focus on the left hand side
                      tokenType === TokenInputAreaType.Destination
                        ? { start: 0, end: 0 }
                        : selection
                    }
                    onSelectionChange={
                      tokenType === TokenInputAreaType.Source
                        ? onSelectionChange
                        : undefined
                    }
                  />
                </Box>
              )}
            </Box>
            {!token?.isMoneyToken &&
              (hideAmount ? null : isLoading ? (
                <Skeleton width={80} height={24} />
              ) : (
                <Box style={styles.currencyContainer}>
                  <TouchableOpacity
                    style={styles.secondaryValueContainer}
                    onPress={onAmountTypeTogglePress}
                    disabled={!onAmountTypeTogglePress}
                    testID={
                      onAmountTypeTogglePress
                        ? amountTypeToggleTestID
                        : undefined
                    }
                  >
                    {shouldShowSecondaryAmount && (
                      <Text color={TextColor.Alternative}>
                        {secondaryAmountDisplayValue}
                      </Text>
                    )}
                    {onAmountTypeTogglePress ? (
                      <Icon
                        name={IconName.SwapVertical}
                        size={IconSize.Sm}
                        color={IconColor.Alternative}
                      />
                    ) : null}
                  </TouchableOpacity>
                </Box>
              ))}
            {token?.isMoneyToken && shouldShowSecondaryAmount && (
              <Box style={styles.secondaryValueContainer}>
                <DottedUnderline
                  color={colors.success.default}
                  testID="subtitle-underline"
                >
                  <Text color={colors.success.default}>
                    {secondaryAmountDisplayValue}
                  </Text>
                </DottedUnderline>
              </Box>
            )}
          </Box>
          {hideAmount ? null : (
            <Box style={styles.columnRight}>
              {isLoading ? (
                <Skeleton width={80} height={24} />
              ) : (
                <>
                  {token ? (
                    <TokenButton
                      symbol={token?.symbol}
                      iconUrl={token?.image}
                      networkImageSource={networkImageSource}
                      networkName={networkName}
                      testID={testID}
                      onPress={handleTokenButtonPress}
                      securityBadgeAssetId={tokenSecurityBadgeAssetId}
                      isMoneyToken={token?.isMoneyToken}
                    />
                  ) : (
                    <Button
                      variant={ButtonVariant.Primary}
                      onPress={handleTokenButtonPress}
                      testID={testID}
                    >
                      {strings(tokenButtonText)}
                    </Button>
                  )}
                  <Box
                    flexDirection={
                      tokenType === TokenInputAreaType.Source &&
                      onMaxPress &&
                      shouldShowMaxButton
                        ? FlexDirection.Row
                        : FlexDirection.Column
                    }
                    gap={4}
                    style={styles.hidden}
                  >
                    {token?.isMoneyToken && !subtitleOverride ? null : (
                      <Text
                        color={
                          isInsufficientBalance &&
                          tokenType === TokenInputAreaType.Source
                            ? TextColor.Error
                            : TextColor.Alternative
                        }
                      >
                        {subtitleOverride ?? subtitle}
                      </Text>
                    )}
                    {tokenType === TokenInputAreaType.Source &&
                      tokenBalance &&
                      onMaxPress &&
                      shouldShowMaxButton && (
                        <OldButton
                          variant={OldButtonVariants.Link}
                          label={strings('bridge.max')}
                          onPress={onMaxPress}
                          disabled={!subtitle}
                          testID="token-input-area-max-button"
                        />
                      )}
                  </Box>
                </>
              )}
            </Box>
          )}
        </Box>
      </Box>
    );
  },
);

TokenInputArea.displayName = 'TokenInputArea';
