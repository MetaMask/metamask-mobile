/* eslint-disable @metamask/design-tokens/color-no-hex */
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react-native';
import SocialFiltersBottomSheet from './SocialFiltersBottomSheet';
import { DEFAULT_FILTERS } from './filterDefaults';
import type { SocialShellFilters } from './types';

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(() => false),
}));

jest.mock('../../../../../../locales/i18n', () => ({
  strings: (key: string) => key,
}));

jest.mock('react-native-gesture-handler', () => {
  const chainable = () => {
    const api: Record<string, unknown> = {};
    const returnApi = () => api;
    [
      'enabled',
      'onBegin',
      'onStart',
      'onUpdate',
      'onEnd',
      'onFinalize',
      'activeOffsetX',
      'failOffsetY',
      'hitSlop',
      'minDistance',
      'maxPointers',
    ].forEach((method) => {
      api[method] = jest.fn(returnApi);
    });
    return api;
  };

  return {
    Gesture: {
      Pan: jest.fn(chainable),
    },
    GestureDetector: ({ children }: { children: React.ReactNode }) => children,
    GestureHandlerRootView: ({ children }: { children: React.ReactNode }) =>
      children,
  };
});

jest.mock('react-native-reanimated', () => {
  const Reanimated = jest.requireActual('react-native-reanimated/mock');
  return Reanimated;
});

jest.mock('../../../../../util/theme', () => ({
  useTheme: () => ({
    colors: {
      background: { default: '#fff', muted: '#eee' },
      icon: { default: '#000' },
      overlay: { default: 'rgba(0,0,0,0.5)' },
    },
  }),
}));

jest.mock('@metamask/design-system-react-native', () => {
  const ReactActual = jest.requireActual('react') as typeof React;
  const {
    View,
    Text: RNText,
    ScrollView: RNScrollView,
    Pressable,
  } = jest.requireActual('react-native');
  return {
    ButtonIconSize: jest.requireActual('@metamask/design-system-react-native')
      .ButtonIconSize,
    BottomSheet: ({
      children,
      testID,
    }: {
      children: React.ReactNode;
      testID?: string;
    }) => ReactActual.createElement(View, { testID }, children),
    BottomSheetHeader: ({ children }: { children: React.ReactNode }) =>
      children as React.ReactElement,
    BottomSheetFooter: ({
      primaryButtonProps,
      secondaryButtonProps,
    }: {
      primaryButtonProps: {
        onPress: () => void;
        testID: string;
        children: string;
        style?: Record<string, unknown>;
      };
      secondaryButtonProps?: {
        onPress: () => void;
        testID: string;
        children: string;
        style?: Record<string, unknown>;
      };
      // The real footer applies `flex-1` first and merges the caller's style
      // after it, so forwarding `style` mirrors what the button receives.
    }) =>
      ReactActual.createElement(
        View,
        null,
        secondaryButtonProps
          ? ReactActual.createElement(
              Pressable,
              {
                onPress: secondaryButtonProps.onPress,
                testID: secondaryButtonProps.testID,
                style: [
                  { flexGrow: 1, flexBasis: '0%' },
                  secondaryButtonProps.style,
                ],
              },
              secondaryButtonProps.children,
            )
          : null,
        ReactActual.createElement(
          Pressable,
          {
            onPress: primaryButtonProps.onPress,
            testID: primaryButtonProps.testID,
            style: [{ flexGrow: 1, flexBasis: '0%' }, primaryButtonProps.style],
          },
          primaryButtonProps.children,
        ),
      ),
    Box: ({
      children,
      twClassName,
      testID,
    }: {
      children: React.ReactNode;
      twClassName?: string;
      testID?: string;
    }) => ReactActual.createElement(View, { testID }, children),
    ScrollView: ({ children }: { children: React.ReactNode }) =>
      ReactActual.createElement(RNScrollView, null, children),
    Text: ({ children }: { children: React.ReactNode }) =>
      ReactActual.createElement(RNText, null, children),
    TextColor: { TextAlternative: 'alt', TextDefault: 'default' },
    TextVariant: { BodyMd: 'body-md' },
    FontWeight: { Medium: 'medium' },
    ButtonSize: { Lg: 'lg' },
    ButtonsAlignment: { Horizontal: 'horizontal' },
    FilterButton: ({
      children,
      value,
      testID,
      onPress,
    }: {
      children: React.ReactNode;
      value: string;
      testID: string;
      onPress?: () => void;
    }) =>
      ReactActual.createElement(
        Pressable,
        { key: value, testID, onPress: onPress ?? (() => undefined) },
        children,
      ),
    FilterButtonGroup: ({
      children,
      onChange,
    }: {
      children: React.ReactNode;
      onChange?: (value: string) => void;
    }) =>
      ReactActual.Children.toArray(children).map((child) => {
        if (
          !ReactActual.isValidElement<{ value?: string; onPress?: () => void }>(
            child,
          )
        ) {
          return child;
        }
        const { value } = child.props;
        if (!value) {
          return child;
        }
        return ReactActual.cloneElement(child, {
          onPress: () => onChange?.(value),
        });
      }),
    FilterButtonSize: { Sm: 'sm', Lg: 'lg' },
    FilterButtonVariant: { Secondary: 'secondary' },
  };
});

describe('SocialFiltersBottomSheet', () => {
  const baseDraft: SocialShellFilters = { ...DEFAULT_FILTERS };

  it('renders the sheet title, Reset, and Apply', () => {
    render(
      <SocialFiltersBottomSheet
        tab="following"
        draft={baseDraft}
        onChange={jest.fn()}
        onApply={jest.fn()}
        onReset={jest.fn()}
        onClose={jest.fn()}
      />,
    );

    expect(screen.getByTestId('social-filters-bottom-sheet')).toBeOnTheScreen();
    expect(
      screen.getByTestId('social-filters-bottom-sheet-apply'),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId('social-filters-bottom-sheet-reset'),
    ).toBeOnTheScreen();
  });

  it('hides the Type section on the Leaderboard tab', () => {
    render(
      <SocialFiltersBottomSheet
        tab="leaderboard"
        draft={baseDraft}
        onChange={jest.fn()}
        onApply={jest.fn()}
        onReset={jest.fn()}
        onClose={jest.fn()}
      />,
    );

    expect(screen.queryByTestId('social-filters-type-all')).toBeNull();
    expect(screen.queryByTestId('social-filters-type-tokens')).toBeNull();
    expect(screen.queryByTestId('social-filters-type-predictions')).toBeNull();
  });

  it('renders the Type section on non-Leaderboard tabs', () => {
    render(
      <SocialFiltersBottomSheet
        tab="following"
        draft={baseDraft}
        onChange={jest.fn()}
        onApply={jest.fn()}
        onReset={jest.fn()}
        onClose={jest.fn()}
      />,
    );

    expect(screen.getByTestId('social-filters-type-all')).toBeOnTheScreen();
    expect(screen.getByTestId('social-filters-type-tokens')).toBeOnTheScreen();
  });

  it('hides the Time frame section on Following and Live', () => {
    render(
      <SocialFiltersBottomSheet
        tab="live"
        draft={baseDraft}
        onChange={jest.fn()}
        onApply={jest.fn()}
        onReset={jest.fn()}
        onClose={jest.fn()}
      />,
    );

    expect(screen.queryByTestId('social-filters-timeframe-7d')).toBeNull();
  });

  it('shows the Time frame section on Leaderboard only', () => {
    const { rerender } = render(
      <SocialFiltersBottomSheet
        tab="following"
        draft={baseDraft}
        onChange={jest.fn()}
        onApply={jest.fn()}
        onReset={jest.fn()}
        onClose={jest.fn()}
      />,
    );
    expect(screen.queryByTestId('social-filters-timeframe-7d')).toBeNull();

    rerender(
      <SocialFiltersBottomSheet
        tab="leaderboard"
        draft={baseDraft}
        onChange={jest.fn()}
        onApply={jest.fn()}
        onReset={jest.fn()}
        onClose={jest.fn()}
      />,
    );
    expect(screen.getByTestId('social-filters-timeframe-7d')).toBeOnTheScreen();
    expect(
      screen.getByTestId('social-filters-timeframe-30d'),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId('social-filters-timeframe-1h')).toBeNull();
    expect(screen.queryByTestId('social-filters-timeframe-24h')).toBeNull();
  });

  it('hides the Market cap and 24h volume sliders on the Leaderboard tab', () => {
    render(
      <SocialFiltersBottomSheet
        tab="leaderboard"
        draft={baseDraft}
        onChange={jest.fn()}
        onApply={jest.fn()}
        onReset={jest.fn()}
        onClose={jest.fn()}
      />,
    );

    expect(screen.queryByTestId('social-filters-market_cap-slider')).toBeNull();
    expect(screen.queryByTestId('social-filters-volume_24h-slider')).toBeNull();
  });

  it('shows the Following cohort chip on Leaderboard but not Following or Live', () => {
    const { rerender } = render(
      <SocialFiltersBottomSheet
        tab="following"
        draft={baseDraft}
        onChange={jest.fn()}
        onApply={jest.fn()}
        onReset={jest.fn()}
        onClose={jest.fn()}
      />,
    );
    expect(screen.queryByTestId('social-filters-cohort-all')).toBeNull();
    expect(screen.queryByTestId('social-filters-cohort-following')).toBeNull();
    expect(screen.queryByTestId('social-filters-cohort-shrimp')).toBeNull();
    expect(screen.queryByTestId('social-filters-cohort-dolphin')).toBeNull();
    expect(screen.queryByTestId('social-filters-cohort-whale')).toBeNull();

    rerender(
      <SocialFiltersBottomSheet
        tab="live"
        draft={baseDraft}
        onChange={jest.fn()}
        onApply={jest.fn()}
        onReset={jest.fn()}
        onClose={jest.fn()}
      />,
    );
    expect(screen.queryByTestId('social-filters-cohort-all')).toBeNull();
    expect(screen.queryByTestId('social-filters-cohort-following')).toBeNull();
    expect(screen.queryByTestId('social-filters-cohort-shrimp')).toBeNull();
    expect(screen.queryByTestId('social-filters-cohort-dolphin')).toBeNull();
    expect(screen.queryByTestId('social-filters-cohort-whale')).toBeNull();

    rerender(
      <SocialFiltersBottomSheet
        tab="leaderboard"
        draft={baseDraft}
        onChange={jest.fn()}
        onApply={jest.fn()}
        onReset={jest.fn()}
        onClose={jest.fn()}
      />,
    );
    expect(
      screen.getByTestId('social-filters-cohort-following'),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId('social-filters-cohort-verified')).toBeNull();
  });

  it('sizes Reset by its label and lets Apply take the remaining width', () => {
    render(
      <SocialFiltersBottomSheet
        tab="following"
        draft={baseDraft}
        onChange={jest.fn()}
        onApply={jest.fn()}
        onReset={jest.fn()}
        onClose={jest.fn()}
      />,
    );

    expect(screen.getByTestId('social-filters-bottom-sheet-reset')).toHaveStyle(
      {
        flexGrow: 0,
        flexShrink: 1,
        flexBasis: 'auto',
      },
    );
    expect(screen.getByTestId('social-filters-bottom-sheet-apply')).toHaveStyle(
      {
        flexGrow: 1,
      },
    );
  });

  it('calls onApply when Apply is tapped', () => {
    const onApply = jest.fn();
    render(
      <SocialFiltersBottomSheet
        tab="following"
        draft={baseDraft}
        onChange={jest.fn()}
        onApply={onApply}
        onReset={jest.fn()}
        onClose={jest.fn()}
      />,
    );

    fireEvent.press(screen.getByTestId('social-filters-bottom-sheet-apply'));

    expect(onApply).toHaveBeenCalledTimes(1);
  });

  it('calls onReset when Reset is tapped', () => {
    const onReset = jest.fn();
    render(
      <SocialFiltersBottomSheet
        tab="following"
        draft={baseDraft}
        onChange={jest.fn()}
        onApply={jest.fn()}
        onReset={onReset}
        onClose={jest.fn()}
      />,
    );

    fireEvent.press(screen.getByTestId('social-filters-bottom-sheet-reset'));

    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it('calls onChange with the new type when a Type chip is tapped', () => {
    const onChange = jest.fn();
    render(
      <SocialFiltersBottomSheet
        tab="following"
        draft={baseDraft}
        onChange={onChange}
        onApply={jest.fn()}
        onReset={jest.fn()}
        onClose={jest.fn()}
      />,
    );

    fireEvent.press(screen.getByTestId('social-filters-type-tokens'));

    expect(onChange).toHaveBeenCalledWith({ type: 'tokens' });
  });

  it('hides Market cap and 24h volume on Following and Live', () => {
    const { rerender } = render(
      <SocialFiltersBottomSheet
        tab="following"
        draft={baseDraft}
        onChange={jest.fn()}
        onApply={jest.fn()}
        onReset={jest.fn()}
        onClose={jest.fn()}
      />,
    );

    expect(screen.queryByTestId('social-filters-market_cap-slider')).toBeNull();
    expect(screen.queryByTestId('social-filters-volume_24h-slider')).toBeNull();

    rerender(
      <SocialFiltersBottomSheet
        tab="live"
        draft={baseDraft}
        onChange={jest.fn()}
        onApply={jest.fn()}
        onReset={jest.fn()}
        onClose={jest.fn()}
      />,
    );

    expect(screen.queryByTestId('social-filters-market_cap-slider')).toBeNull();
    expect(screen.queryByTestId('social-filters-volume_24h-slider')).toBeNull();
  });

  it('calls onClose when the backdrop is pressed', () => {
    const onClose = jest.fn();
    render(
      <SocialFiltersBottomSheet
        tab="following"
        draft={baseDraft}
        onChange={jest.fn()}
        onApply={jest.fn()}
        onReset={jest.fn()}
        onClose={onClose}
      />,
    );

    fireEvent.press(screen.getByTestId('social-filters-bottom-sheet-backdrop'));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('hides Network chips on every tab', () => {
    render(
      <SocialFiltersBottomSheet
        tab="live"
        draft={baseDraft}
        onChange={jest.fn()}
        onApply={jest.fn()}
        onReset={jest.fn()}
        onClose={jest.fn()}
      />,
    );

    expect(screen.queryByTestId('social-filters-network-all')).toBeNull();
  });

  it('shows Positions on Trending, Following, and Live', () => {
    const { rerender } = render(
      <SocialFiltersBottomSheet
        tab="trending"
        draft={baseDraft}
        onChange={jest.fn()}
        onApply={jest.fn()}
        onReset={jest.fn()}
        onClose={jest.fn()}
      />,
    );

    expect(
      screen.getByTestId('social-filters-positions-all'),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId('social-filters-positions-open'),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId('social-filters-positions-closed'),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId('social-filters-type-predictions')).toBeNull();
    expect(
      screen.queryByTestId('social-filters-verification-verified'),
    ).toBeNull();
    expect(screen.queryByTestId('social-filters-market_cap-slider')).toBeNull();

    rerender(
      <SocialFiltersBottomSheet
        tab="following"
        draft={baseDraft}
        onChange={jest.fn()}
        onApply={jest.fn()}
        onReset={jest.fn()}
        onClose={jest.fn()}
      />,
    );

    expect(
      screen.getByTestId('social-filters-positions-open'),
    ).toBeOnTheScreen();

    rerender(
      <SocialFiltersBottomSheet
        tab="live"
        draft={baseDraft}
        onChange={jest.fn()}
        onApply={jest.fn()}
        onReset={jest.fn()}
        onClose={jest.fn()}
      />,
    );

    expect(
      screen.getByTestId('social-filters-positions-closed'),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId('social-filters-cohort-following')).toBeNull();

    rerender(
      <SocialFiltersBottomSheet
        tab="leaderboard"
        draft={baseDraft}
        onChange={jest.fn()}
        onApply={jest.fn()}
        onReset={jest.fn()}
        onClose={jest.fn()}
      />,
    );

    expect(screen.queryByTestId('social-filters-positions-open')).toBeNull();
  });

  it.each(['trending', 'following', 'live'] as const)(
    'shows Win rate and Position amount on %s',
    (tab) => {
      render(
        <SocialFiltersBottomSheet
          tab={tab}
          draft={baseDraft}
          onChange={jest.fn()}
          onApply={jest.fn()}
          onReset={jest.fn()}
          onClose={jest.fn()}
        />,
      );

      ['all', '25', '50', '75'].forEach((id) => {
        expect(
          screen.getByTestId(`social-filters-win-rate-${id}`),
        ).toBeOnTheScreen();
      });
      ['all', '100', '1000', '10000'].forEach((id) => {
        expect(
          screen.getByTestId(`social-filters-position-size-${id}`),
        ).toBeOnTheScreen();
      });
    },
  );

  it('hides Win rate and Position amount on Leaderboard', () => {
    render(
      <SocialFiltersBottomSheet
        tab="leaderboard"
        draft={baseDraft}
        onChange={jest.fn()}
        onApply={jest.fn()}
        onReset={jest.fn()}
        onClose={jest.fn()}
      />,
    );

    expect(screen.queryByTestId('social-filters-win-rate-all')).toBeNull();
    expect(screen.queryByTestId('social-filters-position-size-all')).toBeNull();
  });

  it('calls onChange with the new thresholds when their chips are tapped', () => {
    const onChange = jest.fn();
    render(
      <SocialFiltersBottomSheet
        tab="live"
        draft={baseDraft}
        onChange={onChange}
        onApply={jest.fn()}
        onReset={jest.fn()}
        onClose={jest.fn()}
      />,
    );

    fireEvent.press(screen.getByTestId('social-filters-win-rate-75'));
    fireEvent.press(screen.getByTestId('social-filters-position-size-10000'));

    expect(onChange).toHaveBeenCalledWith({ minWinRate: '75' });
    expect(onChange).toHaveBeenCalledWith({ minPositionSize: '10000' });
  });

  it('omits Predictions and Verification on Following', () => {
    render(
      <SocialFiltersBottomSheet
        tab="following"
        draft={baseDraft}
        onChange={jest.fn()}
        onApply={jest.fn()}
        onReset={jest.fn()}
        onClose={jest.fn()}
      />,
    );

    expect(screen.queryByTestId('social-filters-type-predictions')).toBeNull();
    expect(
      screen.queryByTestId('social-filters-verification-verified'),
    ).toBeNull();
  });

  it('omits KOL from Traders chips', () => {
    render(
      <SocialFiltersBottomSheet
        tab="leaderboard"
        draft={baseDraft}
        onChange={jest.fn()}
        onApply={jest.fn()}
        onReset={jest.fn()}
        onClose={jest.fn()}
      />,
    );

    expect(screen.queryByTestId('social-filters-cohort-kol')).toBeNull();
  });
});
