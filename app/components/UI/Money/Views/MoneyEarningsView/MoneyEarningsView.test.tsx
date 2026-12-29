import { fireEvent, render } from '@testing-library/react-native';
import MoneyEarningsView from './MoneyEarningsView';
import { MoneyEarningsViewTestIds } from './MoneyEarningsView.testIds';
import React from 'react';
import { getHardwareTier } from '../../../../../util/deviceCapability';
import { useReduceMotion } from '../../hooks/useReduceMotion';

const mockGoBack = jest.fn();
let mockTransitionHookMounts = 0;

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ goBack: mockGoBack }),
  useRoute: () => ({ params: undefined }),
}));

jest.mock('react-redux', () => ({
  useSelector: () => ({
    standard: { earnings: true, apy: true, allocation: true },
    premium: { earnings: true, apy: true, allocation: true },
  }),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ bottom: 0 }),
}));

jest.mock('../../../../../util/deviceCapability', () => ({
  getHardwareTier: jest.fn(),
}));

jest.mock('../../hooks/useReduceMotion', () => ({
  useReduceMotion: jest.fn(),
}));

jest.mock('../../hooks/useMoneyVaultState', () => ({
  __esModule: true,
  default: jest.fn(() => ({
    currentVault: 'base',
    positionsQuery: { isLoading: false },
  })),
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
    default: ({
      isScreenTransitionComplete,
      animationsEnabled,
    }: {
      isScreenTransitionComplete?: boolean;
      animationsEnabled?: boolean;
    }) =>
      mockReact.createElement(
        mockReactNative.Text,
        { testID: 'earnings-child' },
        `${String(isScreenTransitionComplete)}:${String(animationsEnabled)}`,
      ),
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
      animationsEnabled,
    }: {
      isScreenTransitionComplete?: boolean;
      animationsEnabled?: boolean;
    }) =>
      mockReact.createElement(
        mockReactNative.Text,
        { testID: 'apy-child' },
        `${String(isScreenTransitionComplete)}:${String(animationsEnabled)}`,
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
      animationsEnabled,
    }: {
      isScreenTransitionComplete?: boolean;
      animationsEnabled?: boolean;
    }) =>
      mockReact.createElement(
        mockReactNative.Text,
        { testID: 'allocation-child' },
        `${String(isScreenTransitionComplete)}:${String(animationsEnabled)}`,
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

// Real tab switching is covered by MoneyEarningsView.view.test.tsx. This unit
// suite keeps only the transition-hook lifecycle and prop-threading seam,
// which component-view tests cannot observe because the hook is internal.
describe('MoneyEarningsView transition gating', () => {
  beforeEach(() => {
    mockTransitionHookMounts = 0;
    jest.mocked(getHardwareTier).mockReset();
    jest.mocked(getHardwareTier).mockReturnValue('MID');
    jest.mocked(useReduceMotion).mockReset();
    jest.mocked(useReduceMotion).mockReturnValue(false);
    jest.clearAllMocks();
  });

  it('mounts one transition gate for the view', () => {
    render(<MoneyEarningsView />);

    expect(mockTransitionHookMounts).toBe(1);
  });

  it('passes the completed screen transition to the APY tab', () => {
    const { getByTestId } = render(<MoneyEarningsView />);

    fireEvent.press(getByTestId(MoneyEarningsViewTestIds.TAB_APY));

    expect(getByTestId('apy-child')).toHaveTextContent('true:true');
  });

  it('passes the completed screen transition to the Allocation tab', () => {
    const { getByTestId } = render(<MoneyEarningsView />);

    fireEvent.press(getByTestId(MoneyEarningsViewTestIds.TAB_ALLOCATION));

    expect(getByTestId('allocation-child')).toHaveTextContent('true:true');
  });
});

describe('MoneyEarningsView animation policy', () => {
  beforeEach(() => {
    jest.mocked(getHardwareTier).mockReset();
    jest.mocked(useReduceMotion).mockReset();
  });

  it.each([
    {
      name: 'LOW hardware',
      hardwareTier: 'LOW' as const,
      reduceMotion: false,
      animationsEnabled: false,
    },
    {
      name: 'reduced motion',
      hardwareTier: 'MID' as const,
      reduceMotion: true,
      animationsEnabled: false,
    },
    {
      name: 'unknown hardware',
      hardwareTier: null,
      reduceMotion: false,
      animationsEnabled: true,
    },
  ])(
    'passes $animationsEnabled to every tab for $name',
    ({ hardwareTier, reduceMotion, animationsEnabled }) => {
      jest.mocked(getHardwareTier).mockReturnValue(hardwareTier);
      jest.mocked(useReduceMotion).mockReturnValue(reduceMotion);

      const { getByTestId } = render(<MoneyEarningsView />);

      expect(getByTestId('earnings-child')).toHaveTextContent(
        `true:${String(animationsEnabled)}`,
      );

      fireEvent.press(getByTestId(MoneyEarningsViewTestIds.TAB_APY));
      expect(getByTestId('apy-child')).toHaveTextContent(
        `true:${String(animationsEnabled)}`,
      );

      fireEvent.press(getByTestId(MoneyEarningsViewTestIds.TAB_ALLOCATION));
      expect(getByTestId('allocation-child')).toHaveTextContent(
        `true:${String(animationsEnabled)}`,
      );
    },
  );
});
