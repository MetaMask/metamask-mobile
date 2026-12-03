// PROTOTYPE-DO-NOT-MERGE
import {
  PROTOTYPE_ERROR_SCENARIO_IDS,
  PROTOTYPE_ERROR_SCENARIOS,
  getPrototypeErrorArt,
  getPrototypeErrorCodesLabel,
  getPrototypeErrorScreenBody,
  getPrototypeErrorStub,
  getPrototypeErrorStubLine,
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

describe('prototypeErrorScenarios', () => {
  it('has one scenario per board row, 01 to 11, keyed by its id', () => {
    expect(PROTOTYPE_ERROR_SCENARIO_IDS).toHaveLength(11);
    PROTOTYPE_ERROR_SCENARIO_IDS.forEach((id) => {
      expect(PROTOTYPE_ERROR_SCENARIOS[id].id).toBe(id);
      expect(PROTOTYPE_ERROR_SCENARIOS[id].codes.length).toBeGreaterThan(0);
    });
  });

  it('covers every code on the board', () => {
    const covered = new Set(
      PROTOTYPE_ERROR_SCENARIO_IDS.flatMap((id) =>
        PROTOTYPE_ERROR_SCENARIOS[id].codes.map(({ code }) => code),
      ),
    );
    BOARD_CODES.forEach((code) => expect(covered).toContain(code));
  });

  it('maps rows to the board tones', () => {
    const tones = Object.fromEntries(
      PROTOTYPE_ERROR_SCENARIO_IDS.map((id) => [
        id,
        PROTOTYPE_ERROR_SCENARIOS[id].tone,
      ]),
    );
    expect(tones).toEqual({
      '01': 'amber',
      '02': 'amber',
      '03': 'amber',
      '04': 'red',
      '05': 'neutral',
      '06': 'neutral',
      '07': 'neutral',
      '08': 'amber',
      '09': 'amber',
      '10': 'amber',
      '11': 'amber',
    });
  });

  it('uses the ID scan art for every row but the final one, which gets the red X', () => {
    PROTOTYPE_ERROR_SCENARIO_IDS.forEach((id) =>
      expect(getPrototypeErrorArt(id)).toBe(
        id === '04' ? 'cantVerify' : 'idScan',
      ),
    );
  });

  it('gives the final row a short card title and keeps the full screen title', () => {
    expect(PROTOTYPE_ERROR_SCENARIOS['04'].card.title).toBe(
      'We couldn’t verify you',
    );
    expect(PROTOTYPE_ERROR_SCENARIOS['04'].screen.title).toBe(
      'We couldn’t verify your identity',
    );
  });

  it('gives every card a CTA except the final row, which is dismiss only', () => {
    PROTOTYPE_ERROR_SCENARIO_IDS.forEach((id) => {
      const { card } = PROTOTYPE_ERROR_SCENARIOS[id];
      if (id === '04') {
        expect(card.action).toBeUndefined();
      } else {
        expect(card.action).toEqual(expect.any(String));
      }
    });
  });

  it('labels a picker row with its codes', () => {
    expect(getPrototypeErrorCodesLabel('01')).toBe(
      'document_invalid, document_expired',
    );
    expect(getPrototypeErrorCodesLabel('04').split(', ')).toHaveLength(11);
  });

  it('shows the first code’s line on the screen, and no line for the checklist', () => {
    expect(getPrototypeErrorScreenBody('01')).toBe(
      'We couldn’t use that ID. Try a different government-issued ID.',
    );
    expect(getPrototypeErrorScreenBody('04')).toBe(
      'We can’t offer this service to you right now.',
    );
    expect(getPrototypeErrorScreenBody('11')).toBeUndefined();
    expect(PROTOTYPE_ERROR_SCENARIOS['11'].screen.checklist).toHaveLength(2);
  });

  it('routes each row’s primary CTA per the board', () => {
    const actions = Object.fromEntries(
      PROTOTYPE_ERROR_SCENARIO_IDS.map((id) => [
        id,
        PROTOTYPE_ERROR_SCENARIOS[id].primaryAction,
      ]),
    );
    expect(actions['04']).toBe('leave');
    expect(actions['05']).toBe('stepUpThenStubs');
    PROTOTYPE_ERROR_SCENARIO_IDS.filter(
      (id) => id !== '04' && id !== '05',
    ).forEach((id) => expect(actions[id]).toBe('stubs'));

    expect(getPrototypeErrorStub('01', 'primary', 0)?.stub.title).toContain(
      'KP21',
    );
    expect(getPrototypeErrorStub('03', 'primary', 0)?.stub.title).toContain(
      'KP17',
    );
    expect(getPrototypeErrorStub('05', 'primary', 0)?.stub.title).toContain(
      'KP24',
    );
    expect(getPrototypeErrorStub('07', 'primary', 0)?.stub.title).toContain(
      'Proof of address',
    );
  });

  it('walks the checklist row’s stubs in order, ID then selfie', () => {
    const first = getPrototypeErrorStub('11', 'primary', 0);
    const second = getPrototypeErrorStub('11', 'primary', 1);
    expect(first).toEqual({
      stub: { title: 'Stub: KP21 ID (Sumsub)', code: 'document_resubmit' },
      hasNext: true,
    });
    expect(second?.stub.code).toBe('selfie_resubmit');
    expect(second?.hasNext).toBe(false);
    expect(getPrototypeErrorStub('11', 'primary', 2)).toBeUndefined();
  });

  it('gives only the final row a follow-on support stub', () => {
    expect(PROTOTYPE_ERROR_SCENARIOS['04'].screen.secondaryAction).toBe(
      'followOnStub',
    );
    expect(getPrototypeErrorStub('04', 'followOn', 0)?.stub.title).toBe(
      'Stub: Contact support (follow-on, not V1)',
    );
    expect(getPrototypeErrorStub('04', 'primary', 0)).toBeUndefined();
    expect(getPrototypeErrorStub('01', 'followOn', 0)).toBeUndefined();
    PROTOTYPE_ERROR_SCENARIO_IDS.filter((id) => id !== '04').forEach((id) =>
      expect(PROTOTYPE_ERROR_SCENARIOS[id].screen.secondaryAction).toBe(
        'leave',
      ),
    );
  });

  it('names the code on the stub', () => {
    const step = getPrototypeErrorStub('01', 'primary', 0);
    expect(step && getPrototypeErrorStubLine('01', step.stub)).toBe(
      '[PROTO] Reached from error row 01, code document_invalid.',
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
    activateKalshiPrototypeErrorScenario('01');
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
    activateKalshiPrototypeErrorScenario('02');
    activateKalshiPrototypeScenario('newUserHasMfa');
    expect(getKalshiPrototypeRuntime().errorScenario).toBeNull();

    activateKalshiPrototypeErrorScenario('02');
    resetKalshiPrototype();
    expect(getKalshiPrototypeRuntime().errorScenario).toBeNull();
  });

  it('is inert outside __DEV__', () => {
    devGlobal.__DEV__ = false;
    activateKalshiPrototypeErrorScenario('01');
    expect(getKalshiPrototypeRuntime().errorScenario).toBeNull();
  });
});
