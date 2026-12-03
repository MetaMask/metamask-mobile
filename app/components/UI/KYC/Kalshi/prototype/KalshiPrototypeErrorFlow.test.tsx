// PROTOTYPE-DO-NOT-MERGE
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import {
  KalshiPrototypeErrorScreen,
  KalshiPrototypeErrorStub,
} from './KalshiPrototypeErrorFlow';
import { KalshiPrototypeErrorFlowSelectorsIDs } from './KalshiPrototypeErrorFlow.testIds';
import KalshiPrototypeStatusCard from './KalshiPrototypeStatusCard';
import { KalshiPrototypeStatusCardSelectorsIDs } from './KalshiPrototypeStatusCard.testIds';

// The glass header reads its flag from the store; the screens are rendered
// without one.
jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: () => false,
}));

// The scanner Rive needs a navigator for its replay-on-focus; this test has
// none.
jest.mock(
  '../../../Money/components/MoneyVbaHomeCard/MoneyVbaHomeCardHeroAnimation',
  () => () => null,
);

const IDS = KalshiPrototypeErrorFlowSelectorsIDs;

describe('KalshiPrototypeStatusCard with an error scenario', () => {
  it('shows the row’s card with the ID scan art, its CTA and a close button', () => {
    const onPress = jest.fn();
    const onClose = jest.fn();
    const { getByTestId, getByText } = render(
      <KalshiPrototypeStatusCard
        state="getStarted"
        errorScenario="01"
        onPress={onPress}
        onClose={onClose}
      />,
    );

    expect(getByText('We need a bit more info')).toBeOnTheScreen();
    expect(
      getByText(
        'We couldn’t use your ID. Try again with a valid government-issued ID.',
      ),
    ).toBeOnTheScreen();
    expect(getByText('Try again')).toBeOnTheScreen();
    expect(
      getByTestId(KalshiPrototypeStatusCardSelectorsIDs.THUMBNAIL),
    ).toBeOnTheScreen();

    fireEvent.press(
      getByTestId(KalshiPrototypeStatusCardSelectorsIDs.CONTAINER),
    );
    expect(onPress).toHaveBeenCalledTimes(1);
    fireEvent.press(
      getByTestId(KalshiPrototypeStatusCardSelectorsIDs.CLOSE_BUTTON),
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows no CTA on the final row, but still opens its screen', () => {
    const onPress = jest.fn();
    const { getByTestId, getByText, queryByTestId } = render(
      <KalshiPrototypeStatusCard
        state="getStarted"
        errorScenario="04"
        onPress={onPress}
        onClose={jest.fn()}
      />,
    );

    expect(getByText('We couldn’t verify your identity')).toBeOnTheScreen();
    expect(
      queryByTestId(
        `${KalshiPrototypeStatusCardSelectorsIDs.CONTAINER}-action`,
      ),
    ).toBeNull();
    fireEvent.press(
      getByTestId(KalshiPrototypeStatusCardSelectorsIDs.CONTAINER),
    );
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('KalshiPrototypeErrorScreen', () => {
  it('renders a retry row’s copy and wires both buttons and back', () => {
    const onPrimary = jest.fn();
    const onSecondary = jest.fn();
    const onBack = jest.fn();
    const { getByTestId, getByText, queryByTestId } = render(
      <KalshiPrototypeErrorScreen
        errorScenario="01"
        onPrimary={onPrimary}
        onSecondary={onSecondary}
        onBack={onBack}
      />,
    );

    expect(getByText('We need a bit more info')).toBeOnTheScreen();
    expect(
      getByText(
        'We couldn’t use that ID. Try a different government-issued ID.',
      ),
    ).toBeOnTheScreen();
    expect(getByText('Try again')).toBeOnTheScreen();
    expect(getByText('Not now')).toBeOnTheScreen();
    expect(queryByTestId(IDS.FOLLOW_ON_NOTE)).toBeNull();
    // The card's ID scan art as the hero, not an alert icon.
    expect(getByTestId(IDS.HERO)).toBeOnTheScreen();

    fireEvent.press(getByTestId(IDS.PRIMARY_BUTTON));
    fireEvent.press(getByTestId(IDS.SECONDARY_BUTTON));
    fireEvent.press(getByTestId(IDS.BACK_BUTTON));
    expect(onPrimary).toHaveBeenCalledTimes(1);
    expect(onSecondary).toHaveBeenCalledTimes(1);
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('renders the final row with Done, Contact support and the follow-on note', () => {
    const { getByTestId, getByText } = render(
      <KalshiPrototypeErrorScreen
        errorScenario="04"
        onPrimary={jest.fn()}
        onSecondary={jest.fn()}
        onBack={jest.fn()}
      />,
    );

    expect(getByText('Done')).toBeOnTheScreen();
    expect(getByText('Contact support')).toBeOnTheScreen();
    expect(getByTestId(IDS.FOLLOW_ON_NOTE)).toBeOnTheScreen();
    // The red X art as the hero.
    expect(getByTestId(IDS.HERO)).toBeOnTheScreen();
  });

  it('renders the checklist variant with one row per item', () => {
    const { getByTestId, getByText } = render(
      <KalshiPrototypeErrorScreen
        errorScenario="11"
        onPrimary={jest.fn()}
        onSecondary={jest.fn()}
        onBack={jest.fn()}
      />,
    );

    expect(
      getByTestId(`${IDS.CHECKLIST_ITEM}-document_resubmit`),
    ).toBeOnTheScreen();
    expect(
      getByTestId(`${IDS.CHECKLIST_ITEM}-selfie_resubmit`),
    ).toBeOnTheScreen();
    expect(getByText('Start')).toBeOnTheScreen();
    expect(getByTestId(IDS.HERO)).toBeOnTheScreen();
  });
});

describe('KalshiPrototypeErrorStub', () => {
  it('names the destination and code, and continues to the next stub', () => {
    const onNext = jest.fn();
    const onDone = jest.fn();
    const { getByTestId, getByText } = render(
      <KalshiPrototypeErrorStub
        errorScenario="11"
        chain="primary"
        index={0}
        onNext={onNext}
        onDone={onDone}
        onBack={jest.fn()}
      />,
    );

    expect(getByText('Stub: KP21 ID (Sumsub)')).toBeOnTheScreen();
    expect(
      getByText('[PROTO] Reached from error row 11, code document_resubmit.'),
    ).toBeOnTheScreen();
    fireEvent.press(getByTestId(IDS.STUB_BUTTON));
    expect(onNext).toHaveBeenCalledTimes(1);
    expect(onDone).not.toHaveBeenCalled();
  });

  it('ends the chain with Done', () => {
    const onNext = jest.fn();
    const onDone = jest.fn();
    const { getByTestId, getByText } = render(
      <KalshiPrototypeErrorStub
        errorScenario="11"
        chain="primary"
        index={1}
        onNext={onNext}
        onDone={onDone}
        onBack={jest.fn()}
      />,
    );

    expect(getByText('Done')).toBeOnTheScreen();
    fireEvent.press(getByTestId(IDS.STUB_BUTTON));
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onNext).not.toHaveBeenCalled();
  });

  it('renders nothing for a step the chain does not have', () => {
    const { toJSON } = render(
      <KalshiPrototypeErrorStub
        errorScenario="01"
        chain="followOn"
        index={0}
        onNext={jest.fn()}
        onDone={jest.fn()}
        onBack={jest.fn()}
      />,
    );
    expect(toJSON()).toBeNull();
  });
});
