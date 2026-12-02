import React from 'react';
import { Linking } from 'react-native';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import Engine from '../../../../../../core/Engine';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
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
        fetchVendorDisclaimers: jest.fn(),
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
  { id: 'tos-v1', url: 'https://kalshi.example/tos', display_name: 'Terms' },
  {
    id: 'privacy-v1',
    url: 'https://kalshi.example/p',
    display_name: 'Privacy',
  },
];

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
    jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    flow.submitTerms.mockResolvedValue('kalshi_email_link');
    kycController.state = { geoCountry: 'USA' };
    service.getGeoCountry.mockResolvedValue('USA');
    service.fetchVendorDisclaimers.mockResolvedValue(KALSHI_TERMS);
    kycController.fetchSessionDisclaimers.mockResolvedValue({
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
    });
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
    expect(kycController.fetchSessionDisclaimers).toHaveBeenCalledTimes(2);
  });

  it('keeps the Kalshi agree button off until its terms load', async () => {
    let resolveTerms: (value: unknown) => void = () => undefined;
    service.fetchVendorDisclaimers.mockReturnValue(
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
      resolveTerms(KALSHI_TERMS);
    });

    await waitFor(() =>
      expect(
        screen.getByTestId(KalshiTermsSelectorsIDs.AGREE_BUTTON),
      ).toBeEnabled(),
    );
    expect(screen.getByText('Terms')).toBeOnTheScreen();
  });

  it('offers a retry when the Kalshi terms fail to load', async () => {
    service.fetchVendorDisclaimers
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce(KALSHI_TERMS);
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

    expect(await screen.findByText('Terms')).toBeOnTheScreen();
    expect(
      screen.queryByTestId(KalshiTermsSelectorsIDs.DOCUMENTS_ERROR),
    ).toBeNull();
    expect(service.fetchVendorDisclaimers).toHaveBeenCalledTimes(2);
  });

  it('loads the Kalshi terms for the country stored on the KYC controller', async () => {
    kycController.state = { geoCountry: 'CAN' };
    const screen = render();

    await reachKalshiTerms(screen);

    expect(service.fetchVendorDisclaimers).toHaveBeenCalledWith({
      vendor: 'kalshi',
      country: 'CAN',
    });
    expect(kycController.fetchSessionDisclaimers).toHaveBeenCalledWith({
      country: 'CAN',
    });
  });

  it('falls back to the detected country when none is stored', async () => {
    kycController.state = {};
    service.getGeoCountry.mockResolvedValue('FRA');
    const screen = render();

    await reachKalshiTerms(screen);

    expect(service.fetchVendorDisclaimers).toHaveBeenCalledWith({
      vendor: 'kalshi',
      country: 'FRA',
    });
  });

  it('links to the Kalshi documents on the last page', async () => {
    const screen = render();
    await reachKalshiTerms(screen);

    fireEvent.press(screen.getByText('Terms'));

    expect(Linking.openURL).toHaveBeenCalledWith('https://kalshi.example/tos');
  });

  it('sends every acceptance in one call after the last page', async () => {
    const screen = render();
    await reachKalshiTerms(screen);

    await acceptKalshiTerms(screen);

    await waitFor(() => expect(flow.submitTerms).toHaveBeenCalledTimes(1));
    expect(flow.submitTerms.mock.calls[0][0]).toMatchInlineSnapshot(`
      {
        "credentialReusabilityConsentGiven": false,
        "disclaimerIds": [
          "tos-v1",
          "privacy-v1",
        ],
        "idOS": [
          {
            "key": "idos",
            "version": "1",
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
