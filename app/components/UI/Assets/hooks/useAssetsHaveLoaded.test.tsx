import React from 'react';
import { Text } from 'react-native';
import { act, render, screen } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import {
  selectAssetsHaveLoadedForSelectedAccountGroup,
  selectInitialAssetsHaveLoadedForSelectedAccountGroup,
} from '../../../../selectors/assets/assets-controller';
import { selectSelectedAccountGroupId } from '../../../../selectors/multichainAccounts/accountTreeController';
import {
  ASSETS_LOADING_TIMEOUT_MS,
  resetAssetsHaveLoadedLatchForTests,
  useAssetsHaveLoaded,
  type UseAssetsHaveLoadedOptions,
} from './useAssetsHaveLoaded';

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));

const Probe = ({
  options,
  testID = 'assets-have-loaded',
}: {
  options?: UseAssetsHaveLoadedOptions;
  testID?: string;
}) => {
  const assetsHaveLoaded = useAssetsHaveLoaded(options);

  return <Text testID={testID}>{String(assetsHaveLoaded)}</Text>;
};

describe('useAssetsHaveLoaded', () => {
  beforeEach(() => {
    jest.useRealTimers();
    resetAssetsHaveLoadedLatchForTests();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('keeps an account group settled during later background refreshes', () => {
    let selectedAccountGroup: string | null = 'entropy:wallet/group-1';
    let currentLoadHasSettled = false;

    jest.mocked(useSelector).mockImplementation((selector) => {
      if (selector === selectSelectedAccountGroupId) {
        return selectedAccountGroup;
      }
      if (selector === selectAssetsHaveLoadedForSelectedAccountGroup) {
        return currentLoadHasSettled;
      }
      return undefined;
    });

    const view = render(<Probe />);

    expect(screen.getByTestId('assets-have-loaded')).toHaveTextContent('false');

    currentLoadHasSettled = true;
    view.rerender(<Probe />);
    expect(screen.getByTestId('assets-have-loaded')).toHaveTextContent('true');

    currentLoadHasSettled = false;
    view.rerender(<Probe />);
    expect(screen.getByTestId('assets-have-loaded')).toHaveTextContent('true');

    selectedAccountGroup = 'entropy:wallet/group-2';
    view.rerender(<Probe />);
    expect(screen.getByTestId('assets-have-loaded')).toHaveTextContent('false');
  });

  it('lets initial-only callers settle without prematurely latching full-load callers', () => {
    const selectedAccountGroup = 'entropy:wallet/group-1';
    let initialLoadHasSettled = false;
    let fullLoadHasSettled = false;

    jest.mocked(useSelector).mockImplementation((selector) => {
      if (selector === selectSelectedAccountGroupId) {
        return selectedAccountGroup;
      }
      if (selector === selectInitialAssetsHaveLoadedForSelectedAccountGroup) {
        return initialLoadHasSettled;
      }
      if (selector === selectAssetsHaveLoadedForSelectedAccountGroup) {
        return fullLoadHasSettled;
      }
      return undefined;
    });

    const DualProbe = () => (
      <>
        <Probe testID="full" />
        <Probe testID="initial" options={{ waitForBackground: false }} />
      </>
    );

    const view = render(<DualProbe />);
    expect(screen.getByTestId('full')).toHaveTextContent('false');
    expect(screen.getByTestId('initial')).toHaveTextContent('false');

    initialLoadHasSettled = true;
    view.rerender(<DualProbe />);
    expect(screen.getByTestId('initial')).toHaveTextContent('true');
    expect(screen.getByTestId('full')).toHaveTextContent('false');

    // Initial-only caller stays latched even if selector flips back.
    initialLoadHasSettled = false;
    view.rerender(<DualProbe />);
    expect(screen.getByTestId('initial')).toHaveTextContent('true');
    expect(screen.getByTestId('full')).toHaveTextContent('false');

    // Full-load caller settles once background completes.
    fullLoadHasSettled = true;
    view.rerender(<DualProbe />);
    expect(screen.getByTestId('full')).toHaveTextContent('true');
  });

  it('releases loading UI after timeoutMs without writing to the session latch', () => {
    jest.useFakeTimers();

    const selectedAccountGroup = 'entropy:wallet/group-1';
    jest.mocked(useSelector).mockImplementation((selector) => {
      if (selector === selectSelectedAccountGroupId) {
        return selectedAccountGroup;
      }
      return false;
    });

    const view = render(
      <Probe
        options={{
          waitForBackground: false,
          timeoutMs: ASSETS_LOADING_TIMEOUT_MS,
        }}
      />,
    );

    expect(screen.getByTestId('assets-have-loaded')).toHaveTextContent('false');

    act(() => {
      jest.advanceTimersByTime(ASSETS_LOADING_TIMEOUT_MS - 1);
    });
    expect(screen.getByTestId('assets-have-loaded')).toHaveTextContent('false');

    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(screen.getByTestId('assets-have-loaded')).toHaveTextContent('true');

    // A separate caller without timeout does not see the group as latched.
    view.unmount();
    render(<Probe options={{ waitForBackground: false }} />);
    expect(screen.getByTestId('assets-have-loaded')).toHaveTextContent('false');
  });

  it('resets the timeout immediately when switching account groups', () => {
    jest.useFakeTimers();

    let selectedAccountGroup = 'entropy:wallet/group-1';
    jest.mocked(useSelector).mockImplementation((selector) => {
      if (selector === selectSelectedAccountGroupId) {
        return selectedAccountGroup;
      }
      return false;
    });

    const options = {
      waitForBackground: false,
      timeoutMs: ASSETS_LOADING_TIMEOUT_MS,
    };
    const view = render(<Probe options={options} />);

    act(() => {
      jest.advanceTimersByTime(ASSETS_LOADING_TIMEOUT_MS);
    });
    expect(screen.getByTestId('assets-have-loaded')).toHaveTextContent('true');

    // Switching to an unsettled group drops the timed-out state immediately.
    selectedAccountGroup = 'entropy:wallet/group-2';
    view.rerender(<Probe options={options} />);
    expect(screen.getByTestId('assets-have-loaded')).toHaveTextContent('false');

    act(() => {
      jest.advanceTimersByTime(ASSETS_LOADING_TIMEOUT_MS);
    });
    expect(screen.getByTestId('assets-have-loaded')).toHaveTextContent('true');
  });

  it('stays false indefinitely when timeoutMs is not provided', () => {
    jest.useFakeTimers();

    jest.mocked(useSelector).mockImplementation((selector) => {
      if (selector === selectSelectedAccountGroupId) {
        return 'entropy:wallet/group-1';
      }
      return false;
    });

    render(<Probe />);

    act(() => {
      jest.advanceTimersByTime(ASSETS_LOADING_TIMEOUT_MS * 10);
    });
    expect(screen.getByTestId('assets-have-loaded')).toHaveTextContent('false');
  });
});
