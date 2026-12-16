// Third party dependencies
import React from 'react';
import { act, fireEvent } from '@testing-library/react-native';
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
const mockNavigation = {
  navigate: mockNavigate,
  setOptions: mockSetOptions,
  goBack: mockGoBack,
  addListener: (event: string, listener: () => void): (() => void) => {
    if (event === 'blur') {
      mockBlurListeners.add(listener);
    }
    return (): void => {
      mockBlurListeners.delete(listener);
    };
  },
};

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
    useNavigation: (): typeof mockNavigation => mockNavigation,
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
    mockNavigate.mockReset();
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

  describe('while dismissing the keyboard', () => {
    const blurScreen = (): void =>
      mockBlurListeners.forEach((listener) => listener());
    const emitKeyboardHide = (index: number): void => {
      const call = jest
        .mocked(Keyboard.addListener)
        .mock.calls.filter(([event]) => event === 'keyboardDidHide')[index];
      call?.[1]({
        duration: 0,
        easing: 'keyboard',
        endCoordinates: { screenX: 0, screenY: 800, width: 400, height: 0 },
      });
    };

    const setupSave = (): {
      changeName: (name: string) => void;
      save: () => void;
      unmount: () => void;
    } => {
      const { getByTestId, unmount } = renderComponent(mockInitialState);
      const input = getByTestId(EditAccountNameSelectorIDs.ACCOUNT_NAME_INPUT);
      const save = (): void =>
        fireEvent.press(
          getByTestId(EditAccountNameSelectorIDs.EDIT_ACCOUNT_NAME_SAVE),
        );
      const changeName = (name: string): void =>
        fireEvent.changeText(input, name);
      changeName('New Name');
      return { changeName, save, unmount };
    };

    const runFallback = (): void => {
      act(() => jest.advanceTimersByTime(1_000));
    };

    beforeEach(() => {
      jest.useFakeTimers();
      jest.mocked(Keyboard.addListener).mockClear();
      jest.mocked(Keyboard.isVisible).mockReturnValue(true);
      jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('dismisses the keyboard and completes once when it hides', () => {
      const { save } = setupSave();

      save();
      save();

      expect(mockEngineSetAccountLabel).toHaveBeenCalledTimes(1);
      expect(Keyboard.dismiss).toHaveBeenCalledTimes(1);
      expect(mockNavigate).not.toHaveBeenCalled();
      expect(useAnalytics().trackEvent).not.toHaveBeenCalled();

      emitKeyboardHide(0);

      expect(mockNavigate).toHaveBeenCalledWith(Routes.WALLET.HOME);

      runFallback();

      expect(mockNavigate).toHaveBeenCalledTimes(1);
      expect(useAnalytics().trackEvent).toHaveBeenCalledTimes(1);
    });

    it('completes once when the keyboard hide event is missing', () => {
      const { save } = setupSave();
      save();

      runFallback();

      expect(mockNavigate).toHaveBeenCalledWith(Routes.WALLET.HOME);

      emitKeyboardHide(0);

      expect(mockNavigate).toHaveBeenCalledTimes(1);
      expect(useAnalytics().trackEvent).toHaveBeenCalledTimes(1);
    });

    it.each(['blur', 'unmount'] as const)(
      'cancels the pending navigation on %s',
      (exit) => {
        const { save, unmount } = setupSave();
        save();

        (exit === 'blur' ? blurScreen : unmount)();
        emitKeyboardHide(0);
        runFallback();

        expect(mockNavigate).not.toHaveBeenCalled();
        expect(useAnalytics().trackEvent).not.toHaveBeenCalled();
      },
    );

    it('ignores a stale keyboard event after blur and a new save', () => {
      const { changeName, save } = setupSave();
      save();
      blurScreen();
      changeName('Second Name');
      save();

      emitKeyboardHide(0);

      expect(mockNavigate).not.toHaveBeenCalled();
      expect(useAnalytics().trackEvent).not.toHaveBeenCalled();

      emitKeyboardHide(1);

      expect(mockEngineSetAccountLabel).toHaveBeenLastCalledWith(
        MOCK_ADDRESS,
        'Second Name',
      );
      expect(mockNavigate).toHaveBeenCalledTimes(1);
    });

    it.each(['staying on screen', 'returning after blur'] as const)(
      'accepts a second save after %s',
      (scenario) => {
        if (scenario === 'returning after blur') {
          mockNavigate.mockImplementation(blurScreen);
        }
        const { changeName, save } = setupSave();
        save();
        emitKeyboardHide(0);

        changeName('Second Name');
        save();
        emitKeyboardHide(1);

        expect(mockEngineSetAccountLabel).toHaveBeenCalledTimes(2);
        expect(mockEngineSetAccountLabel).toHaveBeenLastCalledWith(
          MOCK_ADDRESS,
          'Second Name',
        );
        expect(mockNavigate).toHaveBeenCalledTimes(2);
        expect(useAnalytics().trackEvent).toHaveBeenCalledTimes(2);
      },
    );
  });
});
