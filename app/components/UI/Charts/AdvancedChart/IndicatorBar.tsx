import React from 'react';
import { Pressable, View } from 'react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Box,
  BoxFlexDirection,
  BoxAlignItems,
  Text,
  TextVariant,
  FontWeight,
  Icon,
  IconName,
  IconSize,
} from '@metamask/design-system-react-native';

import BoxGlass from '../../../../component-library/components-temp/BoxGlass';
import { strings } from '../../../../../locales/i18n';
import { IndicatorBarSelectorsIDs } from './IndicatorBar.testIds';
import {
  TOKEN_DETAILS_TOGGLE_INDICATORS,
  type ToggleIndicatorOption,
} from './indicatorRegistry';

interface IndicatorBarProps {
  /** Label for the MA button (e.g. "MA", "MA5", "MA x2"). */
  maLabel?: string;
  /** Called when the MA dropdown is pressed. */
  onMAPress?: () => void;
  /** Set of currently active indicator names (e.g. "MACD", "RSI"). */
  activeIndicators?: Set<string>;
  /** Called when an indicator toggle button is pressed. */
  onIndicatorToggle?: (name: string) => void;
  /** Draws the bar as a brand refresh glass pill. */
  isGlass?: boolean;
  /** Toggle buttons rendered after the MA picker. Defaults to the Token Details set. */
  toggleIndicators?: readonly ToggleIndicatorOption[];
  /** Whether fill pills show on the chart. Only used with `onFillsToggle`. */
  fillsActive?: boolean;
  /** Adds the fills toggle (two stacked pills) after the indicators. */
  onFillsToggle?: () => void;
  /** Adds a Chart settings gear button at the end of the bar. */
  onSettingsPress?: () => void;
}

const IndicatorBar: React.FC<IndicatorBarProps> = ({
  maLabel = 'MA',
  onMAPress,
  activeIndicators,
  onIndicatorToggle,
  isGlass = false,
  toggleIndicators = TOKEN_DETAILS_TOGGLE_INDICATORS,
  fillsActive = false,
  onFillsToggle,
  onSettingsPress,
}) => {
  const tw = useTailwind();

  const isActive = (name: string) => activeIndicators?.has(name) ?? false;

  const items = (
    <>
      {/* MA dropdown */}
      <Pressable
        style={({ pressed }) =>
          tw.style(
            'flex-row items-center gap-0.5 pr-3',
            pressed && 'opacity-70',
          )
        }
        onPress={onMAPress}
        accessibilityRole="button"
        accessibilityLabel="MA"
      >
        <Text
          variant={TextVariant.BodyXs}
          fontWeight={FontWeight.Medium}
          className="text-text-alternative"
        >
          {maLabel}
        </Text>
        <Icon
          name={IconName.ArrowDown}
          size={IconSize.Xs}
          className="text-icon-alternative"
        />
      </Pressable>

      {toggleIndicators.map(({ name, showDividerAfter }) => {
        const active = isActive(name);
        return (
          <React.Fragment key={name}>
            <Pressable
              style={({ pressed }) => tw.style('px-3', pressed && 'opacity-70')}
              onPress={() => onIndicatorToggle?.(name)}
              accessibilityRole="button"
              accessibilityLabel={name}
            >
              <Text
                variant={TextVariant.BodyXs}
                fontWeight={active ? FontWeight.Bold : FontWeight.Medium}
                className={
                  active ? 'text-text-default' : 'text-text-alternative'
                }
              >
                {name}
              </Text>
            </Pressable>
            {showDividerAfter ? (
              <Box className="h-4 w-px bg-border-muted" />
            ) : null}
          </React.Fragment>
        );
      })}

      {onFillsToggle ? (
        <>
          <Box className="h-4 w-px bg-border-muted" />
          <Pressable
            style={({ pressed }) => tw.style('px-3', pressed && 'opacity-70')}
            onPress={onFillsToggle}
            accessibilityRole="button"
            accessibilityLabel={strings('asset_overview.fills_toggle')}
            testID={IndicatorBarSelectorsIDs.FILLS_TOGGLE}
            accessibilityState={{ selected: fillsActive }}
          >
            {/* Two stacked pills, like the fill pills on the chart. */}
            <View style={tw.style('h-4 w-3')}>
              {['top-0', 'bottom-0'].map((position) => (
                <View
                  key={position}
                  style={tw.style(
                    'absolute left-0 h-2.5 w-2.5 rounded-full border border-background-default',
                    position,
                    fillsActive ? 'bg-icon-default' : 'bg-icon-muted',
                  )}
                />
              ))}
            </View>
          </Pressable>
        </>
      ) : null}

      {onSettingsPress ? (
        <Pressable
          style={({ pressed }) =>
            tw.style('ml-auto pl-3', pressed && 'opacity-70')
          }
          onPress={onSettingsPress}
          accessibilityRole="button"
          accessibilityLabel={strings('asset_overview.chart_settings.title')}
          testID={IndicatorBarSelectorsIDs.SETTINGS_BUTTON}
          hitSlop={8}
        >
          <Icon
            name={IconName.Setting}
            size={IconSize.Sm}
            className="text-icon-alternative"
          />
        </Pressable>
      ) : null}
    </>
  );

  if (isGlass) {
    return (
      <BoxGlass
        radiusClassName="rounded-full"
        containerStyle={tw.style('mx-4')}
        style={tw.style('flex-row items-center px-4 py-2')}
      >
        {items}
      </BoxGlass>
    );
  }

  return (
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      className="w-full border-y border-border-muted px-4 py-2"
    >
      {items}
    </Box>
  );
};

export default IndicatorBar;
