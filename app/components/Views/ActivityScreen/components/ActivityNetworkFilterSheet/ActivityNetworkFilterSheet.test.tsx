import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import ActivityNetworkFilterSheet, {
  createActivityNetworkFilterNavDetails,
} from './ActivityNetworkFilterSheet';
import { ActivityScreenSelectorsIDs } from '../../ActivityScreen.testIds';
import Routes from '../../../../../constants/navigation/Routes';

const mockGoBack = jest.fn();
const mockCanGoBack = jest.fn(() => true);
const mockOnCloseBottomSheet = jest.fn();
const mockOnNetworkSelect = jest.fn();
const mockUseParams = jest.fn();
const mockUseNetworkFilterOptions = jest.fn();

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(() => false),
}));

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    goBack: mockGoBack,
    canGoBack: mockCanGoBack,
  }),
}));

jest.mock('../../../../../util/navigation/navUtils', () => ({
  createNavigationDetails:
    (root: string, routeName: string) => (params?: unknown) =>
      [root, { screen: routeName, params }] as const,
  useParams: () => mockUseParams(),
}));

jest.mock('../../hooks/useNetworkFilterOptions', () => ({
  useNetworkFilterOptions: (...args: unknown[]) =>
    mockUseNetworkFilterOptions(...args),
}));

jest.mock('@metamask/design-system-react-native', () => {
  const { View, Text, TouchableOpacity } = jest.requireActual('react-native');
  const ReactActual = jest.requireActual('react');
  const actual = jest.requireActual('@metamask/design-system-react-native');
  return {
    ButtonIconSize: actual.ButtonIconSize,
    AvatarIconSize: actual.AvatarIconSize,
    AvatarNetworkSize: actual.AvatarNetworkSize,
    IconName: actual.IconName,
    AvatarIcon: () => null,
    AvatarNetwork: () => null,
    BottomSheet: ReactActual.forwardRef(
      (
        {
          children,
          testID,
          onClose,
          onOpen,
          goBack,
        }: {
          children?: React.ReactNode;
          testID?: string;
          onClose?: () => void;
          onOpen?: () => void;
          goBack?: () => void;
        },
        ref: React.Ref<{ onCloseBottomSheet: (cb?: () => void) => void }>,
      ) => {
        ReactActual.useEffect(() => {
          onOpen?.();
        }, [onOpen]);
        ReactActual.useImperativeHandle(ref, () => ({
          onCloseBottomSheet: (callback?: () => void) => {
            mockOnCloseBottomSheet(callback);
            goBack?.();
            onClose?.();
            callback?.();
          },
        }));
        return <View testID={testID}>{children}</View>;
      },
    ),
    HeaderStandard: ({
      title,
      onClose,
    }: {
      title?: string;
      onClose?: () => void;
    }) => (
      <View>
        <Text>{title}</Text>
        <TouchableOpacity testID="close-button" onPress={onClose} />
      </View>
    ),
    ListItemSelect: ({
      title,
      onPress,
      testID,
      startAccessory,
    }: {
      title?: string;
      onPress?: () => void;
      testID?: string;
      startAccessory?: React.ReactNode;
    }) => (
      <TouchableOpacity testID={testID ?? `cell-${title}`} onPress={onPress}>
        {startAccessory}
        <Text>{title}</Text>
      </TouchableOpacity>
    ),
  };
});

describe('ActivityNetworkFilterSheet', () => {
  beforeEach(() => {
    mockGoBack.mockClear();
    mockOnCloseBottomSheet.mockClear();
    mockOnNetworkSelect.mockClear();
    mockCanGoBack.mockReturnValue(true);
    mockUseParams.mockReturnValue({
      selectedNetwork: null,
      onNetworkSelect: mockOnNetworkSelect,
    });
    mockUseNetworkFilterOptions.mockReturnValue([
      {
        id: 'eip155:59144',
        name: 'Linea',
        caipChainId: 'eip155:59144',
        isSelected: false,
        imageSource: { uri: 'linea' },
      },
    ]);
  });
  it('restricts the options to the enabledChainIds param', () => {
    const enabledChainIds = ['eip155:1', 'eip155:59144'];
    mockUseParams.mockReturnValue({
      selectedNetwork: null,
      onNetworkSelect: mockOnNetworkSelect,
      enabledChainIds,
    });

    render(<ActivityNetworkFilterSheet />);

    expect(mockUseNetworkFilterOptions).toHaveBeenCalledWith(enabledChainIds);
  });
  it('renders the network filter sheet', () => {
    render(<ActivityNetworkFilterSheet />);
    expect(
      screen.getByTestId(ActivityScreenSelectorsIDs.NETWORK_FILTER_SHEET),
    ).toBeOnTheScreen();
    expect(screen.getByText('Linea')).toBeOnTheScreen();
  });
  it('calls onNetworkSelect then closes the sheet', () => {
    render(<ActivityNetworkFilterSheet />);
    fireEvent.press(screen.getByText('Linea'));
    expect(mockOnNetworkSelect).toHaveBeenCalledWith(['eip155:59144']);
    expect(mockOnCloseBottomSheet).toHaveBeenCalled();
  });
  it('calls onNetworkSelect with null for All networks', () => {
    render(<ActivityNetworkFilterSheet />);
    fireEvent.press(screen.getByText('All networks'));
    expect(mockOnNetworkSelect).toHaveBeenCalledWith(null);
    expect(mockOnCloseBottomSheet).toHaveBeenCalled();
  });

  it('exports createActivityNetworkFilterNavDetails targeting ROOT_MODAL_FLOW', () => {
    const onNetworkSelect = jest.fn();
    expect(
      createActivityNetworkFilterNavDetails({
        selectedNetwork: null,
        onNetworkSelect,
      }),
    ).toEqual([
      Routes.MODAL.ROOT_MODAL_FLOW,
      {
        screen: Routes.SHEET.ACTIVITY_NETWORK_FILTER,
        params: { selectedNetwork: null, onNetworkSelect },
      },
    ]);
  });
});
