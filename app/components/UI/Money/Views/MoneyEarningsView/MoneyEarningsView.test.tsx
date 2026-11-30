import { fireEvent, render } from '@testing-library/react-native';
import MoneyEarningsView from './MoneyEarningsView';
import { MoneyEarningsViewTestIds } from './MoneyEarningsView.testIds';
import React from 'react';

const mockGoBack = jest.fn();
let mockTransitionHookMounts = 0;

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ goBack: mockGoBack }),
  useRoute: () => ({ params: undefined }),
}));

jest.mock('react-redux', () => ({
  useSelector: () => false,
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ bottom: 0 }),
}));

jest.mock('../../../../hooks/useScreenTransitionComplete', () => ({
  useScreenTransitionComplete: jest.fn(() => {
    const mockReact = jest.requireActual<typeof import('react')>('react');

    mockReact.useEffect(() => {
      mockTransitionHookMounts += 1;

      return () => {
        mockTransitionHookMounts -= 1;
      };
    }, []);

    return true;
  }),
}));

jest.mock(
  '../../../../../component-library/components-temp/HeaderStandardGlass',
  () => {
    const mockReact = jest.requireActual<typeof import('react')>('react');
    const mockReactNative =
      jest.requireActual<typeof import('react-native')>('react-native');

    return {
      __esModule: true,
      default: () => mockReact.createElement(mockReactNative.Text),
    };
  },
);

jest.mock(
  '../../../../../component-library/components-temp/Tabs/TabsBar',
  () => {
    const mockReact = jest.requireActual<typeof import('react')>('react');
    const mockReactNative =
      jest.requireActual<typeof import('react-native')>('react-native');

    return {
      __esModule: true,
      default: ({
        tabs,
        onTabPress,
      }: {
        tabs: { key: string; label: string; testID?: string }[];
        onTabPress: (index: number) => void;
      }) =>
        mockReact.createElement(
          mockReact.Fragment,
          null,
          tabs.map((tab, index) =>
            mockReact.createElement(
              mockReactNative.Pressable,
              {
                key: tab.key,
                testID: tab.testID,
                onPress: () => onTabPress(index),
              },
              mockReact.createElement(mockReactNative.Text, null, tab.label),
            ),
          ),
        ),
    };
  },
);

jest.mock('./EarningsTab', () => {
  const mockReact = jest.requireActual<typeof import('react')>('react');
  const mockReactNative =
    jest.requireActual<typeof import('react-native')>('react-native');

  return {
    __esModule: true,
    default: () =>
      mockReact.createElement(mockReactNative.Text, {
        testID: 'earnings-child',
      }),
  };
});

jest.mock('./ApyTab', () => {
  const mockReact = jest.requireActual<typeof import('react')>('react');
  const mockReactNative =
    jest.requireActual<typeof import('react-native')>('react-native');

  return {
    __esModule: true,
    default: ({
      isScreenTransitionComplete,
    }: {
      isScreenTransitionComplete?: boolean;
    }) =>
      mockReact.createElement(
        mockReactNative.Text,
        { testID: 'apy-child' },
        String(isScreenTransitionComplete),
      ),
  };
});

jest.mock('./AllocationTab', () => {
  const mockReact = jest.requireActual<typeof import('react')>('react');
  const mockReactNative =
    jest.requireActual<typeof import('react-native')>('react-native');

  return {
    __esModule: true,
    default: ({
      isScreenTransitionComplete,
    }: {
      isScreenTransitionComplete?: boolean;
    }) =>
      mockReact.createElement(
        mockReactNative.Text,
        { testID: 'allocation-child' },
        String(isScreenTransitionComplete),
      ),
  };
});

jest.mock('./MoneyEarningsFooter', () => {
  const mockReact = jest.requireActual<typeof import('react')>('react');
  const mockReactNative =
    jest.requireActual<typeof import('react-native')>('react-native');

  return {
    __esModule: true,
    default: () =>
      mockReact.createElement(mockReactNative.Text, { testID: 'footer' }),
  };
});

describe('MoneyEarningsView transition gating', () => {
  beforeEach(() => {
    mockTransitionHookMounts = 0;
    jest.clearAllMocks();
  });

  it('keeps the transition gate mounted while switching between tabs', () => {
    const { getByTestId } = render(<MoneyEarningsView />);

    expect(mockTransitionHookMounts).toBe(1);

    fireEvent.press(getByTestId(MoneyEarningsViewTestIds.TAB_APY));
    fireEvent.press(getByTestId(MoneyEarningsViewTestIds.TAB_EARNINGS));

    expect(mockTransitionHookMounts).toBe(1);
  });

  it('passes the completed screen transition to the APY tab', () => {
    const { getByTestId } = render(<MoneyEarningsView />);

    fireEvent.press(getByTestId(MoneyEarningsViewTestIds.TAB_APY));

    expect(getByTestId('apy-child')).toHaveTextContent('true');
  });

  it('passes the completed screen transition to the Allocation tab', () => {
    const { getByTestId } = render(<MoneyEarningsView />);

    fireEvent.press(getByTestId(MoneyEarningsViewTestIds.TAB_ALLOCATION));

    expect(getByTestId('allocation-child')).toHaveTextContent('true');
  });
});
