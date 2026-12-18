import React from 'react';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import {
  getDefaultProfileMetricsControllerState,
  type ProfileMetricsSyncResult,
} from '@metamask/profile-metrics-controller';
import Engine from '../../../../../core/Engine';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import ProfileMetricsDeveloperOptionsSection from './ProfileMetricsDeveloperOptionsSection';
import { ProfileMetricsDeveloperOptionsSectionSelectorsIDs as IDs } from './ProfileMetricsDeveloperOptionsSection.testIds';

jest.mock('../../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    controllerMessenger: {
      call: jest.fn(),
    },
  },
}));

const renderProfileMetricsDeveloperOptions = (): ReturnType<
  typeof renderWithProvider
> =>
  renderWithProvider(<ProfileMetricsDeveloperOptionsSection />, {
    state: {
      engine: {
        backgroundState: {
          ProfileMetricsController: getDefaultProfileMetricsControllerState(),
        },
      },
    },
  });

describe('Profile metrics developer options', () => {
  const call = jest.mocked(Engine.controllerMessenger.call);

  beforeEach(() => {
    call.mockReset();
  });

  it.each<ProfileMetricsSyncResult>([
    { status: 'completed', queue: null, reconciliation: [] },
    { status: 'skipped', reason: 'not_opted_in' },
  ])('displays the returned $status result', async (result) => {
    call.mockResolvedValueOnce(result);
    const { getByTestId } = renderProfileMetricsDeveloperOptions();

    fireEvent.press(getByTestId(IDs.SYNC_NOW));

    await waitFor(() => {
      expect(getByTestId(IDs.RESULT)).toHaveTextContent(
        JSON.stringify(result, null, 2).replace(/\s+/g, ' '),
      );
    });
    expect(call).toHaveBeenCalledWith('ProfileMetricsController:syncNow');
    expect(getByTestId(IDs.STATUS)).toHaveTextContent(
      'Controller status: idle',
    );
  });

  it('disables repeated requests until the pending action completes', async () => {
    let resolve!: (result: ProfileMetricsSyncResult) => void;
    const promise = new Promise<ProfileMetricsSyncResult>((resolvePromise) => {
      resolve = resolvePromise;
    });
    call.mockReturnValueOnce(promise);
    const { getByTestId } = renderProfileMetricsDeveloperOptions();

    fireEvent.press(getByTestId(IDs.SYNC_NOW));
    fireEvent.press(getByTestId(IDs.SYNC_NOW));

    expect(getByTestId(IDs.SYNC_NOW)).toBeDisabled();
    expect(call).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolve({ status: 'completed', queue: null, reconciliation: [] });
      await promise;
    });
    expect(getByTestId(IDs.SYNC_NOW)).toBeEnabled();
  });

  it('shows a safe error and allows another attempt after rejection', async () => {
    call.mockRejectedValueOnce(new Error('sensitive backend payload'));
    const { getByTestId, queryByText } = renderProfileMetricsDeveloperOptions();

    fireEvent.press(getByTestId(IDs.SYNC_NOW));

    await waitFor(() => {
      expect(getByTestId(IDs.ERROR)).toBeOnTheScreen();
    });
    expect(queryByText('sensitive backend payload')).toBeNull();
    expect(getByTestId(IDs.SYNC_NOW)).toBeEnabled();
  });
});
