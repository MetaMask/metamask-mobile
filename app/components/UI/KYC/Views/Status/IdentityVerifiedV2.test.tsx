import React from 'react';
import { act, fireEvent } from '@testing-library/react-native';
import { strings } from '../../../../../../locales/i18n';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import KycIdentityVerifiedV2, {
  KycIdentityVerifiedV2SelectorsIDs,
} from './IdentityVerifiedV2';
import { useTrackKycResultViewed } from '../../hooks/useTrackKycResultViewed';
import { useReduceMotionState } from '../../../Money/hooks/useReduceMotion';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import { VerifiedCheckAnimationSelectors } from '../../components/VerifiedCheckAnimation.testIds';
import { VERIFIED_SUCCESS_ENTRANCE_TIMEOUT_MS } from '../../hooks/useVerifiedSuccessCascade';
import {
  playSuccessNotification,
  fireImpact,
  ImpactMoment,
} from '../../../../../util/haptics';

jest.mock('../../hooks/useTrackKycResultViewed');

jest.mock('../../../Money/hooks/useReduceMotion', () => ({
  useReduceMotionState: jest.fn(),
}));

jest.mock('../../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: jest.fn(),
}));

jest.mock('../../../../../util/deviceCapability', () => ({
  getHardwareTier: jest.fn(() => 'HIGH'),
}));

jest.mock('../../../../../util/haptics', () => ({
  playSuccessNotification: jest.fn(async () => undefined),
  fireImpact: jest.fn(),
  ImpactMoment: {
    PrimaryCTA: 'primaryCta',
  },
}));

const mockUseReduceMotionState = jest.mocked(useReduceMotionState);
const mockUseNetworkTier = jest.mocked(useNetworkTier);

describe('KycIdentityVerifiedV2', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseReduceMotionState.mockReturnValue(true);
    mockUseNetworkTier.mockReturnValue('WIFI');
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('renders the verified copy', () => {
    const onExit = jest.fn();
    const onContinue = jest.fn();
    const { getByText } = renderWithProvider(
      <KycIdentityVerifiedV2 onExit={onExit} onContinue={onContinue} />,
    );

    expect(getByText(strings('kyc.identity_verified.title'))).toBeOnTheScreen();
    expect(
      getByText(strings('kyc.identity_verified.description')),
    ).toBeOnTheScreen();
    expect(onContinue).not.toHaveBeenCalled();
    expect(onExit).not.toHaveBeenCalled();
  });

  it('hands Continue to the caller', () => {
    const onExit = jest.fn();
    const onContinue = jest.fn();
    const { getByTestId } = renderWithProvider(
      <KycIdentityVerifiedV2 onExit={onExit} onContinue={onContinue} />,
    );

    fireEvent.press(
      getByTestId(KycIdentityVerifiedV2SelectorsIDs.CONTINUE_BUTTON),
    );

    expect(onContinue).toHaveBeenCalledTimes(1);
    expect(fireImpact).toHaveBeenCalledWith(ImpactMoment.PrimaryCTA);
    expect(onExit).not.toHaveBeenCalled();
  });

  it('hands Back to the caller', () => {
    const onExit = jest.fn();
    const onContinue = jest.fn();
    const { getByTestId } = renderWithProvider(
      <KycIdentityVerifiedV2 onExit={onExit} onContinue={onContinue} />,
    );

    fireEvent.press(getByTestId(KycIdentityVerifiedV2SelectorsIDs.BACK_BUTTON));

    expect(onExit).toHaveBeenCalledTimes(1);
    expect(onContinue).not.toHaveBeenCalled();
  });

  it('reports the approved result as viewed', () => {
    renderWithProvider(
      <KycIdentityVerifiedV2 onExit={jest.fn()} onContinue={jest.fn()} />,
    );

    expect(useTrackKycResultViewed).toHaveBeenCalledWith('approved');
  });

  it.each([
    ['Reduce Motion is on', true, 'WIFI'],
    ['there is no network', false, 'NONE'],
  ] as const)(
    'shows the static checkmark and a pressable button when %s',
    (_, reduceMotion, networkTier) => {
      mockUseReduceMotionState.mockReturnValue(reduceMotion);
      mockUseNetworkTier.mockReturnValue(networkTier);

      const { getByTestId } = renderWithProvider(
        <KycIdentityVerifiedV2 onExit={jest.fn()} onContinue={jest.fn()} />,
      );

      expect(
        getByTestId(VerifiedCheckAnimationSelectors.CHECK_IMAGE),
      ).toBeOnTheScreen();
      expect(getByTestId(KycIdentityVerifiedV2SelectorsIDs.FOOTER)).toHaveProp(
        'pointerEvents',
        'auto',
      );
    },
  );

  it('keeps Continue pressable when the network returns after a static open', () => {
    mockUseReduceMotionState.mockReturnValue(false);
    mockUseNetworkTier.mockReturnValue('NONE');
    const { getByTestId, rerender } = renderWithProvider(
      <KycIdentityVerifiedV2 onExit={jest.fn()} onContinue={jest.fn()} />,
    );

    expect(getByTestId(KycIdentityVerifiedV2SelectorsIDs.FOOTER)).toHaveProp(
      'pointerEvents',
      'auto',
    );

    mockUseNetworkTier.mockReturnValue('WIFI');
    rerender(
      <KycIdentityVerifiedV2 onExit={jest.fn()} onContinue={jest.fn()} />,
    );

    expect(getByTestId(KycIdentityVerifiedV2SelectorsIDs.FOOTER)).toHaveProp(
      'pointerEvents',
      'auto',
    );
  });

  it('plays the tick and ignores Continue until its fade-in starts', () => {
    jest.useFakeTimers();
    mockUseReduceMotionState.mockReturnValue(false);
    const onContinue = jest.fn();
    const { getByTestId } = renderWithProvider(
      <KycIdentityVerifiedV2 onExit={jest.fn()} onContinue={onContinue} />,
    );

    expect(
      getByTestId(VerifiedCheckAnimationSelectors.CHECK_ANIMATION),
    ).toBeOnTheScreen();
    expect(getByTestId(KycIdentityVerifiedV2SelectorsIDs.FOOTER)).toHaveProp(
      'pointerEvents',
      'none',
    );
    fireEvent.press(
      getByTestId(KycIdentityVerifiedV2SelectorsIDs.CONTINUE_BUTTON),
    );
    expect(onContinue).not.toHaveBeenCalled();

    act(() => {
      jest.advanceTimersByTime(VERIFIED_SUCCESS_ENTRANCE_TIMEOUT_MS);
    });

    expect(getByTestId(KycIdentityVerifiedV2SelectorsIDs.FOOTER)).toHaveProp(
      'pointerEvents',
      'auto',
    );
  });

  it('plays a success haptic when the static checkmark is shown', () => {
    jest.mocked(playSuccessNotification).mockClear();

    renderWithProvider(
      <KycIdentityVerifiedV2 onExit={jest.fn()} onContinue={jest.fn()} />,
    );

    expect(playSuccessNotification).toHaveBeenCalledTimes(1);
  });

  it('plays a success haptic when the verified tick starts', () => {
    jest.mocked(playSuccessNotification).mockClear();
    mockUseReduceMotionState.mockReturnValue(false);
    mockUseNetworkTier.mockReturnValue('WIFI');

    renderWithProvider(
      <KycIdentityVerifiedV2 onExit={jest.fn()} onContinue={jest.fn()} />,
    );

    expect(playSuccessNotification).toHaveBeenCalledTimes(1);
  });
});
