import React from 'react';
import { Modal } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import {
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
} from '@metamask/perps-controller';
import PerpsCrossMarginInfoButton from './PerpsCrossMarginInfoButton';
import { PerpsBottomSheetTooltipSelectorsIDs } from '../../Perps.testIds';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { PERPS_CROSS_MARGIN_SURFACE } from '../../constants/perpsAnalytics';

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(() => false),
}));

const mockTrack = jest.fn();
jest.mock('../../hooks/usePerpsEventTracking', () => ({
  usePerpsEventTracking: () => ({ track: mockTrack }),
}));

const renderButton = (hasLiquidationPrice = false) =>
  render(
    <PerpsCrossMarginInfoButton
      hasLiquidationPrice={hasLiquidationPrice}
      surface={PERPS_CROSS_MARGIN_SURFACE.POSITION_CARD}
      symbol="BTC"
      testID="cross-info"
    />,
  );

describe('PerpsCrossMarginInfoButton', () => {
  beforeEach(() => {
    mockTrack.mockClear();
  });

  it('expands the small info icon to a 44pt tap target', () => {
    renderButton();

    // 20pt icon plus 12pt of slop on every side.
    expect(screen.getByTestId('cross-info')).toHaveProp('hitSlop', 12);
  });

  it('closes the explanation on the native modal dismissal request', () => {
    renderButton();
    fireEvent.press(screen.getByTestId('cross-info'));

    fireEvent(screen.UNSAFE_getByType(Modal), 'requestClose');

    expect(
      screen.queryByTestId(PerpsBottomSheetTooltipSelectorsIDs.CONTENT),
    ).not.toBeOnTheScreen();
  });

  it('tracks the explainer as viewed with its surface', () => {
    renderButton();

    fireEvent.press(screen.getByTestId('cross-info'));

    expect(mockTrack).toHaveBeenCalledWith(
      MetaMetricsEvents.PERPS_UI_INTERACTION,
      {
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
          PERPS_EVENT_VALUE.INTERACTION_TYPE.CROSS_MARGIN_EXPLAINER_VIEWED,
        [PERPS_EVENT_PROPERTY.SURFACE]:
          PERPS_CROSS_MARGIN_SURFACE.POSITION_CARD,
        [PERPS_EVENT_PROPERTY.ASSET]: 'BTC',
      },
    );
  });

  it.each([
    [
      false,
      'This position has no liquidation price at your current account value. It can change with the P&L of your other positions.',
    ],
    [true, 'This price moves with the P&L of your other positions.'],
  ] as const)(
    'opens the explanation with hasLiquidationPrice=%s',
    (hasLiquidationPrice, explanation) => {
      renderButton(hasLiquidationPrice);

      fireEvent.press(screen.getByTestId('cross-info'));

      expect(
        screen.getByTestId(PerpsBottomSheetTooltipSelectorsIDs.CONTENT),
      ).toHaveTextContent(explanation);
      expect(
        screen.getByTestId(PerpsBottomSheetTooltipSelectorsIDs.TITLE_TAG),
      ).toHaveTextContent('Cross');
    },
  );
});
