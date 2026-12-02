import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { fireEvent, render, within } from '@testing-library/react-native';
import { IconName } from '@metamask/design-system-react-native';
import { makeMutable } from 'react-native-reanimated';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import HeaderStandardGlass from './HeaderStandardGlass';
import { useIsNativeHeader } from '../../../components/hooks/useNativeHeader';
import { FLOATING_HEADER_FADE_TEST_ID } from '../HeaderGlass';
import { backdropFadeOpacity } from '../HeaderGlass/test-utils';

jest.mock('../CapsuleGlass', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({ children }: { children: React.ReactNode }) => (
      <View testID="capsule">{children}</View>
    ),
  };
});

jest.mock('../../../components/hooks/useNativeHeader', () => ({
  useIsNativeHeader: jest.fn(() => false),
  useNativeHeader: jest.fn(() => true),
}));

const mockNativeHeader = jest.fn();
jest.mock('./HeaderStandardNative', () => ({
  __esModule: true,
  default: (props: unknown) => {
    mockNativeHeader(props);
    return null;
  },
}));

const Stack = createNativeStackNavigator();

const renderInStack = (ui: React.ReactElement) => {
  const Screen = () => ui;
  return render(
    <NavigationContainer>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Screen" component={Screen} />
      </Stack.Navigator>
    </NavigationContainer>,
  );
};

describe('HeaderStandardGlass', () => {
  beforeEach(() => {
    jest.mocked(useIsNativeHeader).mockReturnValue(false);
    mockNativeHeader.mockClear();
  });

  it('overrides the header horizontal padding to px-4', () => {
    const { getByTestId } = render(
      <HeaderStandardGlass title="Accounts" testID="header" />,
    );

    expect(StyleSheet.flatten(getByTestId('header').props.style)).toEqual(
      expect.objectContaining({ paddingLeft: 16, paddingRight: 16 }),
    );
  });

  it('lets a caller px-* in className override the px-4 default', () => {
    const { getByTestId } = render(
      <HeaderStandardGlass title="Accounts" testID="header" className="px-6" />,
    );

    expect(StyleSheet.flatten(getByTestId('header').props.style)).toEqual(
      expect.objectContaining({ paddingLeft: 24, paddingRight: 24 }),
    );
  });

  it('keeps caller layout classes when forcing px-4', () => {
    const { getByTestId } = render(
      <HeaderStandardGlass
        title="Accounts"
        testID="header"
        twClassName="min-h-14 h-auto"
      />,
    );

    expect(StyleSheet.flatten(getByTestId('header').props.style)).toEqual(
      expect.objectContaining({
        paddingLeft: 16,
        paddingRight: 16,
        minHeight: 56,
      }),
    );
  });

  it('renders the plain MMDS header when glass is off', () => {
    const { getByText, getByTestId, queryByTestId } = render(
      <HeaderStandardGlass
        title="Accounts"
        subtitle="3 accounts"
        onBack={jest.fn()}
        backButtonProps={{ testID: 'back' }}
        isGlass={false}
      />,
    );

    expect(getByText('Accounts')).toBeOnTheScreen();
    expect(getByText('3 accounts')).toBeOnTheScreen();
    expect(getByTestId('back')).toBeOnTheScreen();
    expect(queryByTestId('capsule')).toBeNull();
    expect(queryByTestId(FLOATING_HEADER_FADE_TEST_ID)).toBeNull();
  });

  it('renders children in place of the title', () => {
    const { getByText, queryByText } = render(
      <HeaderStandardGlass title="Accounts">
        <Text>Custom title</Text>
      </HeaderStandardGlass>,
    );

    expect(getByText('Custom title')).toBeOnTheScreen();
    expect(queryByText('Accounts')).not.toBeOnTheScreen();
  });

  it('floats the header on its backdrop with its icons in capsules', () => {
    const onBack = jest.fn();
    const { getByText, getByTestId, getAllByTestId } = render(
      <HeaderStandardGlass
        title="Accounts"
        onBack={onBack}
        backButtonProps={{ testID: 'back' }}
        endButtonIconProps={[
          { iconName: IconName.Search, onPress: jest.fn(), testID: 'search' },
          {
            iconName: IconName.MoreVertical,
            onPress: jest.fn(),
            testID: 'more',
          },
        ]}
      />,
    );

    expect(getByText('Accounts')).toBeOnTheScreen();
    expect(getByTestId(FLOATING_HEADER_FADE_TEST_ID)).toBeOnTheScreen();
    expect(getAllByTestId('capsule')).toHaveLength(3);
    expect(
      getAllByTestId(/^(search|more)$/).map((icon) => icon.props.testID),
    ).toEqual(['more', 'search']);

    fireEvent.press(getByTestId('back'));

    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it.each([
    [0, 0],
    [128, 1],
  ])('fades the backdrop with scrollY at %ipx', (offset, opacity) => {
    const { getByTestId } = render(
      <HeaderStandardGlass title="Accounts" scrollY={makeMutable(offset)} />,
    );

    expect(backdropFadeOpacity(getByTestId(FLOATING_HEADER_FADE_TEST_ID))).toBe(
      opacity,
    );
  });

  it('drops the backdrop for none', () => {
    const { queryByTestId } = render(
      <HeaderStandardGlass title="Accounts" backdrop="none" />,
    );

    expect(queryByTestId(FLOATING_HEADER_FADE_TEST_ID)).toBeNull();
  });

  it('passes custom accessories through', () => {
    const { getByText, queryByTestId } = render(
      <HeaderStandardGlass
        title="Accounts"
        startAccessory={<Text>Start</Text>}
        endAccessory={<Text>End</Text>}
      />,
    );

    expect(getByText('Start')).toBeOnTheScreen();
    expect(getByText('End')).toBeOnTheScreen();
    expect(queryByTestId('capsule')).toBeNull();
  });

  it('seats a lone close button in a capsule', () => {
    const { getByTestId } = render(
      <HeaderStandardGlass
        title="Accounts"
        onClose={jest.fn()}
        closeButtonProps={{ testID: 'close' }}
      />,
    );

    expect(within(getByTestId('capsule')).getByTestId('close')).toBeTruthy();
  });

  it('reports the floating header layout so the screen can inset its content', () => {
    const onLayout = jest.fn();
    const { getByTestId } = render(
      <HeaderStandardGlass
        title="Accounts"
        onLayout={onLayout}
        testID="header"
      />,
    );
    const event = { nativeEvent: { layout: { height: 103 } } };

    fireEvent(getByTestId('header'), 'layout', event);

    expect(onLayout).toHaveBeenCalledWith(event);
  });

  describe('native bar', () => {
    beforeEach(() => {
      jest.mocked(useIsNativeHeader).mockReturnValue(true);
    });

    const screenHeader = (
      <HeaderStandardGlass
        title="Settings"
        onBack={jest.fn()}
        backButtonProps={{ testID: 'back' }}
        isFloating={false}
        includesTopInset
        isNativeHeaderEnabled
      />
    );

    it('hands a screen header to the native bar', () => {
      const { queryByTestId } = renderInStack(screenHeader);

      expect(queryByTestId('back')).toBeNull();
      expect(mockNativeHeader).toHaveBeenCalledWith(
        expect.objectContaining({
          config: expect.objectContaining({ title: 'Settings' }),
          fallback: expect.anything(),
        }),
      );
    });

    it('passes the inset callback on, so content can scroll under the bar', () => {
      const onNativeHeaderInset = jest.fn();

      renderInStack(
        <HeaderStandardGlass
          title="Settings"
          isFloating={false}
          includesTopInset
          isNativeHeaderEnabled
          onNativeHeaderInset={onNativeHeaderInset}
        />,
      );

      expect(mockNativeHeader).toHaveBeenCalledWith(
        expect.objectContaining({ onInset: onNativeHeaderInset }),
      );
    });

    it('keeps the JS header where the OS has no native glass bar', () => {
      jest.mocked(useIsNativeHeader).mockReturnValue(false);

      const { getByTestId } = renderInStack(screenHeader);

      expect(getByTestId('back')).toBeOnTheScreen();
      expect(mockNativeHeader).not.toHaveBeenCalled();
    });

    it('keeps the JS header in a sheet, which has no top inset', () => {
      const { getByTestId } = renderInStack(
        <HeaderStandardGlass
          title="Settings"
          onBack={jest.fn()}
          backButtonProps={{ testID: 'back' }}
          isNativeHeaderEnabled
          isFloating={false}
        />,
      );

      expect(getByTestId('back')).toBeOnTheScreen();
    });

    it('keeps the JS header for a floating header', () => {
      const { getByTestId } = renderInStack(
        <HeaderStandardGlass
          title="Settings"
          onBack={jest.fn()}
          backButtonProps={{ testID: 'back' }}
          isNativeHeaderEnabled
          includesTopInset
        />,
      );

      expect(getByTestId('back')).toBeOnTheScreen();
    });

    it('keeps the JS header unless the screen opts in', () => {
      const { getByTestId } = renderInStack(
        <HeaderStandardGlass
          title="Settings"
          onBack={jest.fn()}
          backButtonProps={{ testID: 'back' }}
          isFloating={false}
          includesTopInset
        />,
      );

      expect(getByTestId('back')).toBeOnTheScreen();
      expect(mockNativeHeader).not.toHaveBeenCalled();
    });

    it('keeps the JS header when glass is off', () => {
      const { getByTestId } = renderInStack(
        <HeaderStandardGlass
          title="Settings"
          onBack={jest.fn()}
          backButtonProps={{ testID: 'back' }}
          isNativeHeaderEnabled
          isFloating={false}
          includesTopInset
          isGlass={false}
        />,
      );

      expect(getByTestId('back')).toBeOnTheScreen();
    });
  });

  describe('className', () => {
    it('applies className', () => {
      const { getByTestId } = render(
        <HeaderStandardGlass
          title="Accounts"
          testID="header"
          className="h-auto min-h-14"
        />,
      );

      expect(StyleSheet.flatten(getByTestId('header').props.style)).toEqual(
        expect.objectContaining({
          paddingLeft: 16,
          paddingRight: 16,
          minHeight: 56,
        }),
      );
    });

    it('lets className win over the deprecated twClassName', () => {
      const { getByTestId } = render(
        <HeaderStandardGlass
          title="Accounts"
          testID="header"
          twClassName="min-h-10"
          className="h-auto min-h-14"
        />,
      );

      expect(StyleSheet.flatten(getByTestId('header').props.style)).toEqual(
        expect.objectContaining({
          paddingLeft: 16,
          paddingRight: 16,
          minHeight: 56,
        }),
      );
    });
  });
});
