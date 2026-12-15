import React from 'react';
import { fireEvent } from '@testing-library/react-native';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import { backgroundState } from '../../../../../util/test/initial-root-state';
import { strings } from '../../../../../../locales/i18n';
import CashbackUnclaimableSheet from './CashbackUnclaimableSheet';
import { CashbackPanelSelectors } from './CashbackPanel.testIds';

const mockOnCloseBottomSheet = jest.fn((cb?: () => void) => cb?.());

jest.mock('@metamask/design-system-react-native', () => {
  const actual = jest.requireActual('@metamask/design-system-react-native');
  const { forwardRef, useImperativeHandle } = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const MockBottomSheet = forwardRef(
    (
      { children, testID }: { children: React.ReactNode; testID?: string },
      ref: React.Ref<{ onCloseBottomSheet: (cb?: () => void) => void }>,
    ) => {
      useImperativeHandle(ref, () => ({
        onCloseBottomSheet: mockOnCloseBottomSheet,
        onOpenBottomSheet: jest.fn(),
      }));
      return <View testID={testID}>{children}</View>;
    },
  );
  return { ...actual, BottomSheet: MockBottomSheet };
});

const renderSheet = (onClose = jest.fn()) => ({
  onClose,
  ...renderWithProvider(<CashbackUnclaimableSheet onClose={onClose} />, {
    state: { engine: { backgroundState } },
  }),
});

describe('CashbackUnclaimableSheet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('explains that cashback cannot be claimed right now', () => {
    const { getByTestId, getByText } = renderSheet();

    expect(
      getByTestId(CashbackPanelSelectors.UNCLAIMABLE_SHEET),
    ).toBeOnTheScreen();
    expect(getByText("Can't claim right now")).toBeOnTheScreen();
    expect(
      getByTestId(CashbackPanelSelectors.UNCLAIMABLE_SHEET_DESCRIPTION),
    ).toHaveTextContent(
      "Cashback isn't available to claim right now. Try again later.",
    );
    expect(
      getByTestId(CashbackPanelSelectors.UNCLAIMABLE_SHEET_GOT_IT),
    ).toHaveTextContent(
      strings('card.card_home.cashback_panel.unclaimable_got_it'),
    );
  });

  it('shows a specific reason when one is passed', () => {
    const { getByTestId } = renderWithProvider(
      <CashbackUnclaimableSheet
        description="Your Money account cannot sign this claim"
        onClose={jest.fn()}
      />,
      { state: { engine: { backgroundState } } },
    );

    expect(
      getByTestId(CashbackPanelSelectors.UNCLAIMABLE_SHEET_DESCRIPTION),
    ).toHaveTextContent('Your Money account cannot sign this claim');
  });

  it('closes the sheet from Got it', () => {
    const { getByTestId } = renderSheet();

    fireEvent.press(
      getByTestId(CashbackPanelSelectors.UNCLAIMABLE_SHEET_GOT_IT),
    );

    expect(mockOnCloseBottomSheet).toHaveBeenCalledTimes(1);
  });
});
