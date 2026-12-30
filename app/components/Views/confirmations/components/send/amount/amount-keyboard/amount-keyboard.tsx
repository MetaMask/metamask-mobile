import React, { useCallback, useEffect, useRef } from 'react';

import { strings } from '../../../../../../../../locales/i18n';
import Routes from '../../../../../../../constants/navigation/Routes';
import {
  Button,
  ButtonSize,
  ButtonVariant,
} from '@metamask/design-system-react-native';
import { useParams } from '../../../../../../../util/navigation/navUtils.ts';
import { useStyles } from '../../../../../../hooks/useStyles';
import { AssetType, TokenStandard } from '../../../../types/token';
import { getFractionLength } from '../../../../utils/send.ts';
import { useAmountSelectionMetrics } from '../../../../hooks/send/metrics/useAmountSelectionMetrics';
import { useAmountValidation } from '../../../../hooks/send/useAmountValidation';
import { useCurrencyConversions } from '../../../../hooks/send/useCurrencyConversions';
import { usePercentageAmount } from '../../../../hooks/send/usePercentageAmount';
import { useSendType } from '../../../../hooks/send/useSendType';
import { useUnreliableNetworkAlert } from '../../../../hooks/send/alerts/useUnreliableNetworkAlert';
import { useSendContext } from '../../../../context/send-context';
import { type PredefinedRecipient } from '../../../../utils/send';
import { useSendScreenNavigation } from '../../../../hooks/send/useSendScreenNavigation';
import { useSendActions } from '../../../../hooks/send/useSendActions';
import { EditAmountKeyboard } from '../../../edit-amount-keyboard';
import { AmountAlerts } from '../amount-alerts';
import { styleSheet } from './amount-keyboard.styles';

const ADDITIONAL_KAYBOARD_BUTTONS = [
  { value: 25, label: '25%' },
  { value: 50, label: '50%' },
  { value: 75, label: '75%' },
];

const ADDITIONAL_KAYBOARD_BUTTONS_INCLUDING_MAX = [
  ...ADDITIONAL_KAYBOARD_BUTTONS,
  { value: 100, label: 'Max' },
];

export const AmountKeyboard = ({
  amount,
  fiatMode,
  updateAmount,
}: {
  amount: string;
  fiatMode: boolean;
  updateAmount: (value: string) => void;
}) => {
  const { getFiatValue, getNativeValue } = useCurrencyConversions();
  const { gotToSendScreen } = useSendScreenNavigation();
  const { isMaxAmountSupported, getPercentageAmount, getMaxAmount } =
    usePercentageAmount();
  const { amountError, validateNonEvmAmountAsync } = useAmountValidation();
  const { asset, updateValue, updateTo } = useSendContext();
  const { handleSubmitPress } = useSendActions();
  const { isNonEvmSendType } = useSendType();
  const { alert: unreliableNetworkAlert } = useUnreliableNetworkAlert();
  const isNFT = asset?.standard === TokenStandard.ERC1155;
  const { styles } = useStyles(styleSheet, {
    amountError: Boolean(amountError),
    submitDisabled: isNFT && !amount,
  });
  const { captureAmountSelected, setAmountInputMethodPressedMax } =
    useAmountSelectionMetrics();

  const { predefinedRecipient } = useParams<{
    predefinedRecipient: PredefinedRecipient;
  }>();

  // Monotonic id for percentage presses — only the latest request may update
  // the amount, so a slow Max quote cannot overwrite a newer selection or a
  // manual amount entry.
  const percentageRequestIdRef = useRef(0);

  useEffect(
    () => () => {
      percentageRequestIdRef.current += 1;
    },
    [],
  );

  const updateToPercentageAmount = useCallback(
    async (percentage: number) => {
      const requestId = percentageRequestIdRef.current + 1;
      percentageRequestIdRef.current = requestId;

      let percentageAmount: string;

      if (percentage === 100) {
        try {
          percentageAmount = (await getMaxAmount()) ?? '0';
        } catch {
          percentageAmount = getPercentageAmount(percentage) ?? '0';
        }
      } else {
        percentageAmount = getPercentageAmount(percentage) ?? '0';
      }

      if (requestId !== percentageRequestIdRef.current) {
        return;
      }

      updateAmount(
        fiatMode ? getFiatValue(percentageAmount).toString() : percentageAmount,
      );
      updateValue(percentageAmount, percentage === 100);
      if (percentage === 100) {
        setAmountInputMethodPressedMax();
      }
    },
    [
      fiatMode,
      getFiatValue,
      getMaxAmount,
      getPercentageAmount,
      setAmountInputMethodPressedMax,
      updateAmount,
      updateValue,
    ],
  );

  const updateToNewAmount = useCallback(
    (amt: string) => {
      const fractionSize = getFractionLength(amt);
      if (
        (fiatMode && fractionSize > 2) ||
        (!fiatMode && fractionSize > ((asset as AssetType)?.decimals ?? 0))
      ) {
        return;
      }
      percentageRequestIdRef.current += 1;
      updateAmount(amt);
      updateValue(fiatMode ? getNativeValue(amt) : amt);
    },
    [asset, fiatMode, getNativeValue, updateAmount, updateValue],
  );

  const goToNextPage = useCallback(async () => {
    if (isNonEvmSendType) {
      // Non EVM flows need an extra validation because "value" can be empty dependent on the blockchain (e.g it's fine for Solana but not for Bitcoin)
      // Hence we do a call for `validateNonEvmAmountAsync` here to raise UI validation errors if exists
      const nonEvmAmountError = await validateNonEvmAmountAsync();
      if (nonEvmAmountError) {
        return;
      }
    }
    void captureAmountSelected();
    // Skip the recipient screen if a predefined recipient is provided
    if (predefinedRecipient) {
      updateTo(predefinedRecipient.address);
      void handleSubmitPress(predefinedRecipient.address);
      return;
    }
    gotToSendScreen(Routes.SEND.RECIPIENT);
  }, [
    captureAmountSelected,
    gotToSendScreen,
    isNonEvmSendType,
    validateNonEvmAmountAsync,
    handleSubmitPress,
    updateTo,
    predefinedRecipient,
  ]);

  return (
    <>
      <EditAmountKeyboard
        additionalButtons={
          isMaxAmountSupported
            ? ADDITIONAL_KAYBOARD_BUTTONS_INCLUDING_MAX
            : ADDITIONAL_KAYBOARD_BUTTONS
        }
        additionalRow={
          amount.length > 0 || isNFT ? (
            <Button
              isDisabled={
                Boolean(amountError) ||
                !amount ||
                Boolean(unreliableNetworkAlert)
              }
              onPress={goToNextPage}
              size={ButtonSize.Lg}
              style={styles.continueButton}
              variant={ButtonVariant.Primary}
              isFullWidth
            >
              {amountError ??
                (isNFT ? strings('send.next') : strings('send.continue'))}
            </Button>
          ) : undefined
        }
        enableEmptyValueString
        hideDoneButton
        onChange={updateToNewAmount}
        onPercentagePress={(percentage) =>
          void updateToPercentageAmount(percentage)
        }
        showAdditionalKeyboard={amount.length < 1 && !isNFT}
        value={amount}
      />
      <AmountAlerts />
    </>
  );
};
