import '../../../../../../tests/component-view/mocks';
import { fireEvent, waitFor, within } from '@testing-library/react-native';
import { renderPredictNext } from '../../../../../../tests/component-view/renderers/predictNext';
import {
  configurePredictNextFeeds,
  makePredictNextSummary,
  messengerCall,
} from '../../../../../../tests/component-view/fixtures/predictNext';
import { strings } from '../../../../../../locales/i18n';
import { PredictHomeTestIds } from './PredictHome.testIds';

const HOME_TITLE = strings('predict_next.home_title');

const EMPTY_SUMMARY = makePredictNextSummary({
  availableBalance: '0',
  positionsValue: '0',
  claimableValue: '0',
  totalValue: '0',
  unrealizedPnl: '0',
});

const expectHomeTitle = (
  view: ReturnType<typeof renderPredictNext>,
  paddingBottom: number,
): void => {
  const titleSection = view.getByTestId(PredictHomeTestIds.TITLE_SECTION);
  expect(titleSection).toHaveStyle({ paddingTop: 24, paddingBottom });
  expect(within(titleSection).getByText(HOME_TITLE)).toHaveStyle({
    fontFamily: 'GrotzecCond-Bold',
    fontSize: 24,
    lineHeight: 32,
  });
};

describe('PredictHome title', () => {
  beforeEach(() => {
    messengerCall.mockClear();
    configurePredictNextFeeds();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('renders the signed-in title in HeadingLg Hero, 24px above and 12px above the balance', async () => {
    const view = renderPredictNext();

    await view.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT);

    expectHomeTitle(view, 12);
  });

  it('renders the signed-out title 16px above the onboarding banner', async () => {
    configurePredictNextFeeds({ summary: EMPTY_SUMMARY });
    const view = renderPredictNext(false, {
      kalshiAccount: { step: 'terms', status: null },
    });

    await view.findByTestId(PredictHomeTestIds.GET_STARTED_BANNER);

    expectHomeTitle(view, 16);
  });

  it('keeps the title style and balance spacing while the account status loads', async () => {
    const fixture = messengerCall.getMockImplementation();
    messengerCall.mockImplementation((action: string, ...args: unknown[]) =>
      action === 'PredictDeviceAuthService:getA2t'
        ? new Promise(() => undefined)
        : fixture?.(action, ...args),
    );
    const view = renderPredictNext(false, {
      kalshiAccount: {
        step: 'decision',
        status: 'approved',
        canReadStatus: true,
      },
    });

    await view.findByTestId(PredictHomeTestIds.BALANCE_LOADING);

    expectHomeTitle(view, 12);
  });

  it('keeps the title style and balance spacing when the venue is blocked', async () => {
    const view = renderPredictNext(false, { geolocation: { country: 'PT' } });

    await view.findByTestId(PredictHomeTestIds.BALANCE_GEO_BLOCKED);

    expectHomeTitle(view, 12);
  });

  it('collapses the header to the compact title once the measured title section scrolls away', async () => {
    const view = renderPredictNext();
    await view.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT);
    const expectCompactTitleOpacity = (opacity: number): void => {
      let node = view.getByTestId(PredictHomeTestIds.HEADER_TITLE).parent;
      while (node && !node.props.jestAnimatedStyle) {
        node = node.parent;
      }
      if (!node) {
        throw new Error('Expected the compact header title animation');
      }
      expect(node).toHaveAnimatedStyle({ opacity });
    };

    expectCompactTitleOpacity(0);

    // The signed-in title section measures 24 + 32 + 12 = 68pt.
    fireEvent(view.getByTestId(PredictHomeTestIds.TITLE_SECTION), 'layout', {
      nativeEvent: { layout: { height: 68 } },
    });
    fireEvent.scroll(view.getByTestId(PredictHomeTestIds.SCROLL), {
      nativeEvent: { contentOffset: { y: 67 } },
    });

    expectCompactTitleOpacity(0);

    fireEvent.scroll(view.getByTestId(PredictHomeTestIds.SCROLL), {
      nativeEvent: { contentOffset: { y: 68 } },
    });

    await waitFor(() => expectCompactTitleOpacity(1));
  });
});
