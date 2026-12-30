import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { fireEvent, waitFor } from '@testing-library/react-native';
import { mockKycBrowser, pressKycLink } from '../../../kycLinkTestUtils';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import {
  SOCURE_PRIVACY_NOTICE_URL,
  SOCURE_TERMS_OF_USE_URL,
} from '../../../constants';
import KalshiTerms, { type KalshiTermsDocument } from './KalshiTerms';
import { KalshiTermsSelectorsIDs } from './KalshiTerms.testIds';

const DOCUMENTS: KalshiTermsDocument[] = [
  {
    key: 'kalshiex-member-agreement',
    title: 'KalshiEX LLC Member Agreement',
    url: 'https://kalshi.example/member-agreement',
  },
  {
    key: 'kalshiex-rulebook',
    title: 'KalshiEX LLC Rulebook',
    url: 'https://kalshi.example/rulebook',
  },
  {
    key: 'kalshi-privacy-policy-v1',
    title: 'Kalshi Privacy Policy',
    url: 'https://kalshi.example/privacy',
  },
];

const renderPage = (
  props: Partial<React.ComponentProps<typeof KalshiTerms>> = {},
) => {
  const onAccept = jest.fn();
  const screen = renderWithProvider(
    <KalshiTerms documents={DOCUMENTS} onAccept={onAccept} {...props} />,
  );
  return { ...screen, onAccept };
};

const tickSocureConsent = (screen: ReturnType<typeof renderPage>) =>
  fireEvent(
    screen.getByTestId(KalshiTermsSelectorsIDs.SOCURE_CONSENT_CHECKBOX),
    'change',
    true,
  );

describe('KalshiTerms', () => {
  let openSheet: ReturnType<typeof mockKycBrowser>;
  let announceSpy: jest.SpyInstance;

  beforeEach(() => {
    openSheet = mockKycBrowser();
    announceSpy = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    announceSpy.mockRestore();
    jest.restoreAllMocks();
  });

  it('labels the Socure checkbox with the consent sentence', () => {
    const { getByLabelText } = renderPage();

    expect(getByLabelText(/I explicitly consent to Socure/u)).toBeOnTheScreen();
  });

  it('shows the step indicator, title and description', () => {
    const { getByText } = renderPage();

    expect(getByText('Kalshi terms')).toBeOnTheScreen();
    expect(
      getByText("Review and accept Kalshi's terms to open a Kalshi account."),
    ).toBeOnTheScreen();
    expect(getByText('Terms and privacy')).toBeOnTheScreen();
  });

  it('lists every Kalshi legalDocument next to the Socure notice', () => {
    const { getByText, getByTestId } = renderPage();

    DOCUMENTS.forEach((legalDocument) => {
      expect(getByText(legalDocument.title)).toBeOnTheScreen();
    });
    expect(
      getByTestId(KalshiTermsSelectorsIDs.SOCURE_DESCRIPTION),
    ).toHaveTextContent(/shares them with Socure/u);
  });

  it.each(DOCUMENTS)(
    'opens $title in-app from its row',
    async (legalDocument) => {
      const { getByTestId } = renderPage();

      await pressKycLink(
        getByTestId(
          `${KalshiTermsSelectorsIDs.DOCUMENT_LINK}-${legalDocument.key}`,
        ),
      );

      expect(openSheet).toHaveBeenCalledWith(legalDocument.url);
    },
  );

  it('keeps the button off until the Socure consent is ticked', async () => {
    const screen = renderPage();
    const button = () =>
      screen.getByTestId(KalshiTermsSelectorsIDs.AGREE_BUTTON);

    expect(button()).toBeDisabled();
    expect(screen.getByText('Scroll to continue')).toBeOnTheScreen();

    tickSocureConsent(screen);

    expect(button()).toBeEnabled();
    expect(screen.getByLabelText('Agree and continue')).toBeOnTheScreen();
    fireEvent.press(button());
    await waitFor(() => expect(screen.onAccept).toHaveBeenCalledTimes(1));
  });

  it('renders no document rows for an empty list', () => {
    const { queryAllByTestId } = renderPage({ documents: [] });

    expect(
      queryAllByTestId(
        new RegExp(`^${KalshiTermsSelectorsIDs.DOCUMENT_LINK}-`),
      ),
    ).toHaveLength(0);
  });

  it('enables the button for an empty list once the Socure consent is ticked', async () => {
    const screen = renderPage({ documents: [] });
    const button = () =>
      screen.getByTestId(KalshiTermsSelectorsIDs.AGREE_BUTTON);

    expect(button()).toBeDisabled();
    tickSocureConsent(screen);

    expect(button()).toBeEnabled();
    fireEvent.press(button());
    await waitFor(() => expect(screen.onAccept).toHaveBeenCalledTimes(1));
  });

  it('opens the Socure links without ticking the consent', async () => {
    const { getByTestId } = renderPage();

    await pressKycLink(getByTestId(KalshiTermsSelectorsIDs.SOCURE_TERMS_LINK));
    expect(openSheet).toHaveBeenLastCalledWith(SOCURE_TERMS_OF_USE_URL);
    await pressKycLink(
      getByTestId(KalshiTermsSelectorsIDs.SOCURE_PRIVACY_LINK),
    );
    expect(openSheet).toHaveBeenLastCalledWith(SOCURE_PRIVACY_NOTICE_URL);
    expect(getByTestId(KalshiTermsSelectorsIDs.AGREE_BUTTON)).toBeDisabled();
  });

  it('links the privacy policy from the catalog in the footer', async () => {
    const { getByTestId } = renderPage();

    await pressKycLink(
      getByTestId(KalshiTermsSelectorsIDs.AGREEMENT_PRIVACY_LINK),
    );

    expect(openSheet).toHaveBeenLastCalledWith(
      'https://kalshi.example/privacy',
    );
  });

  it('shows the privacy policy as plain text when the catalog has none', () => {
    const { getByText, queryByTestId } = renderPage({
      documents: DOCUMENTS.slice(0, 2),
    });

    expect(getByText('Privacy Policy')).toBeOnTheScreen();
    expect(
      queryByTestId(KalshiTermsSelectorsIDs.AGREEMENT_PRIVACY_LINK),
    ).toBeNull();
  });

  it('uses the privacy policy from the catalog when its id has another prefix', async () => {
    const { getByTestId } = renderPage({
      documents: [
        ...DOCUMENTS.slice(0, 2),
        {
          key: 'privacy-v1',
          title: 'Kalshi Privacy Policy',
          url: 'https://kalshi.example/privacy-v1',
        },
      ],
    });

    await pressKycLink(
      getByTestId(KalshiTermsSelectorsIDs.AGREEMENT_PRIVACY_LINK),
    );

    expect(openSheet).toHaveBeenLastCalledWith(
      'https://kalshi.example/privacy-v1',
    );
  });

  it('shows the privacy policy as plain text while the documents load', () => {
    const { getByText, queryByTestId } = renderPage({ documents: undefined });

    expect(getByText('Privacy Policy')).toBeOnTheScreen();
    expect(
      queryByTestId(KalshiTermsSelectorsIDs.AGREEMENT_PRIVACY_LINK),
    ).toBeNull();
  });

  it('shows why the last acceptance failed', () => {
    const { getByTestId } = renderPage({ error: 'Kalshi is unavailable' });

    expect(getByTestId(KalshiTermsSelectorsIDs.ERROR)).toHaveTextContent(
      'Kalshi is unavailable',
    );
  });

  it('marks the error as an alert for screen readers', () => {
    const { getByTestId } = renderPage({ error: 'Kalshi is unavailable' });

    expect(getByTestId(KalshiTermsSelectorsIDs.ERROR)).toHaveProp(
      'accessibilityRole',
      'alert',
    );
  });

  it('announces the error to screen readers', () => {
    renderPage({ error: 'Kalshi is unavailable' });

    expect(announceSpy).toHaveBeenCalledWith('Kalshi is unavailable');
  });

  it('does not announce when there is no error', () => {
    renderPage();

    expect(announceSpy).not.toHaveBeenCalled();
  });

  it('keeps the button off while submitting', () => {
    const screen = renderPage({ isSubmitting: true });
    tickSocureConsent(screen);

    expect(
      screen.getByTestId(KalshiTermsSelectorsIDs.AGREE_BUTTON),
    ).toBeDisabled();
  });

  it('keeps the button off while the documents load, even with consent', () => {
    const screen = renderPage({ documents: undefined });
    tickSocureConsent(screen);

    expect(
      screen.getByTestId(KalshiTermsSelectorsIDs.AGREE_BUTTON),
    ).toBeDisabled();
    expect(
      screen.queryByTestId(KalshiTermsSelectorsIDs.DOCUMENTS_ERROR),
    ).toBeNull();
  });

  it('offers a retry in the footer when the documents fail to load', () => {
    const onRetry = jest.fn();
    const screen = renderPage({
      documents: undefined,
      hasLoadError: true,
      onRetry,
    });

    expect(
      screen.getByTestId(KalshiTermsSelectorsIDs.DOCUMENTS_ERROR),
    ).toBeOnTheScreen();
    fireEvent.press(
      screen.getByTestId(KalshiTermsSelectorsIDs.DOCUMENTS_RETRY),
    );

    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('KalshiEX LLC Rulebook')).toBeNull();
  });
});
