import React from 'react';
import { StyleSheet } from 'react-native';
import {
  BadgeStatus,
  BadgeStatusStatus,
  Box,
  BoxFlexDirection,
  IconName,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import MainActionButtonGlass from '../../../../../component-library/components-temp/MainActionButtonGlass';
import { MoneyActionButtonRowTestIds } from './MoneyActionButtonRow.testIds';

interface ActionButtonConfig {
  onPress: () => void;
  disabled?: boolean;
  /** Highlights a newly released action with the discovery dot. */
  showNewDot?: boolean;
}

interface MoneyActionButtonRowProps {
  add: ActionButtonConfig;
  transfer: ActionButtonConfig;
  card: ActionButtonConfig;
  /** Virtual bank account details. Omitted when there is no account to show. */
  details?: ActionButtonConfig;
  /** Brand refresh Liquid Glass tiles; resolved by the screen. */
  isGlass?: boolean;
  onLayout?: () => void;
}

const styles = StyleSheet.create({
  slot: {
    flex: 1,
  },
  buttonContainer: {
    flex: 1,
    overflow: 'hidden',
  },
});

const BUTTON_CLASS_NAME = 'min-w-0 py-3';

const MoneyActionButtonRow = ({
  add,
  transfer,
  card,
  details,
  isGlass = false,
  onLayout,
}: MoneyActionButtonRowProps) => (
  <Box
    flexDirection={BoxFlexDirection.Row}
    className="gap-2 px-4 pb-2 pt-8"
    testID={MoneyActionButtonRowTestIds.CONTAINER}
    onLayout={onLayout}
  >
    <Box style={styles.slot}>
      <MainActionButtonGlass
        iconName={IconName.Add}
        label={strings('money.action.add')}
        onPress={add.onPress}
        isDisabled={add.disabled}
        testID={MoneyActionButtonRowTestIds.ADD_BUTTON}
        className={BUTTON_CLASS_NAME}
        containerStyle={styles.buttonContainer}
        isGlass={isGlass}
      />
    </Box>
    <Box style={styles.slot}>
      <MainActionButtonGlass
        iconName={IconName.Arrow2UpRight}
        label={strings('money.action.move')}
        onPress={transfer.onPress}
        isDisabled={transfer.disabled}
        testID={MoneyActionButtonRowTestIds.TRANSFER_BUTTON}
        className={BUTTON_CLASS_NAME}
        containerStyle={styles.buttonContainer}
        isGlass={isGlass}
      />
    </Box>
    <Box style={styles.slot}>
      <MainActionButtonGlass
        iconName={IconName.Card}
        label={strings('money.action.card')}
        onPress={card.onPress}
        isDisabled={card.disabled}
        testID={MoneyActionButtonRowTestIds.CARD_BUTTON}
        className={BUTTON_CLASS_NAME}
        containerStyle={styles.buttonContainer}
        isGlass={isGlass}
      />
    </Box>
    {details ? (
      <Box style={styles.slot}>
        <MainActionButtonGlass
          iconName={IconName.Bank}
          label={strings('money.action.details')}
          accessibilityLabel={
            details.showNewDot
              ? `${strings('money.action.details')}, ${strings(
                  'money.action.details_new_badge',
                )}`
              : undefined
          }
          onPress={details.onPress}
          isDisabled={details.disabled}
          testID={MoneyActionButtonRowTestIds.DETAILS_BUTTON}
          className={BUTTON_CLASS_NAME}
          containerStyle={styles.buttonContainer}
          isGlass={isGlass}
        />
        {details.showNewDot ? (
          <BadgeStatus
            status={BadgeStatusStatus.Active}
            pointerEvents="none"
            className="absolute right-2 top-2"
            testID={MoneyActionButtonRowTestIds.DETAILS_NEW_DOT}
          />
        ) : null}
      </Box>
    ) : null}
  </Box>
);

export default MoneyActionButtonRow;
