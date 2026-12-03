// PROTOTYPE-DO-NOT-MERGE
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { NavigationContainer } from '@react-navigation/native';
import KalshiPrototypeErrorFlow, {
  KalshiPrototypeErrorScreen,
  KalshiPrototypeErrorStub,
} from './KalshiPrototypeErrorFlow';
import { KalshiPrototypeStepUpSelectorsIDs } from './KalshiPrototypeStepUp.testIds';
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
        errorScenario="08a"
        onPress={onPress}
        onClose={onClose}
      />,
    );

    expect(getByText('Let’s fix a few details')).toBeOnTheScreen();
    expect(
      getByText('Retake the photo of your ID to finish verifying.'),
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

  it('fills the item count into the multi-item card', () => {
    const { getByText } = render(
      <KalshiPrototypeStatusCard
        state="getStarted"
        errorScenario="11"
        onPress={jest.fn()}
        onClose={jest.fn()}
      />,
    );
    expect(getByText('2 things need another look.')).toBeOnTheScreen();
    expect(getByText('Continue')).toBeOnTheScreen();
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

    expect(getByText('We can’t verify you')).toBeOnTheScreen();
    expect(
      getByText('You can’t use this feature right now.'),
    ).toBeOnTheScreen();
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
    const { getByTestId, getByText } = render(
      <KalshiPrototypeErrorScreen
        errorScenario="08a"
        onPrimary={onPrimary}
        onSecondary={onSecondary}
        onBack={onBack}
      />,
    );

    expect(getByText('Let’s fix a few details')).toBeOnTheScreen();
    expect(
      getByText('Retake the photo of your ID to finish verifying.'),
    ).toBeOnTheScreen();
    expect(getByText('Try again')).toBeOnTheScreen();
    expect(getByText('Not now')).toBeOnTheScreen();
    // The card's ID scan art as the hero, not an alert icon.
    expect(getByTestId(IDS.HERO)).toBeOnTheScreen();

    fireEvent.press(getByTestId(IDS.PRIMARY_BUTTON));
    fireEvent.press(getByTestId(IDS.SECONDARY_BUTTON));
    fireEvent.press(getByTestId(IDS.BACK_BUTTON));
    expect(onPrimary).toHaveBeenCalledTimes(1);
    expect(onSecondary).toHaveBeenCalledTimes(1);
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('renders the final row with Got it only, and no support line', () => {
    const { getByTestId, getByText, queryByTestId, queryByText } = render(
      <KalshiPrototypeErrorScreen
        errorScenario="04"
        onPrimary={jest.fn()}
        onSecondary={jest.fn()}
        onBack={jest.fn()}
      />,
    );

    expect(getByText('We can’t verify your identity')).toBeOnTheScreen();
    expect(
      getByText('You can’t use this feature right now.'),
    ).toBeOnTheScreen();
    expect(getByText('Got it')).toBeOnTheScreen();
    expect(queryByTestId(IDS.SECONDARY_BUTTON)).toBeNull();
    expect(queryByText('Contact support')).toBeNull();
    expect(queryByText(/\[PROTO\]/)).toBeNull();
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
    expect(getByText('Let’s fix a few details')).toBeOnTheScreen();
    expect(getByText('Fix these to finish verifying.')).toBeOnTheScreen();
    expect(getByText('1. Retake your ID photo')).toBeOnTheScreen();
    expect(getByText('2. Redo your face scan')).toBeOnTheScreen();
    expect(getByText('Continue')).toBeOnTheScreen();
    expect(getByText('Not now')).toBeOnTheScreen();
    expect(getByTestId(IDS.HERO)).toBeOnTheScreen();
  });
});

describe('KalshiPrototypeErrorFlow', () => {
  const renderFlow = (errorScenario: '05' | '06a', onLeave = jest.fn()) =>
    render(
      <NavigationContainer>
        <KalshiPrototypeErrorFlow
          errorScenario={errorScenario}
          onLeave={onLeave}
        />
      </NavigationContainer>,
    );

  it('opens the real step-up page straight from the row 05 card, then its stub', async () => {
    const { findByTestId, getByTestId, queryByTestId, findByText } =
      renderFlow('05');

    expect(
      await findByTestId(KalshiPrototypeStepUpSelectorsIDs.CONTAINER),
    ).toBeOnTheScreen();
    // No error screen in front of it.
    expect(queryByTestId(IDS.SCREEN)).toBeNull();

    fireEvent.press(
      getByTestId(KalshiPrototypeStepUpSelectorsIDs.CONTINUE_BUTTON),
    );
    expect(
      await findByText('Stub: KP24 ID and selfie (Level 2 step-up, Sumsub)'),
    ).toBeOnTheScreen();
  });

  it('leaves from the row 05 step-up page with Not now', async () => {
    const onLeave = jest.fn();
    const { findByTestId } = renderFlow('05', onLeave);

    fireEvent.press(
      await findByTestId(KalshiPrototypeStepUpSelectorsIDs.NOT_NOW_BUTTON),
    );
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it('opens the error screen for the other neutral rows, then the stub', async () => {
    const { findByTestId, getByTestId, findByText } = renderFlow('06a');

    expect(await findByTestId(IDS.SCREEN)).toBeOnTheScreen();
    fireEvent.press(getByTestId(IDS.PRIMARY_BUTTON));
    expect(
      await findByText('Stub: KP21 ID and selfie (Sumsub), ID part'),
    ).toBeOnTheScreen();
  });
});

describe('KalshiPrototypeErrorScreen without a screen', () => {
  it('renders nothing for row 05, which opens the step-up page instead', () => {
    const { toJSON } = render(
      <KalshiPrototypeErrorScreen
        errorScenario="05"
        onPrimary={jest.fn()}
        onSecondary={jest.fn()}
        onBack={jest.fn()}
      />,
    );
    expect(toJSON()).toBeNull();
  });
});

describe('KalshiPrototypeErrorStub', () => {
  it('names the destination and code, and continues to the next stub', () => {
    const onNext = jest.fn();
    const onDone = jest.fn();
    const { getByTestId, getByText } = render(
      <KalshiPrototypeErrorStub
        errorScenario="11"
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
        errorScenario="04"
        index={0}
        onNext={jest.fn()}
        onDone={jest.fn()}
        onBack={jest.fn()}
      />,
    );
    expect(toJSON()).toBeNull();
  });
});
