import React from 'react';
import { act, render, screen } from '@testing-library/react-native';
import type { RecoverySyncProgress } from '../../../core/MfaRecovery/recoverySync';
import MfaRecoverySyncHost from './MfaRecoverySyncHost';
import { RECOVERY_SETUP_PROGRESS_TEST_IDS } from './RecoverySetupProgressBottomSheet';

let mockProgress: RecoverySyncProgress = { phase: 'idle', copy: 'setup' };
const mockListeners = new Set<() => void>();
jest.mock('../../../core/MfaRecovery/recoverySync', () => ({
  getRecoverySyncProgress: (): RecoverySyncProgress => mockProgress,
  subscribeToRecoverySyncProgress: (listener: () => void): (() => void) => {
    mockListeners.add(listener);
    return () => mockListeners.delete(listener);
  },
}));

const setProgress = (next: RecoverySyncProgress): void => {
  act(() => {
    mockProgress = next;
    mockListeners.forEach((listener) => listener());
  });
};

const progressSheet = (): ReturnType<typeof screen.queryByTestId> =>
  screen.queryByTestId(RECOVERY_SETUP_PROGRESS_TEST_IDS.SHEET);

describe('MfaRecoverySyncHost', () => {
  beforeEach(() => {
    mockProgress = { phase: 'idle', copy: 'setup' };
    mockListeners.clear();
  });

  it('renders nothing while no recovery sync runs', () => {
    render(<MfaRecoverySyncHost />);

    expect(progressSheet()).toBeNull();
  });

  it('shows the setup title while recovery is set up', () => {
    render(<MfaRecoverySyncHost />);

    setProgress({ phase: 'running', copy: 'setup' });

    expect(progressSheet()).toBeOnTheScreen();
    expect(screen.getByText('Setting up recovery')).toBeOnTheScreen();
  });

  it('shows the update title while recovery is updated', () => {
    render(<MfaRecoverySyncHost />);

    setProgress({ phase: 'running', copy: 'update' });

    expect(screen.getByText('Updating recovery')).toBeOnTheScreen();
  });

  it('hides the sheet while the user verifies and when the sync ends', () => {
    render(<MfaRecoverySyncHost />);
    setProgress({ phase: 'running', copy: 'update' });

    setProgress({ phase: 'hidden', copy: 'update' });
    expect(progressSheet()).toBeNull();

    setProgress({ phase: 'running', copy: 'update' });
    setProgress({ phase: 'idle', copy: 'update' });
    expect(progressSheet()).toBeNull();
  });
});
