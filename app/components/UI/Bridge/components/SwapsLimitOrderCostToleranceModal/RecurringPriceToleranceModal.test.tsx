import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { MetaMetricsSwapsEventSource } from '@metamask/bridge-controller';
import { strings } from '../../../../../../locales/i18n';
import Routes from '../../../../../constants/navigation/Routes';
import {
  selectRecurringPriceTolerance,
  setRecurringPriceTolerance,
} from '../../../../../core/redux/slices/bridge';
import { selectBridgeRecurringBuyDefaultPriceTolerance } from '../../../../../selectors/bridge/featureFlags';
import { useParams } from '../../../../../util/navigation/navUtils';
import { CUSTOM_COST_TOLERANCE_OPTION_ID } from './constants';
import { RecurringCustomPriceToleranceModal } from './RecurringCustomPriceToleranceModal';
import { RecurringDefaultPriceToleranceModal } from './RecurringDefaultPriceToleranceModal';
import { SwapsLimitOrderCostToleranceModalSelectorsIDs } from './testIds';
import { playSelection } from '../../../../../util/haptics';

jest.mock('../../../../../util/haptics');

const mockDispatch = jest.fn();
const mockSelector = jest.fn();
const mockGoBack = jest.fn();
const mockNavigate = jest.fn();
const mockReplace = jest.fn();
const sourceModal = {
  screen: Routes.BRIDGE.MODALS.RECURRING_CONFIRM_ORDER_MODAL,
  params: {
    location: MetaMetricsSwapsEventSource.TokenView,
  },
} as const;

jest.mock('@metamask/design-system-react-native', () => {
  const actual = jest.requireActual('@metamask/design-system-react-native');
  const ReactModule = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');

  return {
    ...actual,
    __esModule: true,
    BottomSheet: ReactModule.forwardRef(
      (
        props: {
          children: unknown;
          testID?: string;
          goBack?: () => void;
        },
        ref: React.Ref<{ onCloseBottomSheet: () => void }>,
      ) => {
        ReactModule.useImperativeHandle(ref, () => ({
          onCloseBottomSheet: () => props.goBack?.(),
        }));

        return (
          <View testID={props.testID}>{props.children as React.ReactNode}</View>
        );
      },
    ),
  };
});

jest.mock('react-redux', () => ({
  useDispatch: () => mockDispatch,
  useSelector: (selector: (state: unknown) => unknown) =>
    mockSelector(selector),
}));

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    goBack: mockGoBack,
    navigate: mockNavigate,
    replace: mockReplace,
  }),
}));

jest.mock('../../../../../util/navigation/navUtils', () => ({
  useParams: jest.fn(),
}));

// The keypad is native-heavy and its behavior is covered by the shared modal
// tests; recurring wrappers only verify feature-specific state wiring.
jest.mock('../../../../Base/Keypad', () => ({
  ...jest.requireActual('../../../../Base/Keypad'),
  __esModule: true,
  default: jest.fn(() => {
    const { View } = jest.requireActual('react-native');
    return <View testID="keypad" />;
  }),
}));

describe('Recurring price tolerance modals', () => {
  function mockPriceTolerance(
    priceTolerance: string | undefined,
    defaultPriceTolerance = '3',
  ) {
    mockSelector.mockImplementation((selector) => {
      if (selector === selectRecurringPriceTolerance) {
        return priceTolerance;
      }
      if (selector === selectBridgeRecurringBuyDefaultPriceTolerance) {
        return defaultPriceTolerance;
      }
      return undefined;
    });
  }

  beforeEach(() => {
    mockPriceTolerance(undefined);
    jest.mocked(useParams).mockReturnValue({});
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('submits the recurring remote default when no override is stored', () => {
    mockPriceTolerance(undefined, '2.5');
    const { getByText } = render(<RecurringDefaultPriceToleranceModal />);

    fireEvent.press(getByText(strings('bridge.confirm')));

    expect(mockDispatch).toHaveBeenCalledWith(
      setRecurringPriceTolerance('2.5'),
    );
  });

  it('renders the recurring tolerance description', () => {
    const { getByText } = render(<RecurringDefaultPriceToleranceModal />);

    expect(
      getByText(
        strings('bridge.recurring.default_price_tolerance_description', {
          costTolerance: '3',
        }),
      ),
    ).toBeOnTheScreen();
  });

  it('opens the recurring custom tolerance route', () => {
    const { getByTestId } = render(<RecurringDefaultPriceToleranceModal />);

    fireEvent.press(
      getByTestId(
        SwapsLimitOrderCostToleranceModalSelectorsIDs.OPTION(
          CUSTOM_COST_TOLERANCE_OPTION_ID,
        ),
      ),
    );

    expect(mockReplace).toHaveBeenCalledWith(
      Routes.BRIDGE.MODALS.RECURRING_CUSTOM_PRICE_TOLERANCE_MODAL,
      undefined,
    );
    expect(playSelection).toHaveBeenCalledTimes(1);
  });

  it('keeps the active recurring tolerance preset silent', () => {
    const { getByTestId } = render(<RecurringDefaultPriceToleranceModal />);

    fireEvent.press(
      getByTestId(SwapsLimitOrderCostToleranceModalSelectorsIDs.OPTION('3')),
    );

    expect(playSelection).not.toHaveBeenCalled();
  });

  it('plays selection feedback for a different recurring tolerance preset', () => {
    const { getByTestId } = render(<RecurringDefaultPriceToleranceModal />);

    fireEvent.press(
      getByTestId(SwapsLimitOrderCostToleranceModalSelectorsIDs.OPTION('2')),
    );

    expect(playSelection).toHaveBeenCalledTimes(1);
  });

  it('forwards the confirmation modal when opening custom tolerance', () => {
    jest.mocked(useParams).mockReturnValue({ sourceModal });
    const { getByTestId } = render(<RecurringDefaultPriceToleranceModal />);

    fireEvent.press(
      getByTestId(
        SwapsLimitOrderCostToleranceModalSelectorsIDs.OPTION(
          CUSTOM_COST_TOLERANCE_OPTION_ID,
        ),
      ),
    );

    expect(mockReplace).toHaveBeenCalledWith(
      Routes.BRIDGE.MODALS.RECURRING_CUSTOM_PRICE_TOLERANCE_MODAL,
      { sourceModal },
    );
  });

  it('submits the stored recurring custom tolerance', () => {
    mockPriceTolerance('1.25');
    const { getByText } = render(<RecurringCustomPriceToleranceModal />);

    fireEvent.press(getByText(strings('bridge.confirm')));

    expect(mockDispatch).toHaveBeenCalledWith(
      setRecurringPriceTolerance('1.25'),
    );
  });

  it.each([
    {
      action: 'submitting a preset',
      Modal: RecurringDefaultPriceToleranceModal,
      buttonLabel: strings('bridge.confirm'),
    },
    {
      action: 'confirming a custom tolerance',
      Modal: RecurringCustomPriceToleranceModal,
      buttonLabel: strings('bridge.confirm'),
    },
    {
      action: 'cancelling a custom tolerance',
      Modal: RecurringCustomPriceToleranceModal,
      buttonLabel: strings('bridge.cancel'),
    },
  ])(
    'restores the confirmation modal after $action',
    ({ Modal, buttonLabel }) => {
      jest.mocked(useParams).mockReturnValue({ sourceModal });
      const { getByText } = render(<Modal />);

      fireEvent.press(getByText(buttonLabel));

      expect(mockReplace).toHaveBeenCalledWith(
        sourceModal.screen,
        sourceModal.params,
      );
    },
  );
});
