import React from 'react';
import { Linking } from 'react-native';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import Engine from '../../../../../../core/Engine';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import { mockKycBrowser, pressKycLink } from '../../../kycLinkTestUtils';
import { trackKycEvent } from '../../../utils/trackKycEvent';
import {
  KycPartnerTermsV2SelectorsIDs,
  KycVerifyIdentityV2SelectorsIDs,
} from '../../../Views/SumSub/VerifyIdentityV2.testIds';
import { KalshiTermsSelectorsIDs } from './KalshiTerms.testIds';
import { TermsStepSelectorsIDs } from './TermsStep.testIds';
import TermsStep from './TermsStep';

jest.mock('../../../../../../util/Logger', () => ({
  __esModule: true,
  default: { log: jest.fn(), error: jest.fn() },
}));

jest.mock('../../../utils/trackKycEvent', () => ({
  trackKycEvent: jest.fn(),
}));

jest.mock('../../../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      VendorOnboardingController: {
        refreshStep: jest.fn(),
        submitTerms: jest.fn(),
      },
      KycService: {
        getGeoCountry: jest.fn(),
      },
      KycController: {
        state: { geoCountry: 'USA' },
        fetchSessionDisclaimers: jest.fn(),
      },
    },
  },
}));

const flow = Engine.context.VendorOnboardingController as unknown as Record<
  string,
  jest.Mock
>;
const service = Engine.context.KycService as unknown as Record<
  string,
  jest.Mock
>;
const kycController = Engine.context.KycController as unknown as {
  state: { geoCountry?: string };
  fetchSessionDisclaimers: jest.Mock;
};

const KALSHI_TERMS = [
  {
    key: 'kalshi_exchange_rulebook',
    version: 'current',
    title: 'Rulebook',
    url: 'https://kalshi.example/rulebook',
  },
  {
    key: 'kalshi_privacy_policy',
    version: 'current',
    title: 'Privacy',
    url: 'https://kalshi.example/privacy',
  },
];

const PARTNER_TERMS = {
  idOS: [
    {
      key: 'idos',
      version: '1',
      title: 'idOS Terms of Use',
      url: 'https://idos.example/t',
    },
  ],
  kycProvider: [
    {
      key: 'sumsub',
      version: '2',
      title: 'SumSub Terms of Use',
      url: 'https://sumsub.example/t',
    },
  ],
};

const catalog = (kycConsumer: unknown[] = KALSHI_TERMS) => ({
  ...PARTNER_TERMS,
  kycConsumer,
});

const mockOnBack = jest.fn();

const render = () => renderWithProvider(<TermsStep onBack={mockOnBack} />);

type Screen = ReturnType<typeof render>;

async function agreeToMetaMaskTerms(screen: Screen) {
  expect(await screen.findByText('Verify your identity')).toBeOnTheScreen();
  const button = await screen.findByTestId(
    KycVerifyIdentityV2SelectorsIDs.CONTINUE_BUTTON,
  );
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.press(button);
}

async function agreeToPartnerTerms(screen: Screen) {
  expect(
    await screen.findByText('Our verification partners'),
  ).toBeOnTheScreen();
  fireEvent(
    screen.getByTestId(
      KycPartnerTermsV2SelectorsIDs.BIOMETRIC_CONSENT_CHECKBOX,
    ),
    'change',
    true,
  );
  // Agree waits on the partner documents, so wait for them before pressing it.
  await waitFor(() =>
    expect(
      screen.getByTestId(KycPartnerTermsV2SelectorsIDs.AGREE_BUTTON),
    ).toBeEnabled(),
  );
  fireEvent.press(
    screen.getByTestId(KycPartnerTermsV2SelectorsIDs.AGREE_BUTTON),
  );
}

async function reachKalshiTerms(screen: Screen) {
  await agreeToMetaMaskTerms(screen);
  await agreeToPartnerTerms(screen);
  expect(await screen.findByText('Kalshi terms')).toBeOnTheScreen();
}

/** Ticks the Socure consent on the Kalshi page, which enables its button. */
function tickSocureConsent(screen: Screen) {
  fireEvent(
    screen.getByTestId(KalshiTermsSelectorsIDs.SOCURE_CONSENT_CHECKBOX),
    'change',
    true,
  );
}

async function acceptKalshiTerms(screen: Screen) {
  tickSocureConsent(screen);
  await waitFor(() =>
    expect(
      screen.getByTestId(KalshiTermsSelectorsIDs.AGREE_BUTTON),
    ).toBeEnabled(),
  );
  fireEvent.press(screen.getByTestId(KalshiTermsSelectorsIDs.AGREE_BUTTON));
}

describe('TermsStep', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    flow.submitTerms.mockResolvedValue({ id: 'kalshi_email_link' });
    kycController.state = { geoCountry: 'USA' };
    service.getGeoCountry.mockResolvedValue('USA');
    kycController.fetchSessionDisclaimers.mockResolvedValue(catalog());
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('shows MetaMask, partner, and Kalshi terms as three pages', async () => {
    const screen = render();

    expect(await screen.findByText('Step 1 of 3')).toBeOnTheScreen();
    expect(
      screen.getByText(/transferring my information to idOS and Kalshi/u),
    ).toBeOnTheScreen();
    await agreeToMetaMaskTerms(screen);
    expect(await screen.findByText('Step 2 of 3')).toBeOnTheScreen();
    await agreeToPartnerTerms(screen);
    expect(await screen.findByText('Kalshi terms')).toBeOnTheScreen();
    expect(screen.getByText('Step 3 of 3')).toBeOnTheScreen();
  });

  it('continues from the MetaMask page without waiting for the partner documents', async () => {
    kycController.fetchSessionDisclaimers.mockReturnValueOnce(
      new Promise(() => undefined),
    );
    const screen = render();

    await agreeToMetaMaskTerms(screen);

    expect(
      await screen.findByText('Our verification partners'),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(KycPartnerTermsV2SelectorsIDs.AGREE_BUTTON),
    ).toBeDisabled();
  });

  it('offers a retry on the partners page when the documents fail to load', async () => {
    kycController.fetchSessionDisclaimers.mockRejectedValueOnce(
      new Error('network down'),
    );
    const screen = render();
    await agreeToMetaMaskTerms(screen);

    fireEvent.press(
      await screen.findByTestId(
        KycPartnerTermsV2SelectorsIDs.DISCLAIMERS_RETRY,
      ),
    );

    await agreeToPartnerTerms(screen);
    expect(await screen.findByText('Kalshi terms')).toBeOnTheScreen();
    expect(kycController.fetchSessionDisclaimers).toHaveBeenCalledTimes(3);
  });

  it('keeps the Kalshi agree button off until its terms load', async () => {
    let resolveTerms: (value: unknown) => void = () => undefined;
    kycController.fetchSessionDisclaimers
      .mockResolvedValueOnce(catalog())
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveTerms = resolve;
        }),
      );
    const screen = render();

    await agreeToMetaMaskTerms(screen);
    await agreeToPartnerTerms(screen);
    expect(await screen.findByText('Kalshi terms')).toBeOnTheScreen();
    tickSocureConsent(screen);
    expect(
      screen.getByTestId(KalshiTermsSelectorsIDs.AGREE_BUTTON),
    ).toBeDisabled();

    await act(async () => {
      resolveTerms(catalog());
    });

    await waitFor(() =>
      expect(
        screen.getByTestId(KalshiTermsSelectorsIDs.AGREE_BUTTON),
      ).toBeEnabled(),
    );
    expect(screen.getByText('Rulebook')).toBeOnTheScreen();
  });

  it('offers a retry when the Kalshi terms fail to load', async () => {
    kycController.fetchSessionDisclaimers
      .mockResolvedValueOnce(catalog())
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce(catalog());
    const screen = render();
    await agreeToMetaMaskTerms(screen);
    await agreeToPartnerTerms(screen);

    expect(
      await screen.findByTestId(KalshiTermsSelectorsIDs.DOCUMENTS_ERROR),
    ).toBeOnTheScreen();
    expect(flow.submitTerms).not.toHaveBeenCalled();

    fireEvent.press(
      screen.getByTestId(KalshiTermsSelectorsIDs.DOCUMENTS_RETRY),
    );

    expect(await screen.findByText('Rulebook')).toBeOnTheScreen();
    expect(
      screen.queryByTestId(KalshiTermsSelectorsIDs.DOCUMENTS_ERROR),
    ).toBeNull();
    expect(kycController.fetchSessionDisclaimers).toHaveBeenCalledTimes(3);
  });

  it('loads and submits the Kalshi terms for the country stored on the KYC controller', async () => {
    kycController.state = { geoCountry: 'CAN' };
    const screen = render();

    await reachKalshiTerms(screen);
    await acceptKalshiTerms(screen);

    expect(kycController.fetchSessionDisclaimers.mock.calls).toStrictEqual([
      [{ country: 'CAN' }],
      [{ country: 'CAN' }],
    ]);
    await waitFor(() =>
      expect(flow.submitTerms).toHaveBeenCalledWith(
        expect.objectContaining({ country: 'CAN' }),
      ),
    );
  });

  it('falls back to the detected country when none is stored', async () => {
    kycController.state = {};
    service.getGeoCountry.mockResolvedValue('FRA');
    const screen = render();

    await reachKalshiTerms(screen);

    expect(kycController.fetchSessionDisclaimers.mock.calls).toStrictEqual([
      [{ country: 'FRA' }],
      [{ country: 'FRA' }],
    ]);
  });

  it('keeps the last page and checked consent after dismissing the rulebook', async () => {
    const openSheet = mockKycBrowser();
    const openExternal = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    const screen = render();
    await reachKalshiTerms(screen);
    tickSocureConsent(screen);

    await pressKycLink(screen.getByText('Rulebook'));

    expect(openSheet).toHaveBeenCalledWith('https://kalshi.example/rulebook');
    expect(openExternal).not.toHaveBeenCalled();
    expect(screen.getByText('Step 3 of 3')).toBeOnTheScreen();
    expect(
      screen.getByTestId(KalshiTermsSelectorsIDs.AGREE_BUTTON),
    ).toBeEnabled();
    expect(flow.submitTerms).not.toHaveBeenCalled();
  });

  it('sends every acceptance in one call after the last page', async () => {
    const screen = render();
    await reachKalshiTerms(screen);

    await acceptKalshiTerms(screen);

    await waitFor(() => expect(flow.submitTerms).toHaveBeenCalledTimes(1));
    expect(flow.submitTerms.mock.calls[0][0]).toMatchInlineSnapshot(`
      {
        "country": "USA",
        "credentialReusabilityConsentGiven": false,
        "idOS": [
          {
            "key": "idos",
            "version": "1",
          },
        ],
        "kycConsumer": [
          {
            "key": "kalshi_exchange_rulebook",
            "version": "current",
          },
          {
            "key": "kalshi_privacy_policy",
            "version": "current",
          },
        ],
        "kycProvider": [
          {
            "key": "sumsub",
            "version": "2",
          },
        ],
        "vendor": "kalshi",
      }
    `);
  });

  it('lists no Kalshi documents and still submits when kycConsumer is empty', async () => {
    kycController.fetchSessionDisclaimers.mockResolvedValue(catalog([]));
    const screen = render();
    await reachKalshiTerms(screen);

    expect(
      screen.queryByTestId(KalshiTermsSelectorsIDs.DOCUMENTS_ERROR),
    ).toBeNull();
    await acceptKalshiTerms(screen);

    await waitFor(() => expect(flow.submitTerms).toHaveBeenCalledTimes(1));
    expect(flow.submitTerms.mock.calls[0][0]).toMatchInlineSnapshot(`
      {
        "country": "USA",
        "credentialReusabilityConsentGiven": false,
        "idOS": [
          {
            "key": "idos",
            "version": "1",
          },
        ],
        "kycConsumer": [],
        "kycProvider": [
          {
            "key": "sumsub",
            "version": "2",
          },
        ],
        "vendor": "kalshi",
      }
    `);
  });

  it('accepts a Kalshi document it cannot link to without listing it', async () => {
    kycController.fetchSessionDisclaimers.mockResolvedValue(
      catalog([KALSHI_TERMS[0], { key: 'kalshi_untitled', version: '3' }]),
    );
    const screen = render();
    await reachKalshiTerms(screen);

    expect(screen.getByText('Rulebook')).toBeOnTheScreen();
    expect(screen.queryByText('kalshi_untitled')).toBeNull();
    await acceptKalshiTerms(screen);

    await waitFor(() => expect(flow.submitTerms).toHaveBeenCalledTimes(1));
    expect(flow.submitTerms.mock.calls[0][0].kycConsumer).toStrictEqual([
      { key: 'kalshi_exchange_rulebook', version: 'current' },
      { key: 'kalshi_untitled', version: '3' },
    ]);
  });

  it('keeps the VBA identity-terms event off the Kalshi consent pages', async () => {
    const screen = render();
    await reachKalshiTerms(screen);

    await acceptKalshiTerms(screen);

    await waitFor(() => expect(flow.submitTerms).toHaveBeenCalledTimes(1));
    expect(trackKycEvent).not.toHaveBeenCalled();
  });

  it('goes back a page without sending anything', async () => {
    const screen = render();
    await agreeToMetaMaskTerms(screen);
    await screen.findByText('Our verification partners');

    fireEvent.press(screen.getByTestId(TermsStepSelectorsIDs.BACK_BUTTON));

    expect(await screen.findByText('Verify your identity')).toBeOnTheScreen();
    await reachKalshiTerms(screen);

    fireEvent.press(screen.getByTestId(TermsStepSelectorsIDs.BACK_BUTTON));

    expect(
      await screen.findByText('Our verification partners'),
    ).toBeOnTheScreen();
    expect(flow.submitTerms).not.toHaveBeenCalled();
  });

  it('leaves the flow from the MetaMask page with the header back button', async () => {
    const screen = render();
    await screen.findByText('Verify your identity');

    fireEvent.press(screen.getByTestId(TermsStepSelectorsIDs.BACK_BUTTON));

    expect(mockOnBack).toHaveBeenCalled();
    expect(flow.submitTerms).not.toHaveBeenCalled();
  });
});
