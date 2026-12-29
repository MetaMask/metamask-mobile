import {
  getKalshiRejectedScreenContent,
  getKalshiRetryScreenContent,
} from './kalshiStatusScreenContent';

describe('getKalshiRejectedScreenContent', () => {
  it('returns the final rejected screen content without a secondary action', () => {
    expect(getKalshiRejectedScreenContent()).toMatchInlineSnapshot(`
{
  "art": "cantVerify",
  "body": "You can’t use this feature right now.",
  "primaryLabel": "Got it",
  "title": "We can’t verify your identity",
}
`);
  });
});

describe('getKalshiRetryScreenContent', () => {
  it('maps reasons to the five retry screens', () => {
    const screens = {
      identity: ['document_required'],
      identityAgain: ['document_resubmit', 'selfie_resubmit'],
      selfie: ['selfie_required'],
      selfieAgain: ['selfie_resubmit'],
      detailsOneField: ['invalid_address'],
      detailsSeveralFields: ['invalid_name', 'invalid_date_of_birth'],
      generic: ['unknown_reason'],
      list: ['document_resubmit', 'invalid_address', 'invalid_ssn'],
    };

    expect(
      Object.fromEntries(
        Object.entries(screens).map(([name, reasons]) => [
          name,
          getKalshiRetryScreenContent(reasons),
        ]),
      ),
    ).toMatchInlineSnapshot(`
{
  "detailsOneField": {
    "art": "idScan",
    "body": "Check your home address and enter it again. PO boxes aren’t accepted.",
    "primaryLabel": "Continue",
    "secondaryLabel": "Not now",
    "title": "Check your details",
  },
  "detailsSeveralFields": {
    "art": "idScan",
    "body": "Check these details and enter them again.",
    "items": [
      {
        "description": "Check your legal name and enter it again.",
        "icon": "UserCheck",
        "id": "name",
        "title": "Legal name",
      },
      {
        "description": "Check your date of birth and enter it again.",
        "icon": "UserCheck",
        "id": "date_of_birth",
        "title": "Date of birth",
      },
    ],
    "primaryLabel": "Continue",
    "secondaryLabel": "Not now",
    "title": "Check your details",
  },
  "generic": {
    "art": "idScan",
    "body": "We need you to redo part of the check.",
    "primaryLabel": "Continue",
    "secondaryLabel": "Not now",
    "title": "Let’s finish verifying",
  },
  "identity": {
    "art": "idScan",
    "body": "Take a photo of your ID and a selfie to finish verifying.",
    "primaryLabel": "Continue",
    "secondaryLabel": "Not now",
    "title": "One more step to verify",
  },
  "identityAgain": {
    "art": "idScan",
    "body": "Retake the photo of your ID and your selfie to finish verifying.",
    "primaryLabel": "Continue",
    "secondaryLabel": "Not now",
    "title": "One more step to verify",
  },
  "list": {
    "art": "idScan",
    "body": "Kalshi needs these before you can finish verifying.",
    "items": [
      {
        "description": "Retake the photo of your ID and your selfie to finish verifying.",
        "icon": "Card",
        "id": "identity",
        "title": "ID and selfie",
      },
      {
        "description": "Check your home address and enter it again. PO boxes aren’t accepted.",
        "icon": "UserCheck",
        "id": "address",
        "title": "Home address",
      },
      {
        "description": "Check your Social Security number and enter it again.",
        "icon": "UserCheck",
        "id": "ssn",
        "title": "Social Security number",
      },
    ],
    "primaryLabel": "Continue",
    "secondaryLabel": "Not now",
    "title": "Let’s fix a few things",
  },
  "selfie": {
    "art": "idScan",
    "body": "Take a quick selfie to finish verifying.",
    "primaryLabel": "Continue",
    "secondaryLabel": "Not now",
    "title": "One more step to verify",
  },
  "selfieAgain": {
    "art": "idScan",
    "body": "Take your selfie again to finish verifying.",
    "primaryLabel": "Continue",
    "secondaryLabel": "Not now",
    "title": "One more step to verify",
  },
}
`);
  });

  it.each([
    ['edd_required', 'document_required'],
    ['edd_required', 'selfie_required'],
    ['edd_required', 'selfie_resubmit'],
    ['edd_required', 'document_resubmit'],
    ['edd_required'],
  ])(
    'keeps the body of %s and swaps the title for the step-up',
    (...reasons) => {
      const stepUp = getKalshiRetryScreenContent(reasons);
      const signup = getKalshiRetryScreenContent(
        reasons.filter((reason) => reason !== 'edd_required'),
      );

      expect(stepUp.title).toBe('Kalshi needs to confirm it’s still you');
      expect({ ...stepUp, title: signup.title }).toEqual(signup);
    },
  );

  it.each([[[]], [undefined], [null], [['other']]])(
    'shows the generic screen for %s',
    (reasons) => {
      expect(getKalshiRetryScreenContent(reasons)).toEqual(
        getKalshiRetryScreenContent(['unknown_reason']),
      );
    },
  );
});
