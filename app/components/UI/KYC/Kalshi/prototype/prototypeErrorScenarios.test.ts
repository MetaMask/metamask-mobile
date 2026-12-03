// PROTOTYPE-DO-NOT-MERGE
import { renderHook } from '@testing-library/react-native';
import { useKalshiPrototypeRuntime } from './useKalshiPrototype';
import {
  PROTOTYPE_ERROR_CHECKLIST_COPY,
  PROTOTYPE_ERROR_PUSH_COPY,
  PROTOTYPE_ERROR_SCENARIO_IDS,
  PROTOTYPE_ERROR_SCENARIOS,
  getPrototypeErrorArt,
  getPrototypeErrorCardBody,
  getPrototypeErrorCodesLabel,
  getPrototypeErrorPush,
  getPrototypeErrorScreenBody,
  getPrototypeErrorStub,
  getPrototypeErrorStubLine,
  isPrototypeErrorScenarioId,
  type PrototypeErrorScenarioId,
} from './prototypeErrorScenarios';
import {
  activateKalshiPrototypeErrorScenario,
  activateKalshiPrototypeScenario,
  clearKalshiPrototypeErrorScenario,
  dismissKalshiPrototypeCard,
  getKalshiPrototypeRuntime,
  isKalshiPrototypeActive,
  resetKalshiPrototype,
} from './prototypeRuntime';

// The runtime reaches the Engine only through the injection's boundary swap;
// the test mocks it so the unit stays light.
jest.mock('../../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      KycController: {
        state: {},
        fetchSessionDisclaimers: jest.fn(),
      },
    },
  },
}));

const devGlobal = globalThis as { __DEV__?: boolean };
const originalDev = devGlobal.__DEV__;

/** George's 10 retry reasons: the only codes behind the retry entries. */
const RETRY_REASONS = [
  'poa_required',
  'edd_required',
  'document_required',
  'selfie_required',
  'document_resubmit',
  'selfie_resubmit',
  'poa_resubmit',
  'invalid_phone',
  'invalid_address',
  'other',
];

/** George's 18 failure codes: final, after the retries are used up. */
const FAILURE_CODES = [
  'document_invalid',
  'document_expired',
  'selfie_mismatch',
  'liveness_failed',
  'data_mismatch',
  'match_failed',
  'match_id_failed',
  'sanctions',
  'compliance',
  'age_restricted',
  'region_restricted',
  'duplicate',
  'uniqueness_claimed',
  'document_forgery',
  'replay',
  'other',
  'consumer_rejected',
  'sharing_not_allowed',
];

/** Every code George listed: 18 failure codes and 10 retry codes. */
const BOARD_CODES = [
  'document_invalid',
  'document_expired',
  'selfie_mismatch',
  'liveness_failed',
  'data_mismatch',
  'match_failed',
  'match_id_failed',
  'sanctions',
  'compliance',
  'age_restricted',
  'region_restricted',
  'duplicate',
  'uniqueness_claimed',
  'document_forgery',
  'replay',
  'other',
  'consumer_rejected',
  'sharing_not_allowed',
  'edd_required',
  'document_required',
  'selfie_required',
  'poa_required',
  'document_resubmit',
  'selfie_resubmit',
  'poa_resubmit',
  'invalid_phone',
  'invalid_address',
];

const ALL_IDS = PROTOTYPE_ERROR_SCENARIO_IDS;
const ids = (...wanted: string[]) =>
  ALL_IDS.filter((id) => wanted.some((row) => id.startsWith(row)));

/** Every user-facing string an entry shows (card, screen, checklist). */
const userFacingCopy = (id: PrototypeErrorScenarioId): string[] => {
  const { card, screen } = PROTOTYPE_ERROR_SCENARIOS[id];
  return [
    card.title,
    getPrototypeErrorCardBody(id),
    card.action ?? '',
    screen?.title ?? '',
    screen?.body ?? '',
    screen?.primary ?? '',
    screen?.secondary ?? '',
    ...(screen?.checklist ?? []).flatMap((item) => [
      item.title,
      item.description ?? '',
    ]),
  ];
};

/** Entries with an error screen (all but row 05). */
const withScreen = (id: PrototypeErrorScenarioId) => {
  const { screen } = PROTOTYPE_ERROR_SCENARIOS[id];
  if (!screen) {
    throw new Error(`${id} has no error screen`);
  }
  return screen;
};

describe('prototypeErrorScenarios', () => {
  it('lists the retry entries 05 to 11 (06, 08 and 09 split by code), then the final row 04', () => {
    expect(ALL_IDS).toEqual([
      '05',
      '06a',
      '06b',
      '06c',
      '07',
      '08a',
      '08b',
      '08c',
      '09a',
      '09b',
      '10',
      '11',
      '04',
    ]);
    ALL_IDS.forEach((id) => {
      expect(PROTOTYPE_ERROR_SCENARIOS[id].id).toBe(id);
      expect(PROTOTYPE_ERROR_SCENARIOS[id].codes.length).toBeGreaterThan(0);
    });
  });

  it('covers every code on the board', () => {
    const covered = new Set(
      ALL_IDS.flatMap((id) => PROTOTYPE_ERROR_SCENARIOS[id].codes),
    );
    BOARD_CODES.forEach((code) => expect(covered).toContain(code));
  });

  it('drives the retry entries only with the 10 retry reasons', () => {
    const retryCodes = new Set(
      ALL_IDS.filter((id) => id !== '04').flatMap(
        (id) => PROTOTYPE_ERROR_SCENARIOS[id].codes,
      ),
    );
    expect([...retryCodes].sort()).toEqual([...RETRY_REASONS].sort());
  });

  it('sends every failure code to the final row 04 and nowhere else', () => {
    expect([...PROTOTYPE_ERROR_SCENARIOS['04'].codes].sort()).toEqual(
      [...FAILURE_CODES].sort(),
    );
    ALL_IDS.filter((id) => id !== '04').forEach((id) =>
      PROTOTYPE_ERROR_SCENARIOS[id].codes.forEach((code) =>
        // "other" is both a retry reason and a failure code.
        expect(code === 'other' || !FAILURE_CODES.includes(code)).toBe(true),
      ),
    );
  });

  it('never names a failure reason in the final row’s copy', () => {
    userFacingCopy('04').forEach((line) =>
      FAILURE_CODES.forEach((code) => expect(line).not.toContain(code)),
    );
    expect(PROTOTYPE_ERROR_CHECKLIST_COPY.document_invalid).toBeUndefined();
    expect(PROTOTYPE_ERROR_CHECKLIST_COPY.selfie_mismatch).toBeUndefined();
  });

  it('maps entries to the board tones and titles by tone', () => {
    ALL_IDS.forEach((id) => {
      const { tone, card, screen } = PROTOTYPE_ERROR_SCENARIOS[id];
      const row = id.slice(0, 2);
      // Neutral for the *_required step-ups, amber for the rest.
      if (row === '04') {
        expect(tone).toBe('red');
      } else if (['05', '06', '07'].includes(row)) {
        expect(tone).toBe('neutral');
        expect(card.title).toBe('One more step to verify');
        if (screen) {
          expect(screen.title).toBe('One more step to verify');
        }
      } else {
        expect(tone).toBe('amber');
        expect(card.title).toBe('Let’s fix a few details');
        expect(withScreen(id).title).toBe('Let’s fix a few details');
      }
    });
  });

  it('gives the final row the short card title, the full screen title and Got it only', () => {
    const final = PROTOTYPE_ERROR_SCENARIOS['04'];
    expect(final.card.title).toBe('We can’t verify you');
    expect(final.card.body).toBe('You can’t use this feature right now.');
    expect(final.card.action).toBeUndefined();
    expect(withScreen('04').title).toBe('We can’t verify your identity');
    expect(withScreen('04').body).toBe('You can’t use this feature right now.');
    expect(withScreen('04').primary).toBe('Got it');
    expect(withScreen('04').secondary).toBeUndefined();
    expect(final.primaryAction).toBe('leave');
  });

  it('opens one screen per entry: the real step-up page for row 05, an error screen for the rest', () => {
    ALL_IDS.forEach((id) => {
      const { opensStepUp, screen } = PROTOTYPE_ERROR_SCENARIOS[id];
      if (id === '05') {
        expect(opensStepUp).toBe(true);
        expect(screen).toBeUndefined();
        expect(getPrototypeErrorScreenBody(id)).toBeUndefined();
      } else {
        expect(opensStepUp).toBeFalsy();
        expect(screen).toBeDefined();
      }
    });
  });

  it('gives every other entry a card CTA and Not now on the screen', () => {
    ALL_IDS.filter((id) => id !== '04' && id !== '05').forEach((id) => {
      const { card } = PROTOTYPE_ERROR_SCENARIOS[id];
      expect(card.action).toEqual(withScreen(id).primary);
      expect(withScreen(id).secondary).toBe('Not now');
    });
    expect(PROTOTYPE_ERROR_SCENARIOS['05'].card.action).toBe('Continue');
  });

  it('uses Ali’s buttons per row', () => {
    const primary = (id: PrototypeErrorScenarioId) => withScreen(id).primary;
    ids('08a', '10').forEach((id) => expect(primary(id)).toBe('Try again'));
    ids('08b').forEach((id) => expect(primary(id)).toBe('Redo face scan'));
    ids('09').forEach((id) => expect(primary(id)).toBe('Check details'));
    ids('06', '11').forEach((id) => expect(primary(id)).toBe('Continue'));
    ids('07', '08c').forEach((id) =>
      expect(primary(id)).toBe('Upload document'),
    );
  });

  it('says face scan, never selfie, in anything a user reads', () => {
    ALL_IDS.forEach((id) =>
      userFacingCopy(id).forEach((line) =>
        expect(line.toLowerCase()).not.toContain('selfie'),
      ),
    );
  });

  it('ends body text with a period, and titles and buttons without one', () => {
    ALL_IDS.forEach((id) => {
      const { card, screen } = PROTOTYPE_ERROR_SCENARIOS[id];
      [card.body, screen?.body ?? '.'].forEach((line) =>
        expect(line).toMatch(/\.$/),
      );
      [
        card.title,
        card.action ?? '',
        screen?.title ?? '',
        screen?.primary ?? '',
        screen?.secondary ?? '',
        ...(screen?.checklist ?? []).map((item) => item.title),
      ].forEach((line) => expect(line).not.toMatch(/\.$/));
    });
  });

  it('fills the checklist count into row 11’s card body', () => {
    expect(PROTOTYPE_ERROR_SCENARIOS['11'].card.body).toBe(
      '{{count}} things need another look.',
    );
    expect(getPrototypeErrorCardBody('11')).toBe('2 things need another look.');
    expect(getPrototypeErrorCardBody('08a')).toBe(
      'Retake the photo of your ID to finish verifying.',
    );
  });

  it('shows the row 11 checklist with its intro and Ali’s labels', () => {
    expect(getPrototypeErrorScreenBody('11')).toBe(
      'Fix these to finish verifying.',
    );
    expect(withScreen('11').checklist).toEqual([
      {
        code: 'document_resubmit',
        title: 'Retake your ID photo',
        description: 'Show all four corners in good light.',
      },
      {
        code: 'selfie_resubmit',
        title: 'Redo your face scan',
        description:
          'Face the camera in good light, without a hat or sunglasses.',
      },
    ]);
    expect(PROTOTYPE_ERROR_CHECKLIST_COPY.invalid_phone.description).toBe(
      undefined,
    );
  });

  it('stores push copy per tone that never names the reason', () => {
    expect(getPrototypeErrorPush('05')).toEqual({
      title: 'One more step to verify',
      body: 'Open MetaMask to finish verifying.',
    });
    expect(getPrototypeErrorPush('08a')).toEqual({
      title: 'Let’s fix a few details',
      body: 'Open MetaMask to fix them.',
    });
    expect(getPrototypeErrorPush('04')).toEqual({
      title: 'Verification update',
      body: 'Open MetaMask to see your verification status.',
    });
    expect(PROTOTYPE_ERROR_PUSH_COPY.pending.title).toBe(
      'Verifying your details',
    );
  });

  it('uses the ID scan art for every entry but the final one, which gets the red X', () => {
    ALL_IDS.forEach((id) =>
      expect(getPrototypeErrorArt(id)).toBe(
        id === '04' ? 'cantVerify' : 'idScan',
      ),
    );
  });

  it('labels a picker entry with its codes', () => {
    expect(getPrototypeErrorCodesLabel('06c')).toBe(
      'document_required, selfie_required',
    );
    expect(getPrototypeErrorCodesLabel('06b')).toBe('selfie_required');
    expect(getPrototypeErrorCodesLabel('04').split(', ')).toHaveLength(18);
  });

  it('routes each entry’s primary CTA per the board', () => {
    ALL_IDS.forEach((id) => {
      const expected = id === '04' ? 'leave' : 'stubs';
      expect(PROTOTYPE_ERROR_SCENARIOS[id].primaryAction).toBe(expected);
    });
    expect(getPrototypeErrorStub('08a', 0)?.stub.title).toContain('KP21');
    expect(getPrototypeErrorStub('09a', 0)?.stub.title).toContain('KP17');
    expect(getPrototypeErrorStub('05', 0)?.stub.title).toContain('KP24');
    expect(getPrototypeErrorStub('07', 0)?.stub.title).toContain(
      'Proof of address',
    );
    expect(getPrototypeErrorStub('04', 0)).toBeUndefined();
  });

  it('walks the checklist row’s stubs in order, ID then face scan', () => {
    const first = getPrototypeErrorStub('11', 0);
    const second = getPrototypeErrorStub('11', 1);
    expect(first).toEqual({
      stub: { title: 'Stub: KP21 ID (Sumsub)', code: 'document_resubmit' },
      hasNext: true,
    });
    expect(second?.stub.code).toBe('selfie_resubmit');
    expect(second?.hasNext).toBe(false);
    expect(getPrototypeErrorStub('11', 2)).toBeUndefined();
  });

  it('tells current entry ids from stale ones', () => {
    expect(isPrototypeErrorScenarioId('08a')).toBe(true);
    expect(isPrototypeErrorScenarioId('04')).toBe(true);
    expect(isPrototypeErrorScenarioId('01')).toBe(false);
    expect(isPrototypeErrorScenarioId('toString')).toBe(false);
    expect(isPrototypeErrorScenarioId(null)).toBe(false);
  });

  it('names the code on the stub', () => {
    const step = getPrototypeErrorStub('08a', 0);
    expect(step && getPrototypeErrorStubLine('08a', step.stub)).toBe(
      '[PROTO] Reached from error row 08a, code document_resubmit.',
    );
  });
});

describe('prototypeRuntime error scenarios', () => {
  beforeEach(() => {
    devGlobal.__DEV__ = true;
    resetKalshiPrototype();
  });

  afterAll(() => {
    devGlobal.__DEV__ = originalDev;
    resetKalshiPrototype();
  });

  it('turns the prototype on with the row and no script', () => {
    activateKalshiPrototypeErrorScenario('05');

    const runtime = getKalshiPrototypeRuntime();
    expect(isKalshiPrototypeActive()).toBe(true);
    expect(runtime.errorScenario).toBe('05');
    expect(runtime.script).toBeNull();
    expect(runtime.cardDismissed).toBe(false);
  });

  it('shows the card again when a new row is picked after a dismiss', () => {
    activateKalshiPrototypeErrorScenario('08a');
    dismissKalshiPrototypeCard();
    expect(getKalshiPrototypeRuntime().cardDismissed).toBe(true);

    activateKalshiPrototypeErrorScenario('04');
    expect(getKalshiPrototypeRuntime().cardDismissed).toBe(false);
    expect(getKalshiPrototypeRuntime().errorScenario).toBe('04');
  });

  it('clears the row and leaves the prototype on', () => {
    activateKalshiPrototypeErrorScenario('11');
    dismissKalshiPrototypeCard();

    clearKalshiPrototypeErrorScenario();

    const runtime = getKalshiPrototypeRuntime();
    expect(runtime.errorScenario).toBeNull();
    expect(runtime.cardDismissed).toBe(false);
    expect(isKalshiPrototypeActive()).toBe(true);
  });

  it('drops the row when a regular scenario starts, or on reset', () => {
    activateKalshiPrototypeErrorScenario('08b');
    activateKalshiPrototypeScenario('newUserHasMfa');
    expect(getKalshiPrototypeRuntime().errorScenario).toBeNull();

    activateKalshiPrototypeErrorScenario('08b');
    resetKalshiPrototype();
    expect(getKalshiPrototypeRuntime().errorScenario).toBeNull();
  });

  it('reads a stale id (from a hot reload) as no error scenario', () => {
    activateKalshiPrototypeErrorScenario(
      '01' as unknown as PrototypeErrorScenarioId,
    );
    const { result } = renderHook(() => useKalshiPrototypeRuntime());
    expect(result.current.errorScenario).toBeNull();
    expect(result.current.active).toBe(true);
  });

  it('keeps a current id', () => {
    activateKalshiPrototypeErrorScenario('08a');
    const { result } = renderHook(() => useKalshiPrototypeRuntime());
    expect(result.current.errorScenario).toBe('08a');
  });

  it('is inert outside __DEV__', () => {
    devGlobal.__DEV__ = false;
    activateKalshiPrototypeErrorScenario('08a');
    expect(getKalshiPrototypeRuntime().errorScenario).toBeNull();
  });
});
