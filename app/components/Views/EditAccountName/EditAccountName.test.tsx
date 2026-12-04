// Third party dependencies
import React from 'react';
import { fireEvent } from '@testing-library/react-native';
import { Keyboard } from 'react-native';

// Internal dependencies
import EditAccountName from './EditAccountName';
import renderWithProvider from '../../../util/test/renderWithProvider';
import { backgroundState } from '../../../util/test/initial-root-state';
import { createMockAccountsControllerState } from '../../../util/test/accountsControllerTestUtils';
import { EditAccountNameSelectorIDs } from './EditAccountName.testIds';
import Routes from '../../../constants/navigation/Routes';
import { useAnalytics } from '../../../components/hooks/useAnalytics/useAnalytics';

const mockPreferencesSetAccountLabel = jest.fn();
const mockEngineSetAccountLabel = jest.fn();
const mockAccountsControllerSetAccountName = jest.fn();

const MOCK_ADDRESS = '0x49a016E6736F9Ad381605c75220d4e78C40372A6';
const MOCK_ACCOUNTS_CONTROLLER_STATE = createMockAccountsControllerState([
  MOCK_ADDRESS,
]);

jest.mock('../../../util/address', () => ({
  ...jest.requireActual('../../../util/address'),
  getAddressAccountType: () => 'MetaMask',
}));

jest.mock('../../../core/Engine', () => ({
  setAccountLabel: (...args: unknown[]) => mockEngineSetAccountLabel(...args),
  context: {
    PreferencesController: {
      setAccountLabel: () => mockPreferencesSetAccountLabel,
    },
    AccountsController: {
      setAccountName: () => mockAccountsControllerSetAccountName,
      ...MOCK_ACCOUNTS_CONTROLLER_STATE,
    },
  },
}));

const mockBlurListeners = new Set<() => void>();

const mockInitialState = {
  swaps: { '0x1': { isLive: true }, hasOnboarded: false, isLive: true },
  settings: {
    primaryCurrency: 'usd',
  },
  engine: {
    backgroundState: {
      ...backgroundState,
      AccountsController: {
        ...MOCK_ACCOUNTS_CONTROLLER_STATE,
      },
    },
  },
};

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest
    .fn()
    .mockImplementation((callback) => callback(mockInitialState)),
}));

const mockNavigate = jest.fn();
const mockSetOptions = jest.fn();
const mockGoBack = jest.fn();

const mockRoute = {
  params: {
    selectedAccount: {
      address: MOCK_ADDRESS,
      metadata: {
        name: 'Test Account',
      },
    },
  },
};

jest.mock('@react-navigation/native', () => {
  const actualReactNavigation = jest.requireActual('@react-navigation/native');
  return {
    ...actualReactNavigation,
    useNavigation: () => ({
      navigate: mockNavigate,
      setOptions: mockSetOptions,
      goBack: mockGoBack,
      addListener: (event: string, listener: () => void) => {
        if (event === 'blur') {
          mockBlurListeners.add(listener);
        }
        return () => {
          mockBlurListeners.delete(listener);
        };
      },
    }),
    useRoute: () => mockRoute,
  };
});

// TODO: Replace "any" with type
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const renderComponent = (state: any) =>
  renderWithProvider(<EditAccountName />, { state });

describe('EditAccountName', () => {
  beforeAll(() => {
    if (typeof Keyboard.isVisible !== 'function') {
      Object.defineProperty(Keyboard, 'isVisible', {
        configurable: true,
        value: () => false,
      });
    }
  });

  beforeEach(() => {
    mockBlurListeners.clear();
    jest.spyOn(Keyboard, 'isVisible').mockReturnValue(false);
    jest.mocked(useAnalytics().trackEvent).mockClear();
  });

  afterEach(() => {
    mockNavigate.mockClear();
    mockGoBack.mockClear();
    mockSetOptions.mockClear();
    mockPreferencesSetAccountLabel.mockClear();
    mockEngineSetAccountLabel.mockClear();
    mockAccountsControllerSetAccountName.mockClear();
    jest.restoreAllMocks();
  });
  it('should render correctly', () => {
    const { getByText } = renderComponent(mockInitialState);
    expect(getByText('Cancel')).toBeOnTheScreen();
    expect(getByText('Save')).toBeOnTheScreen();
    expect(getByText('Name')).toBeOnTheScreen();
    expect(getByText('Address')).toBeOnTheScreen();
  });

  it('should enable the save button when text input changes', () => {
    const { getByTestId } = renderComponent(mockInitialState);
    const input = getByTestId(EditAccountNameSelectorIDs.ACCOUNT_NAME_INPUT);
    const saveButton = getByTestId(
      EditAccountNameSelectorIDs.EDIT_ACCOUNT_NAME_SAVE,
    );

    fireEvent.changeText(input, '');

    expect(saveButton).toBeDisabled();
    fireEvent.changeText(input, 'Account');

    expect(saveButton).toBeEnabled();
  });

  it('should call goBack when cancel button is pressed', () => {
    const { getByText } = renderComponent(mockInitialState);
    const cancelButton = getByText('Cancel');
    fireEvent.press(cancelButton);
    expect(mockGoBack).toHaveBeenCalled();
  });

  it('returns to the wallet tab when the save button is pressed', () => {
    const { getByTestId } = renderComponent(mockInitialState);
    const input = getByTestId(EditAccountNameSelectorIDs.ACCOUNT_NAME_INPUT);
    const saveButton = getByTestId(
      EditAccountNameSelectorIDs.EDIT_ACCOUNT_NAME_SAVE,
    );

    fireEvent.changeText(input, 'New Name');
    fireEvent.press(saveButton);

    expect(mockEngineSetAccountLabel).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(Routes.WALLET.HOME);
    expect(useAnalytics().trackEvent).toHaveBeenCalledTimes(1);
  });

  it('waits for the keyboard to hide before navigating and tracking', () => {
    jest.spyOn(Keyboard, 'isVisible').mockReturnValue(true);
    const hideListeners: (() => void)[] = [];
    jest
      .spyOn(Keyboard, 'addListener')
      .mockImplementation((event, listener) => {
        if (event === 'keyboardDidHide') {
          hideListeners.push(listener as () => void);
        }
        return { remove: jest.fn() } as unknown as ReturnType<
          typeof Keyboard.addListener
        >;
      });
    jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);

    const { getByTestId } = renderComponent(mockInitialState);
    fireEvent.changeText(
      getByTestId(EditAccountNameSelectorIDs.ACCOUNT_NAME_INPUT),
      'New Name',
    );
    fireEvent.press(
      getByTestId(EditAccountNameSelectorIDs.EDIT_ACCOUNT_NAME_SAVE),
    );
    fireEvent.press(
      getByTestId(EditAccountNameSelectorIDs.EDIT_ACCOUNT_NAME_SAVE),
    );

    expect(mockEngineSetAccountLabel).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(useAnalytics().trackEvent).not.toHaveBeenCalled();

    hideListeners[0]?.();
    hideListeners[0]?.();

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(Routes.WALLET.HOME);
    expect(useAnalytics().trackEvent).toHaveBeenCalledTimes(1);
  });

  it('skips navigation and tracking when the screen blurs before the keyboard hides', () => {
    jest.spyOn(Keyboard, 'isVisible').mockReturnValue(true);
    const hideListeners: (() => void)[] = [];
    jest
      .spyOn(Keyboard, 'addListener')
      .mockImplementation((event, listener) => {
        if (event === 'keyboardDidHide') {
          hideListeners.push(listener as () => void);
        }
        return { remove: jest.fn() } as unknown as ReturnType<
          typeof Keyboard.addListener
        >;
      });
    jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);

    const { getByTestId, unmount } = renderComponent(mockInitialState);
    fireEvent.changeText(
      getByTestId(EditAccountNameSelectorIDs.ACCOUNT_NAME_INPUT),
      'New Name',
    );
    fireEvent.press(
      getByTestId(EditAccountNameSelectorIDs.EDIT_ACCOUNT_NAME_SAVE),
    );

    mockBlurListeners.forEach((listener) => listener());
    unmount();
    hideListeners[0]?.();

    expect(mockEngineSetAccountLabel).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(useAnalytics().trackEvent).not.toHaveBeenCalled();
  });
});
