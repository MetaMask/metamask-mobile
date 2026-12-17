import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { IconColor, TextColor } from '@metamask/design-system-react-native';
import { lightTheme } from '@metamask/design-tokens';
import { render, screen } from '@testing-library/react-native';

import { colorWithOpacity } from '../../../util/colors/colorWithOpacity';
import CapsuleGlass, {
  CAPSULE_GLASS_SELECTED_TINT_OPACITY,
  getCapsuleGlassIconColor,
  getCapsuleGlassTextColor,
} from './CapsuleGlass';

const mockUseLiquidGlass = jest.fn();
jest.mock('../../hooks/useLiquidGlass', () => ({
  useLiquidGlass: () => mockUseLiquidGlass(),
}));

const mockGlassView = jest.fn();
jest.mock('expo-glass-effect', () => {
  const { View } = jest.requireActual('react-native');
  return {
    GlassView: (props: { children?: React.ReactNode; testID?: string }) => {
      mockGlassView(props);
      return <View testID={props.testID}>{props.children}</View>;
    },
  };
});

const mockBlurView = jest.fn();
jest.mock('expo-blur', () => {
  const { View } = jest.requireActual('react-native');
  return {
    BlurView: (props: { children?: React.ReactNode; testID?: string }) => {
      mockBlurView(props);
      return <View testID={props.testID}>{props.children}</View>;
    },
  };
});

const CAPSULE_TEST_ID = 'glass-capsule';

describe('CapsuleGlass', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('draws Liquid Glass in the app theme when glass is enabled', () => {
    mockUseLiquidGlass.mockReturnValue({
      isGlassEnabled: true,
      glassColorScheme: 'dark',
      isBlurEnabled: false,
      blurTint: 'systemChromeMaterialDark',
    });

    render(
      <CapsuleGlass testID={CAPSULE_TEST_ID}>
        <Text>child</Text>
      </CapsuleGlass>,
    );

    expect(screen.getByTestId(CAPSULE_TEST_ID)).toBeOnTheScreen();
    expect(screen.getByText('child')).toBeOnTheScreen();
    expect(mockGlassView).toHaveBeenCalledWith(
      expect.objectContaining({
        glassEffectStyle: 'regular',
        colorScheme: 'dark',
        isInteractive: true,
      }),
    );
  });

  it('blurs the capsule on iOS without Liquid Glass', () => {
    mockUseLiquidGlass.mockReturnValue({
      isGlassEnabled: false,
      glassColorScheme: 'light',
      isBlurEnabled: true,
      blurTint: 'systemChromeMaterialLight',
    });

    render(
      <CapsuleGlass testID={CAPSULE_TEST_ID}>
        <Text>child</Text>
      </CapsuleGlass>,
    );

    expect(screen.getByTestId(CAPSULE_TEST_ID)).toBeOnTheScreen();
    expect(screen.getByText('child')).toBeOnTheScreen();
    expect(mockGlassView).not.toHaveBeenCalled();
    expect(mockBlurView).toHaveBeenCalledWith(
      expect.objectContaining({ tint: 'systemChromeMaterialLight' }),
    );
  });

  it('falls back to a plain capsule when glass is unavailable', () => {
    mockUseLiquidGlass.mockReturnValue({
      isGlassEnabled: false,
      glassColorScheme: 'light',
      isBlurEnabled: false,
      blurTint: 'systemChromeMaterialLight',
    });

    render(
      <CapsuleGlass testID={CAPSULE_TEST_ID}>
        <Text>child</Text>
      </CapsuleGlass>,
    );

    expect(screen.getByTestId(CAPSULE_TEST_ID)).toBeOnTheScreen();
    expect(screen.getByText('child')).toBeOnTheScreen();
    expect(mockGlassView).not.toHaveBeenCalled();
    expect(mockBlurView).not.toHaveBeenCalled();
  });

  it('applies the non-glass classes only where the capsule is bordered', () => {
    mockUseLiquidGlass.mockReturnValue({
      isGlassEnabled: false,
      glassColorScheme: 'light',
      isBlurEnabled: false,
      blurTint: 'systemChromeMaterialLight',
    });

    render(
      <CapsuleGlass testID={CAPSULE_TEST_ID} nonGlassClassName="px-3">
        <Text>child</Text>
      </CapsuleGlass>,
    );

    expect(screen.getByTestId(CAPSULE_TEST_ID)).toHaveStyle({
      paddingLeft: 12,
      paddingRight: 12,
    });

    mockUseLiquidGlass.mockReturnValue({
      isGlassEnabled: true,
      glassColorScheme: 'light',
      isBlurEnabled: false,
      blurTint: 'systemChromeMaterialLight',
    });

    render(
      <CapsuleGlass testID={CAPSULE_TEST_ID} nonGlassClassName="px-3">
        <Text>child</Text>
      </CapsuleGlass>,
    );

    expect(mockGlassView).toHaveBeenCalledWith(
      expect.objectContaining({
        style: expect.not.objectContaining({ paddingLeft: 12 }),
      }),
    );
  });

  describe('className', () => {
    beforeEach(() => {
      mockUseLiquidGlass.mockReturnValue({
        isGlassEnabled: false,
        glassColorScheme: 'light',
        isBlurEnabled: false,
        blurTint: 'systemChromeMaterialLight',
      });
    });

    it('applies className to the capsule', () => {
      render(<CapsuleGlass testID={CAPSULE_TEST_ID} className="mt-4" />);

      expect(
        StyleSheet.flatten(screen.getByTestId(CAPSULE_TEST_ID).props.style),
      ).toEqual(expect.objectContaining({ marginTop: 16 }));
    });
  });

  describe('isSelected', () => {
    it('applies inverted neutral frosted tintColor on native Liquid Glass when selected', () => {
      mockUseLiquidGlass.mockReturnValue({
        isGlassEnabled: true,
        glassColorScheme: 'dark',
        isBlurEnabled: false,
        blurTint: 'systemChromeMaterialDark',
      });

      render(
        <CapsuleGlass testID={CAPSULE_TEST_ID} isSelected>
          <Text>selected</Text>
        </CapsuleGlass>,
      );

      expect(mockGlassView).toHaveBeenCalledWith(
        expect.objectContaining({
          glassEffectStyle: 'regular',
          colorScheme: 'dark',
          isInteractive: true,
          tintColor: colorWithOpacity(
            lightTheme.colors.icon.default,
            CAPSULE_GLASS_SELECTED_TINT_OPACITY,
          ),
        }),
      );
    });

    it('omits tintColor on native Liquid Glass when unselected', () => {
      mockUseLiquidGlass.mockReturnValue({
        isGlassEnabled: true,
        glassColorScheme: 'dark',
        isBlurEnabled: false,
        blurTint: 'systemChromeMaterialDark',
      });

      render(
        <CapsuleGlass testID={CAPSULE_TEST_ID} isSelected={false}>
          <Text>unselected</Text>
        </CapsuleGlass>,
      );

      expect(mockGlassView).toHaveBeenCalledTimes(1);
      expect(mockGlassView.mock.calls[0][0].tintColor).toBeUndefined();
      expect('tintColor' in mockGlassView.mock.calls[0][0]).toBe(false);
    });

    it('renders a borderless inverted neutral capsule on non-glass fallbacks when selected', () => {
      mockUseLiquidGlass.mockReturnValue({
        isGlassEnabled: false,
        glassColorScheme: 'light',
        isBlurEnabled: true,
        blurTint: 'systemChromeMaterialLight',
      });

      render(
        <CapsuleGlass testID={CAPSULE_TEST_ID} isSelected>
          <Text>selected</Text>
        </CapsuleGlass>,
      );

      expect(mockGlassView).not.toHaveBeenCalled();
      expect(mockBlurView).not.toHaveBeenCalled();
      const style = StyleSheet.flatten(
        screen.getByTestId(CAPSULE_TEST_ID).props.style,
      );
      expect(style.backgroundColor).toBe(lightTheme.colors.icon.default);
      expect(style.borderWidth).toBeUndefined();
    });

    it('returns inverse foreground tokens when selected and default tokens when unselected', () => {
      expect(getCapsuleGlassTextColor(true)).toBe(TextColor.InfoInverse);
      expect(getCapsuleGlassTextColor(false)).toBe(TextColor.TextDefault);
      expect(getCapsuleGlassIconColor(true)).toBe(IconColor.IconInverse);
      expect(getCapsuleGlassIconColor(false)).toBe(IconColor.IconDefault);
    });
  });
});
