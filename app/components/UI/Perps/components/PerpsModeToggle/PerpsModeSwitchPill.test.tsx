import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { brandColor, darkTheme, lightTheme } from '@metamask/design-tokens';
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from '@testing-library/react-native';
import React from 'react';
import { type TextStyle } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import {
  LinearGradient as SvgLinearGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { ThemeContext } from '../../../../../util/theme';
import { AppThemeKey } from '../../../../../util/theme/models';
import {
  getPerpsProPillBorderGradientColors,
  getPerpsProPillGradientColors,
  PRO_PILL_BORDER_GRADIENT_END,
  PRO_PILL_BORDER_GRADIENT_LOCATIONS,
  PRO_PILL_BORDER_GRADIENT_START,
} from '../../constants/perpsModeColors';
import PerpsModeSwitchPill, {
  GLOW_TOTAL_MS,
  PRO_BORDER_WIDTH,
} from './PerpsModeSwitchPill';

jest.mock('../../../../../util/haptics');

const PILL_TEST_ID = 'mode-switch-pill';

const darkThemeContext = {
  colors: darkTheme.colors,
  themeAppearance: AppThemeKey.dark,
  typography: darkTheme.typography,
  shadows: darkTheme.shadows,
  brandColors: brandColor,
};

const renderPill = ({
  isPro = false,
  isDark = false,
  isCapsule = false,
  onSwitchRequest = jest.fn(),
}: {
  isPro?: boolean;
  isDark?: boolean;
  isCapsule?: boolean;
  onSwitchRequest?: () => void;
} = {}) => {
  const pill = (
    <PerpsModeSwitchPill
      currentModeLabel={isPro ? 'Pro' : 'Lite'}
      isPro={isPro}
      isCapsule={isCapsule}
      onSwitchRequest={onSwitchRequest}
      accessibilityLabel="Currently active mode"
      accessibilityHint="Switches mode"
      testID={PILL_TEST_ID}
    />
  );

  const view = render(
    isDark ? (
      <ThemeContext.Provider value={darkThemeContext}>
        {pill}
      </ThemeContext.Provider>
    ) : (
      pill
    ),
  );

  return { ...view, onSwitchRequest };
};

/** The gold stroke mounts once the pill has been measured. */
const layoutPill = () => {
  fireEvent(screen.getByTestId(`${PILL_TEST_ID}-shell`), 'layout', {
    nativeEvent: { layout: { width: 80, height: 40, x: 0, y: 0 } },
  });
};

/** Token colors resolved by the preset, so assertions stay theme-agnostic. */
const useTokenColors = () => {
  const { result } = renderHook(() => useTailwind());
  const tw = result.current;
  return {
    textDefault: (tw.style('text-default') as TextStyle).color,
  };
};

describe('PerpsModeSwitchPill', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('draws no outline on the Lite pill and uses the default text token', () => {
    const { textDefault } = useTokenColors();

    renderPill();

    expect(screen.getByTestId(PILL_TEST_ID)).toHaveStyle({ borderWidth: 0 });
    expect(screen.getByText('Lite')).toHaveStyle({ color: textDefault });
  });

  it.each([false, true])(
    'dims the pill without a pressed background when pressed (capsule: %s)',
    (isCapsule) => {
      renderPill({ isCapsule });

      act(() => {
        fireEvent(screen.getByTestId(PILL_TEST_ID), 'responderGrant', {
          nativeEvent: { touches: [] },
          persist: jest.fn(),
        });
      });

      expect(screen.getByTestId(PILL_TEST_ID)).toHaveStyle({ opacity: 0.7 });
      expect(screen.getByTestId(PILL_TEST_ID)).not.toHaveStyle({
        backgroundColor: lightTheme.colors.background.pressed,
      });
    },
  );

  it('outlines the Pro pill with a gold gradient in the glass sheen direction', () => {
    const { UNSAFE_getAllByType } = renderPill({ isPro: true });
    layoutPill();

    const stops = UNSAFE_getAllByType(Stop);
    const stroke = UNSAFE_getAllByType(Rect)[0];

    expect(screen.queryByTestId(`${PILL_TEST_ID}-border`)).toBeOnTheScreen();
    expect(screen.getByTestId(PILL_TEST_ID)).toHaveStyle({ borderWidth: 0 });
    expect(stops.map((stop) => stop.props.stopColor)).toEqual(
      getPerpsProPillBorderGradientColors(false),
    );
    expect(stops.map((stop) => stop.props.offset)).toEqual([
      ...PRO_PILL_BORDER_GRADIENT_LOCATIONS,
    ]);
    expect(stroke.props.stroke).toBe(`url(#${PILL_TEST_ID}-border-gradient)`);
    expect(stroke.props.strokeWidth).toBe(PRO_BORDER_WIDTH);
    expect(stroke.props.fill).toBe('none');
    expect(UNSAFE_getAllByType(SvgLinearGradient)[0].props).toEqual(
      expect.objectContaining({
        x1: PRO_PILL_BORDER_GRADIENT_START.x,
        y1: PRO_PILL_BORDER_GRADIENT_START.y,
        x2: PRO_PILL_BORDER_GRADIENT_END.x,
        y2: PRO_PILL_BORDER_GRADIENT_END.y,
      }),
    );
  });

  it.each([
    ['light', false],
    ['dark', true],
  ])('fills the Pro label with the %s-theme gold gradient', (_name, isDark) => {
    const { UNSAFE_getAllByType } = renderPill({ isPro: true, isDark });

    const gradients = UNSAFE_getAllByType(LinearGradient);

    expect(gradients[0].props.colors).toEqual(
      getPerpsProPillGradientColors(isDark),
    );
  });

  describe('capsule', () => {
    it('draws no outline on the Lite pill in the capsule', () => {
      renderPill({ isCapsule: true });

      expect(screen.getByTestId(PILL_TEST_ID)).toHaveStyle({
        borderWidth: 0,
        height: 40,
      });
    });

    it('leaves the outline to the pill, so the capsule draws no border of its own', () => {
      renderPill({ isCapsule: true });

      expect(screen.getByTestId(`${PILL_TEST_ID}-capsule`)).toHaveStyle({
        borderWidth: 0,
      });
    });

    it('keeps the Pro gold gradient outline in the capsule', () => {
      const { UNSAFE_getAllByType } = renderPill({
        isPro: true,
        isCapsule: true,
        isDark: true,
      });
      layoutPill();

      const stops = UNSAFE_getAllByType(Stop);

      expect(screen.getByTestId(PILL_TEST_ID)).toHaveStyle({ borderWidth: 0 });
      expect(stops.map((stop) => stop.props.stopColor)).toEqual(
        getPerpsProPillBorderGradientColors(true),
      );
    });
  });

  it('leaves the pill unfilled by a gradient in Lite mode', () => {
    const { UNSAFE_queryAllByType } = renderPill();

    expect(UNSAFE_queryAllByType(LinearGradient)).toHaveLength(0);
  });

  it('switches immediately while the glow animation finishes', async () => {
    jest.useFakeTimers();
    const { onSwitchRequest } = renderPill({ isPro: true });

    fireEvent.press(screen.getByTestId(PILL_TEST_ID));

    expect(onSwitchRequest).toHaveBeenCalledTimes(1);

    await act(async () => {
      jest.advanceTimersByTime(GLOW_TOTAL_MS);
    });

    expect(onSwitchRequest).toHaveBeenCalledTimes(1);
  });
});
