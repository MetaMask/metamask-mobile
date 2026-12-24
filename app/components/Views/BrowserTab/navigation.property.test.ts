import {
  Arbitrary,
  array,
  assert,
  boolean,
  constant,
  constantFrom,
  nat,
  oneof,
  property,
  record,
} from 'fast-check';

import { regex } from '../../../util/regex';
import { isSameOrigin } from '../../../util/url';
import {
  createBrowserNavigationModel,
  BrowserNavigationModel,
  PendingPhishingCheck,
} from '../../../util/test/browser-navigation-model';

/**
 * Callbacks the WebView fires when a page commits. Either one can be skipped:
 * a JavaScript `location.href` change can skip `onLoadEnd`, and Android
 * reports History API changes only through `onNavigationStateChange`.
 */
type CommitCallbacks =
  | 'loadEnd'
  | 'stateChange'
  | 'loadEndThenStateChange'
  | 'stateChangeThenLoadEnd';

type Step =
  | { kind: 'navigate'; url: string }
  | { kind: 'allowCheck'; pick: number }
  | { kind: 'commit'; upgradeToHttps: boolean; callbacks: CommitCallbacks }
  | { kind: 'jsRedirect'; url: string; callbacks: CommitCallbacks }
  | { kind: 'backForward'; direction: 'back' | 'forward' }
  | { kind: 'message'; frame: string; pageReportedOrigin: string };

const PAGE_URLS = [
  'https://a.test/',
  'https://a.test/next',
  'http://a.test/',
  'https://b.test/',
  'http://b.test/login',
  'https://c.test/',
] as const satisfies readonly string[];

const NON_PAGE_URLS = [
  'about:blank',
  'data:text/html,page',
] as const satisfies readonly string[];

// Independent of `isHttpPageUrl`, which is part of the code under test.
const isHttpPage = (url: string): boolean =>
  URL.canParse(url) && ['http:', 'https:'].includes(new URL(url).protocol);

/** Stands for the URL of the page committed when the message is sent. */
const COMMITTED_FRAME = 'committed';

const callbacksArbitrary: Arbitrary<CommitCallbacks> = constantFrom(
  'loadEnd',
  'stateChange',
  'loadEndThenStateChange',
  'stateChangeThenLoadEnd',
);

const stepArbitrary: Arbitrary<Step> = oneof(
  record({
    kind: constant('navigate' as const),
    url: constantFrom(...PAGE_URLS, ...NON_PAGE_URLS),
  }),
  record({ kind: constant('allowCheck' as const), pick: nat() }),
  record({
    kind: constant('commit' as const),
    upgradeToHttps: boolean(),
    callbacks: callbacksArbitrary,
  }),
  record({
    kind: constant('jsRedirect' as const),
    url: constantFrom(...PAGE_URLS),
    callbacks: callbacksArbitrary,
  }),
  record({
    kind: constant('backForward' as const),
    direction: constantFrom('back' as const, 'forward' as const),
  }),
  record({
    kind: constant('message' as const),
    frame: constantFrom(COMMITTED_FRAME, ...PAGE_URLS, ...NON_PAGE_URLS),
    pageReportedOrigin: constantFrom(
      'https://a.test',
      'https://b.test',
      'https://c.test',
    ),
  }),
);

/**
 * Simulates the WebView and fires its callbacks into the browser tab model,
 * checking the three rules after every callback that can break them.
 */
const runSteps = (steps: Step[]) => {
  const model: BrowserNavigationModel = createBrowserNavigationModel();
  let committedUrl = '';
  let history: string[] = [];
  let historyIndex = -1;
  let pendingUrl: string | undefined;
  let outstandingChecks: PendingPhishingCheck[] = [];

  const fireCommitCallbacks = (url: string, callbacks: CommitCallbacks) => {
    const loadEnd = () => model.onLoadEnd(url);
    const stateChange = () =>
      model.onNavigationStateChange({
        navigationType: 'other',
        loading: false,
        url,
      });
    if (callbacks === 'loadEnd') {
      loadEnd();
    } else if (callbacks === 'stateChange') {
      stateChange();
    } else if (callbacks === 'loadEndThenStateChange') {
      loadEnd();
      stateChange();
    } else {
      stateChange();
      loadEnd();
    }
  };

  const commitNewEntry = (url: string) => {
    history = [...history.slice(0, historyIndex + 1), url];
    historyIndex = history.length - 1;
    committedUrl = url;
    pendingUrl = undefined;
  };

  // Rule 3: once a navigation to another http(s) origin starts, the bridge
  // of the previous origin is disconnected.
  const expectPreviousBridgeDisconnected = (
    url: string,
    previousBridge: BrowserNavigationModel['bridge'],
  ) => {
    if (
      isHttpPage(url) &&
      previousBridge &&
      !isSameOrigin(url, previousBridge.origin)
    ) {
      expect({
        navigationTo: url,
        disconnected: previousBridge.disconnected,
      }).toStrictEqual({ navigationTo: url, disconnected: true });
    }
  };

  for (const step of steps) {
    switch (step.kind) {
      case 'navigate': {
        const previousBridge = model.bridge;
        outstandingChecks = [...outstandingChecks, model.onLoadStart(step.url)];
        pendingUrl = step.url;
        expectPreviousBridgeDisconnected(step.url, previousBridge);
        break;
      }
      case 'allowCheck': {
        if (outstandingChecks.length === 0) {
          break;
        }
        const index = step.pick % outstandingChecks.length;
        model.onPhishingCheckAllowed(outstandingChecks[index]);
        outstandingChecks = outstandingChecks.filter((_, i) => i !== index);
        break;
      }
      case 'commit': {
        if (pendingUrl === undefined) {
          break;
        }
        const url = step.upgradeToHttps
          ? pendingUrl.replace(regex.urlHttpToHttps, 'https://')
          : pendingUrl;
        commitNewEntry(url);
        fireCommitCallbacks(url, step.callbacks);
        break;
      }
      case 'jsRedirect': {
        if (!isHttpPage(committedUrl)) {
          break;
        }
        commitNewEntry(step.url);
        fireCommitCallbacks(step.url, step.callbacks);
        break;
      }
      case 'backForward': {
        const nextIndex = historyIndex + (step.direction === 'back' ? -1 : 1);
        if (nextIndex < 0 || nextIndex >= history.length) {
          break;
        }
        historyIndex = nextIndex;
        committedUrl = history[nextIndex];
        pendingUrl = undefined;
        const previousBridge = model.bridge;
        const requestId = model.onNavigationStateChange({
          navigationType: 'backforward',
          loading: false,
          url: committedUrl,
        });
        expectPreviousBridgeDisconnected(committedUrl, previousBridge);
        if (requestId) {
          model.onDocumentUrlForUrlBar(requestId, committedUrl);
        }
        break;
      }
      case 'message': {
        const frameUrl =
          step.frame === COMMITTED_FRAME ? committedUrl : step.frame;
        const outcome = model.onProviderMessage(
          frameUrl,
          step.pageReportedOrigin,
        );
        // Rule 2: the origin passed to the bridge is the frame URL's.
        if (outcome.passedOrigin !== undefined) {
          expect({
            frameUrl,
            passedOrigin: outcome.passedOrigin,
            matchesFrame: isSameOrigin(outcome.passedOrigin, frameUrl),
          }).toStrictEqual({
            frameUrl,
            passedOrigin: outcome.passedOrigin,
            matchesFrame: true,
          });
        }
        // Rule 2: a message is dropped when its frame is not an http(s)
        // page, or while a load to another origin is in flight.
        if (outcome.delivered) {
          expect({
            frameUrl,
            pendingUrl,
            frameIsHttpPage: isHttpPage(frameUrl),
            crossOriginLoadInFlight:
              pendingUrl !== undefined &&
              isHttpPage(pendingUrl) &&
              !isSameOrigin(pendingUrl, frameUrl),
          }).toStrictEqual({
            frameUrl,
            pendingUrl,
            frameIsHttpPage: true,
            crossOriginLoadInFlight: false,
          });
        }
        break;
      }
      default:
        break;
    }

    // Rule 1: the address bar shows the committed page, never a pending
    // navigation's.
    expect({ step, addressBar: model.resolvedUrl }).toStrictEqual({
      step,
      addressBar: committedUrl,
    });
  }
};

const load = (url: string): Step[] => [
  { kind: 'navigate', url },
  { kind: 'allowCheck', pick: 0 },
  { kind: 'commit', upgradeToHttps: false, callbacks: 'loadEnd' },
];

/** Sequences that each merged fix covered by the property repaired. */
const REGRESSION_SEQUENCES: [Step[]][] = [
  // A to B to C before B commits; B's check resolves after C started.
  [
    [
      ...load('https://a.test/'),
      { kind: 'navigate', url: 'https://b.test/' },
      { kind: 'navigate', url: 'https://c.test/' },
      { kind: 'allowCheck', pick: 1 },
      { kind: 'allowCheck', pick: 0 },
      {
        kind: 'message',
        frame: COMMITTED_FRAME,
        pageReportedOrigin: 'https://a.test',
      },
      { kind: 'commit', upgradeToHttps: false, callbacks: 'loadEnd' },
    ],
  ],
  // A page reports another origin than its frame URL, and a non-page frame
  // sends a provider message.
  [
    [
      ...load('https://a.test/'),
      {
        kind: 'message',
        frame: COMMITTED_FRAME,
        pageReportedOrigin: 'https://b.test',
      },
      {
        kind: 'message',
        frame: 'about:blank',
        pageReportedOrigin: 'https://a.test',
      },
    ],
  ],
  // A JavaScript redirect to another origin, with no `onLoadStart`.
  [
    [
      ...load('https://a.test/'),
      { kind: 'jsRedirect', url: 'https://b.test/', callbacks: 'loadEnd' },
    ],
  ],
  // An HTTP load that commits at HTTPS, then back and forward.
  [
    [
      ...load('https://a.test/'),
      { kind: 'navigate', url: 'http://b.test/login' },
      { kind: 'allowCheck', pick: 0 },
      {
        kind: 'commit',
        upgradeToHttps: true,
        callbacks: 'stateChangeThenLoadEnd',
      },
      { kind: 'backForward', direction: 'back' },
      {
        kind: 'message',
        frame: COMMITTED_FRAME,
        pageReportedOrigin: 'https://a.test',
      },
      { kind: 'backForward', direction: 'forward' },
    ],
  ],
];

describe('in-app browser navigation', () => {
  beforeEach(() => {
    // `isSameOrigin` warns on every URL it cannot parse, such as `about:blank`.
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  it('keeps the address bar and provider origin on the committed page', () => {
    assert(
      property(array(stepArbitrary, { maxLength: 40 }), (steps) => {
        runSteps(steps);
      }),
      { numRuns: 2000, examples: REGRESSION_SEQUENCES },
    );
  });
});
