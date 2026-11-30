import React from 'react';
import { fireEvent } from '@testing-library/react-native';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import KycRejectedV2, { KycRejectedV2SelectorsIDs } from './KycRejectedV2';

const mockGoBack = jest.fn();
const mockOnAction = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    goBack: mockGoBack,
  }),
}));

describe('KycRejectedV2', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockOnAction.mockResolvedValue(undefined);
  });

  it('navigates back from the header', () => {
    const { getByTestId } = renderWithProvider(
      <KycRejectedV2 action="contactSupport" onAction={mockOnAction} />,
    );

    fireEvent.press(getByTestId(KycRejectedV2SelectorsIDs.BACK_BUTTON));

    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('reports the rejected result as viewed through the supplied callback', () => {
    const onResultViewed = jest.fn();

    renderWithProvider(
      <KycRejectedV2
        action="contactSupport"
        onAction={mockOnAction}
        onResultViewed={onResultViewed}
      />,
    );

    expect(onResultViewed).toHaveBeenCalledTimes(1);
  });
});
