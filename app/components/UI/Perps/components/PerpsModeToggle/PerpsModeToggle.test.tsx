import React from 'react';
import { act, render, fireEvent } from '@testing-library/react-native';
import {
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
  PerpsMode,
} from '@metamask/perps-controller';
import PerpsModeToggle from './PerpsModeToggle';
import { PerpsModeToggleSelectorsIDs } from '../../Perps.testIds';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { ImpactMoment, playImpact } from '../../../../../util/haptics';
import { GLOW_TOTAL_MS } from './PerpsModeSwitchPill';
import { PERPS_MODE_ANALYTICS_PROPERTY } from '../../utils/perpsModeAnalytics';

const mockTrack = jest.fn();
jest.mock('../../hooks/usePerpsEventTracking', () => ({
  usePerpsEventTracking: () => ({ track: mockTrack }),
}));

jest.mock('../../../../../util/haptics');

jest.mock('../../../../../../locales/i18n', () => ({
  strings: jest.fn((key: string, params?: { mode?: string }) => {
    const translations: Record<string, string> = {
      'perps.mode.lite': 'Lite',
      'perps.mode.pro': 'Pro',
      'perps.mode.active_pill_accessibility_label': `Currently ${params?.mode ?? ''} mode`,
      'perps.mode.active_pill_accessibility_hint': `Switches to ${params?.mode ?? ''} mode`,
    };
    return translations[key] || key;
  }),
}));

jest.mock('@metamask/design-system-react-native', () => {
  const ReactActual = jest.requireActual('react');
  const { View, TouchableOpacity, Text } = jest.requireActual('react-native');
  return {
    ButtonBaseSize: { Sm: 'sm', Md: 'md', Lg: 'lg' },
    ButtonBase: ({
      children,
      testID,
      onPress,
      disabled,
      accessibilityLabel,
      accessibilityHint,
      style,
    }: {
      children: React.ReactNode;
      testID?: string;
      onPress?: () => void;
      disabled?: boolean;
      accessibilityLabel?: string;
      accessibilityHint?: string;
      style?: Record<string, unknown>;
    }) => (
      <TouchableOpacity
        testID={testID}
        onPress={onPress}
        disabled={disabled}
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
        style={style}
      >
        <Text>{children}</Text>
      </TouchableOpacity>
    ),
    Box: ({
      children,
      onLayout,
      ...props
    }: {
      children?: React.ReactNode;
      onLayout?: () => void;
    }) => (
      <View onLayout={onLayout} {...props}>
        {children}
      </View>
    ),
  };
});

jest.mock('@metamask/design-system-twrnc-preset', () => ({
  useTailwind: () => ({
    style: (...args: unknown[]) => args,
  }),
}));

jest.mock('@react-native-masked-view/masked-view', () => {
  const { View } = jest.requireActual('react-native');
  return ({
    children,
    maskElement,
  }: {
    children?: React.ReactNode;
    maskElement?: React.ReactNode;
  }) => (
    <View>
      {maskElement}
      {children}
    </View>
  );
});

jest.mock('react-native-linear-gradient', () => {
  const { View } = jest.requireActual('react-native');
  return ({ children }: { children?: React.ReactNode }) => (
    <View>{children}</View>
  );
});

describe('PerpsModeToggle', () => {
  beforeEach(() => {
    mockTrack.mockClear();
    jest.mocked(playImpact).mockClear();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('renders only the active mode as a single pill', () => {
    const { getByTestId, queryByTestId, getAllByText } = render(
      <PerpsModeToggle mode={PerpsMode.Pro} onChange={jest.fn()} />,
    );

    expect(
      getByTestId(PerpsModeToggleSelectorsIDs.PRO_SEGMENT),
    ).toBeOnTheScreen();
    expect(queryByTestId(PerpsModeToggleSelectorsIDs.LITE_SEGMENT)).toBeNull();
    expect(getAllByText('Pro').length).toBeGreaterThan(0);
  });

  it.each([
    [PerpsMode.Pro, PerpsModeToggleSelectorsIDs.PRO_SEGMENT],
    [PerpsMode.Lite, PerpsModeToggleSelectorsIDs.LITE_SEGMENT],
  ])(
    'pins a minimum width in %s so the label swap cannot resize the pill',
    (mode, segmentTestID) => {
      const { getByTestId } = render(
        <PerpsModeToggle mode={mode} onChange={jest.fn()} />,
      );

      expect(getByTestId(segmentTestID)).toHaveStyle({ minWidth: 56 });
    },
  );

  it('requests the opposite mode and tracks it with the source after the switch is applied', async () => {
    jest.useFakeTimers();
    const onChange = jest.fn();
    const { getByTestId } = render(
      <PerpsModeToggle
        mode={PerpsMode.Pro}
        onChange={onChange}
        source={PERPS_EVENT_VALUE.SOURCE.PERP_ASSET_SCREEN}
      />,
    );

    await act(async () => {
      fireEvent.press(getByTestId(PerpsModeToggleSelectorsIDs.PRO_SEGMENT));
    });

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(PerpsMode.Lite);

    expect(getByTestId(PerpsModeToggleSelectorsIDs.PRO_SEGMENT)).toBeDisabled();
    await act(async () => {
      jest.advanceTimersByTime(GLOW_TOTAL_MS);
    });
    expect(
      getByTestId(PerpsModeToggleSelectorsIDs.PRO_SEGMENT),
    ).not.toBeDisabled();

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(mockTrack).toHaveBeenCalledTimes(1);
    expect(mockTrack).toHaveBeenCalledWith(
      MetaMetricsEvents.PERPS_UI_INTERACTION,
      {
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
          PERPS_EVENT_VALUE.INTERACTION_TYPE.BUTTON_CLICKED,
        [PERPS_MODE_ANALYTICS_PROPERTY]: PerpsMode.Lite,
        [PERPS_EVENT_PROPERTY.SOURCE]:
          PERPS_EVENT_VALUE.SOURCE.PERP_ASSET_SCREEN,
      },
    );
  });

  it('omits the source property when no source is provided', async () => {
    jest.useFakeTimers();
    const { getByTestId } = render(
      <PerpsModeToggle mode={PerpsMode.Lite} onChange={jest.fn()} />,
    );

    await act(async () => {
      fireEvent.press(getByTestId(PerpsModeToggleSelectorsIDs.LITE_SEGMENT));
    });
    await act(async () => {
      jest.advanceTimersByTime(GLOW_TOTAL_MS);
    });

    expect(mockTrack).toHaveBeenCalledWith(
      MetaMetricsEvents.PERPS_UI_INTERACTION,
      {
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
          PERPS_EVENT_VALUE.INTERACTION_TYPE.BUTTON_CLICKED,
        [PERPS_MODE_ANALYTICS_PROPERTY]: PerpsMode.Pro,
      },
    );
  });

  it('does not track when onChange reports the mode was not applied', async () => {
    jest.useFakeTimers();
    const onChange = jest.fn().mockResolvedValue(false);
    const { getByTestId } = render(
      <PerpsModeToggle mode={PerpsMode.Lite} onChange={onChange} />,
    );

    await act(async () => {
      fireEvent.press(getByTestId(PerpsModeToggleSelectorsIDs.LITE_SEGMENT));
    });
    await act(async () => {
      jest.advanceTimersByTime(GLOW_TOTAL_MS);
    });

    expect(onChange).toHaveBeenCalledWith(PerpsMode.Pro);
    expect(mockTrack).not.toHaveBeenCalled();
  });

  it('does not play a haptic when enableHaptics is omitted', async () => {
    jest.useFakeTimers();
    const { getByTestId } = render(
      <PerpsModeToggle mode={PerpsMode.Lite} onChange={jest.fn()} />,
    );

    await act(async () => {
      fireEvent.press(getByTestId(PerpsModeToggleSelectorsIDs.LITE_SEGMENT));
    });
    await act(async () => {
      jest.advanceTimersByTime(GLOW_TOTAL_MS);
    });

    expect(playImpact).not.toHaveBeenCalled();
  });

  it('plays TabChange as soon as a switch is applied', async () => {
    jest.useFakeTimers();
    const onChange = jest.fn();
    const { getByTestId } = render(
      <PerpsModeToggle
        mode={PerpsMode.Pro}
        onChange={onChange}
        enableHaptics
      />,
    );

    await act(async () => {
      fireEvent.press(getByTestId(PerpsModeToggleSelectorsIDs.PRO_SEGMENT));
    });

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(playImpact).toHaveBeenCalledTimes(1);
    expect(playImpact).toHaveBeenCalledWith(ImpactMoment.TabChange);

    // Drain the shimmer timer so it cannot leak into later tests.
    await act(async () => {
      jest.advanceTimersByTime(GLOW_TOTAL_MS);
    });

    expect(playImpact).toHaveBeenCalledTimes(1);
  });

  it('keeps haptics silent when the mode switch is not applied', async () => {
    jest.useFakeTimers();
    const onChange = jest.fn().mockResolvedValue(false);
    const { getByTestId } = render(
      <PerpsModeToggle
        mode={PerpsMode.Pro}
        onChange={onChange}
        enableHaptics
      />,
    );

    fireEvent.press(getByTestId(PerpsModeToggleSelectorsIDs.PRO_SEGMENT));

    await act(async () => {
      jest.advanceTimersByTime(GLOW_TOTAL_MS);
      await Promise.resolve();
    });

    expect(onChange).toHaveBeenCalledWith(PerpsMode.Lite);
    expect(playImpact).not.toHaveBeenCalled();
  });

  it('exposes VoiceOver label and hint for the active Pro pill', () => {
    const { getByTestId } = render(
      <PerpsModeToggle mode={PerpsMode.Pro} onChange={jest.fn()} />,
    );

    const pill = getByTestId(PerpsModeToggleSelectorsIDs.PRO_SEGMENT);
    expect(pill.props.accessibilityLabel).toBe('Currently Pro mode');
    expect(pill.props.accessibilityHint).toBe('Switches to Lite mode');
  });

  it('exposes VoiceOver label and hint for the active Lite pill', () => {
    const { getByTestId } = render(
      <PerpsModeToggle mode={PerpsMode.Lite} onChange={jest.fn()} />,
    );

    const pill = getByTestId(PerpsModeToggleSelectorsIDs.LITE_SEGMENT);
    expect(pill.props.accessibilityLabel).toBe('Currently Lite mode');
    expect(pill.props.accessibilityHint).toBe('Switches to Pro mode');
  });
});
