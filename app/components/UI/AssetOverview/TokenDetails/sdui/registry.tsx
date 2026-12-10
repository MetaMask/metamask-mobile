import React from 'react';
import { TouchableOpacity, View } from 'react-native';
import { defineRegistry, useActions } from '@json-render/react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Icon,
  IconName as DesignSystemIconName,
  IconSize,
} from '@metamask/design-system-react-native';
import i18n, { strings } from '../../../../../../locales/i18n';
import { useStyles } from '../../../../../component-library/hooks';
import Text, {
  TextVariant,
} from '../../../../../component-library/components/Texts/Text';
import { formatAddress } from '../../../../../util/address';
import styleSheet from '../TokenDetails.styles';
import TokenDetailsListItem from '../TokenDetailsListItem';
import { tokenDetailsCatalog, type RowPosition } from './catalog';
import { formatStatValue } from './formatStatValue';

const getRowStyles = (
  styles: ReturnType<typeof styleSheet>,
  position?: RowPosition,
  stacked?: boolean,
) => {
  const baseStyle = stacked ? styles.listItemStacked : styles.listItem;
  if (position === 'only') {
    return [baseStyle, styles.firstChild, styles.lastChild];
  }
  if (position === 'first') {
    return [baseStyle, styles.firstChild];
  }
  if (position === 'last') {
    return [baseStyle, styles.lastChild];
  }
  return baseStyle;
};

export const { registry: tokenDetailsRegistry } = defineRegistry(
  tokenDetailsCatalog,
  {
    components: {
      Stack: ({ children }) => {
        const tw = useTailwind();
        const items = React.Children.toArray(children);

        return (
          <View>
            {items.map((child, index) => (
              <View
                key={index}
                style={
                  index > 0
                    ? tw`-mx-4 mt-6 border-t border-muted px-4 pt-6`
                    : undefined
                }
              >
                {child}
              </View>
            ))}
          </View>
        );
      },

      Section: ({ props, children }) => {
        const { styles } = useStyles(styleSheet, {});

        return (
          <View>
            <Text variant={TextVariant.HeadingMD} style={styles.title}>
              {strings(props.titleKey)}
            </Text>
            <View style={styles.listWrapper}>{children}</View>
          </View>
        );
      },

      Row: ({ props }) => {
        const { styles } = useStyles(styleSheet, {});
        const tw = useTailwind();
        const { execute } = useActions();

        const displayValue =
          props.displayFormat === 'shortAddress'
            ? formatAddress(props.value, 'short')
            : props.value;

        const rowStyle = getRowStyles(styles, props.position, props.stacked);

        if (props.action === 'copyToClipboard' && props.actionParams?.text) {
          const textToCopy = props.actionParams.text;
          return (
            <TokenDetailsListItem
              label={strings(props.labelKey)}
              style={rowStyle}
            >
              <TouchableOpacity
                style={tw`flex-row items-center gap-1`}
                onPress={() => {
                  void execute({
                    action: 'copyToClipboard',
                    params: { text: textToCopy },
                  });
                }}
              >
                <Text variant={TextVariant.BodyMD}>{displayValue}</Text>
                <Icon name={DesignSystemIconName.Copy} size={IconSize.Sm} />
              </TouchableOpacity>
            </TokenDetailsListItem>
          );
        }

        return (
          <TokenDetailsListItem
            label={strings(props.labelKey)}
            value={displayValue}
            style={rowStyle}
          />
        );
      },

      MarketStatRow: ({ props }) => {
        const { styles } = useStyles(styleSheet, {});
        const formattedValue = formatStatValue(
          props.rawValue,
          props.format,
          props.currency,
          i18n.locale,
        );

        return (
          <TokenDetailsListItem
            label={strings(props.labelKey)}
            value={formattedValue}
            style={getRowStyles(styles, props.position)}
          />
        );
      },
    },
  },
);
