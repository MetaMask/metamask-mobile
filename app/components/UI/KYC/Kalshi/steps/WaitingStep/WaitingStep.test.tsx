import React from 'react';
import { fireEvent } from '@testing-library/react-native';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import { KycPendingV2SelectorsIDs } from '../../../Views/Status/KycPendingV2';
import WaitingStep from './WaitingStep';

describe('WaitingStep', () => {
  it('lets the user leave and come back later', () => {
    const onBack = jest.fn();
    const screen = renderWithProvider(<WaitingStep onBack={onBack} />);

    fireEvent.press(
      screen.getByTestId(KycPendingV2SelectorsIDs.COME_BACK_LATER_BUTTON),
    );

    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
