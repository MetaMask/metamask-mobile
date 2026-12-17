import React from 'react';
import { TouchableOpacity } from 'react-native';
import {
  BannerAlert,
  BannerAlertSeverity,
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  Button,
  ButtonVariant,
  Icon,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { defineRegistry, useActions } from '@json-render/react-native';
import { strings } from '../../../../locales/i18n';
import { formatAddress } from '../../../util/address';
import { useStyles } from '../../../component-library/hooks';
import TokenDetailsListItem from '../AssetOverview/TokenDetails/TokenDetailsListItem';
import tokenDetailsStyleSheet from '../AssetOverview/TokenDetails/TokenDetails.styles';
import { sduiPrimitivesCatalog } from './primitives.catalog';

const resolveCopy = (literal?: string, key?: string): string => {
  if (literal !== undefined) {
    return literal;
  }
  return key ? strings(key) : '';
};

const TEXT_VARIANT_MAP: Record<string, TextVariant> = {
  headingMd: TextVariant.HeadingMd,
  headingSm: TextVariant.HeadingSm,
  bodyMd: TextVariant.BodyMd,
  bodyMdMedium: TextVariant.BodyMd,
  bodySm: TextVariant.BodySm,
  bodySmMedium: TextVariant.BodySm,
};

const TEXT_COLOR_MAP: Record<string, TextColor> = {
  default: TextColor.TextDefault,
  alternative: TextColor.TextAlternative,
  success: TextColor.SuccessDefault,
  error: TextColor.ErrorDefault,
  primary: TextColor.PrimaryDefault,
};

const BANNER_SEVERITY_MAP: Record<string, BannerAlertSeverity> = {
  info: BannerAlertSeverity.Info,
  warning: BannerAlertSeverity.Warning,
  danger: BannerAlertSeverity.Danger,
  success: BannerAlertSeverity.Success,
};

const BUTTON_VARIANT_MAP: Record<string, ButtonVariant> = {
  primary: ButtonVariant.Primary,
  secondary: ButtonVariant.Secondary,
  tertiary: ButtonVariant.Tertiary,
};

const ALIGN_MAP: Record<string, BoxAlignItems> = {
  start: BoxAlignItems.Start,
  center: BoxAlignItems.Center,
  end: BoxAlignItems.End,
  stretch: BoxAlignItems.Stretch,
};

const JUSTIFY_MAP: Record<string, BoxJustifyContent> = {
  start: BoxJustifyContent.Start,
  center: BoxJustifyContent.Center,
  end: BoxJustifyContent.End,
  between: BoxJustifyContent.Between,
};

const DIVIDER_CLASS_MAP: Record<string, string> = {
  none: '-mx-4 border-t border-muted',
  sm: '-mx-4 my-2 border-t border-muted',
  md: '-mx-4 my-4 border-t border-muted',
  lg: '-mx-4 my-6 border-t border-muted',
};

const getGapClass = (gap?: number): string | undefined => {
  if (gap === undefined || gap === 0) {
    return undefined;
  }
  if (gap <= 4) {
    return 'gap-1';
  }
  if (gap <= 8) {
    return 'gap-2';
  }
  if (gap <= 12) {
    return 'gap-3';
  }
  if (gap <= 16) {
    return 'gap-4';
  }
  return 'gap-6';
};

export const { registry: sduiPrimitivesRegistry } = defineRegistry(
  sduiPrimitivesCatalog,
  {
    components: {
      Stack: ({ props, children }) => (
        <Box
          flexDirection={
            props.direction === 'row'
              ? BoxFlexDirection.Row
              : BoxFlexDirection.Column
          }
          alignItems={props.align ? ALIGN_MAP[props.align] : undefined}
          justifyContent={
            props.justify ? JUSTIFY_MAP[props.justify] : undefined
          }
          className={getGapClass(props.gap)}
        >
          {children}
        </Box>
      ),

      Text: ({ props }) => (
        <Text
          variant={
            props.variant ? TEXT_VARIANT_MAP[props.variant] : TextVariant.BodyMd
          }
          color={
            props.color ? TEXT_COLOR_MAP[props.color] : TextColor.TextDefault
          }
        >
          {resolveCopy(props.text, props.textKey)}
        </Text>
      ),

      Divider: ({ props }) => (
        <Box className={DIVIDER_CLASS_MAP[props.spacing ?? 'md']} />
      ),

      Banner: ({ props }) => {
        const { execute } = useActions();
        const bannerContent = (
          <BannerAlert
            severity={BANNER_SEVERITY_MAP[props.severity]}
            title={resolveCopy(props.title, props.titleKey)}
            description={
              props.description !== undefined || props.descriptionKey
                ? resolveCopy(props.description, props.descriptionKey)
                : undefined
            }
          />
        );

        if (!props.action) {
          return bannerContent;
        }

        const actionName = props.action;
        return (
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => {
              void execute({
                action: actionName,
                params: props.actionParams ?? {},
              });
            }}
          >
            {bannerContent}
          </TouchableOpacity>
        );
      },

      Button: ({ props }) => {
        const { execute } = useActions();
        return (
          <Button
            variant={
              props.variant
                ? BUTTON_VARIANT_MAP[props.variant]
                : ButtonVariant.Secondary
            }
            onPress={() => {
              void execute({
                action: props.action,
                params: props.actionParams ?? {},
              });
            }}
          >
            {resolveCopy(props.label, props.labelKey)}
          </Button>
        );
      },

      KeyValueRow: ({ props }) => {
        const { styles } = useStyles(tokenDetailsStyleSheet, {});
        const tw = useTailwind();
        const { execute } = useActions();

        const position = props.position ?? 'middle';
        const baseStyle = props.stacked
          ? styles.listItemStacked
          : styles.listItem;
        const rowStyle =
          position === 'first'
            ? [baseStyle, styles.firstChild]
            : position === 'last'
              ? [baseStyle, styles.lastChild]
              : position === 'only'
                ? [baseStyle, styles.firstChild, styles.lastChild]
                : baseStyle;

        const displayValue =
          props.displayFormat === 'shortAddress'
            ? formatAddress(props.value, 'short')
            : props.value;

        const label = resolveCopy(props.label, props.labelKey);

        const valueNode = props.action ? (
          <TouchableOpacity
            style={tw`flex-row items-center gap-1`}
            onPress={() => {
              void execute({
                action: props.action as string,
                params: props.actionParams ?? {},
              });
            }}
          >
            <Text variant={TextVariant.BodyMd}>{displayValue}</Text>
            {props.action === 'copyToClipboard' ? (
              <Icon name={IconName.Copy} size={IconSize.Sm} />
            ) : null}
          </TouchableOpacity>
        ) : (
          <Text variant={TextVariant.BodyMd}>{displayValue}</Text>
        );

        if (props.labelAction) {
          const labelActionName = props.labelAction;
          return (
            <Box
              style={rowStyle}
              className="flex-row items-center justify-between"
            >
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => {
                  void execute({
                    action: labelActionName,
                    params: props.labelActionParams ?? {},
                  });
                }}
              >
                <Box className="border-b border-dotted border-muted">
                  <Text
                    variant={TextVariant.BodyMd}
                    color={TextColor.TextAlternative}
                  >
                    {label}
                  </Text>
                </Box>
              </TouchableOpacity>
              {valueNode}
            </Box>
          );
        }

        return (
          <TokenDetailsListItem label={label} style={rowStyle}>
            {valueNode}
          </TokenDetailsListItem>
        );
      },
    },
  },
);
