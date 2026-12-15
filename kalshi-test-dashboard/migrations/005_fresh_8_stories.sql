delete from test_runs;
delete from journeys;

insert into journeys (
  id, title, feature, category, group_name, skill, display_order, scenario, expected, prompt_template
)
values
-- 1. New User Sign-Up (kalshi-kyc-visual-testing)
(
  'UKYC-NEW-1',
  'New user signs up and gets verified',
  'Kalshi',
  'Sign-Up',
  'New User Sign-Up',
  'kalshi-kyc-visual-testing',
  1,
  E'1. Open Predictions and tap Get started.\n2. Complete MetaMask email verification and accept all 3 consent screens.\n3. Enter the Kalshi email code and phone text code.\n4. Fill out the basic personal details form (name, date of birth, home address, and SSN — no ID photo or selfie) and submit.\n5. Confirm "Identity verified" appears and Add funds opens.',
  'A new user completes consent, email/phone codes, and basic personal details (no ID photo or selfie), sees "Identity verified", and can open Add funds.',
  'Run kalshi-kyc-visual-testing on iOS light mode and report plain-English results for UKYC-NEW-1 and UKYC-NEW-3.'
),
(
  'UKYC-NEW-3',
  'Verified status stays after restarting the app',
  'Kalshi',
  'Sign-Up',
  'New User Sign-Up',
  'kalshi-kyc-visual-testing',
  2,
  E'1. After completing sign-up and seeing "Identity verified", force-quit MetaMask.\n2. Reopen the app and return to Predictions.\n3. Confirm the verified card is still shown, tap the dismiss X button, and open Add funds.',
  'After closing and reopening MetaMask, Predictions still shows "Identity verified", lets the user dismiss the card, and opens Add funds.',
  'Run kalshi-kyc-visual-testing on iOS light mode and report plain-English results for UKYC-NEW-1 and UKYC-NEW-3.'
),

-- 2. Link Existing Kalshi Account (kalshi-kyc-linking-visual-testing)
(
  'UKYC-LNK-7',
  'Leaving the text code screen does not link the account',
  'Kalshi',
  'Account Linking',
  'Link Existing Kalshi Account',
  'kalshi-kyc-linking-visual-testing',
  1,
  E'1. Start linking an existing Kalshi account and complete the email code step.\n2. On the text code screen, tap Back without entering a code.\n3. Verify the Kalshi account is not linked.',
  'Tapping Back on the text code screen without entering a code leaves the Kalshi account unlinked so nothing is connected by mistake.',
  'Run kalshi-kyc-linking-visual-testing on iOS light mode and report plain-English results for UKYC-LNK-7, UKYC-LNK-5, UKYC-LNK-1, UKYC-LNK-2, and UKYC-LNK-3.'
),
(
  'UKYC-LNK-5',
  'Wrong code while linking shows a clear error',
  'Kalshi',
  'Account Linking',
  'Link Existing Kalshi Account',
  'kalshi-kyc-linking-visual-testing',
  2,
  E'1. Enter a wrong 6-digit email verification code during account linking and check the error message.\n2. After entering the real email code, enter a wrong 6-digit text code on the phone screen and check the error message.',
  'Entering a wrong email or text code during account linking shows an error message, clears the code boxes, and lets the user try again.',
  'Run kalshi-kyc-linking-visual-testing on iOS light mode and report plain-English results for UKYC-LNK-7, UKYC-LNK-5, UKYC-LNK-1, UKYC-LNK-2, and UKYC-LNK-3.'
),
(
  'UKYC-LNK-1',
  'Link an existing Kalshi account',
  'Kalshi',
  'Account Linking',
  'Link Existing Kalshi Account',
  'kalshi-kyc-linking-visual-testing',
  3,
  E'1. Enter the valid email code and text code for an existing Kalshi account.\n2. Confirm the identity form is skipped and "Identity verified" appears.\n3. Check Predictions home and Portfolio for the matching $100.00 balance and positions.',
  'A user with an existing Kalshi account links it using email and text codes without re-entering personal details, and sees their $100.00 balance and positions.',
  'Run kalshi-kyc-linking-visual-testing on iOS light mode and report plain-English results for UKYC-LNK-7, UKYC-LNK-5, UKYC-LNK-1, UKYC-LNK-2, and UKYC-LNK-3.'
),
(
  'UKYC-LNK-2',
  'First deposit after linking asks for a quick selfie',
  'Kalshi',
  'Account Linking',
  'Link Existing Kalshi Account',
  'kalshi-kyc-linking-visual-testing',
  4,
  E'1. After linking an existing Kalshi account, tap Add funds and enter a deposit amount.\n2. Confirm the app prompts for a quick selfie check only (no ID photo) and opens the selfie step.',
  'When a newly linked user taps Add funds for the first time, the app prompts for a selfie check only (no ID photo) and opens the selfie step.',
  'Run kalshi-kyc-linking-visual-testing on iOS light mode and report plain-English results for UKYC-LNK-7, UKYC-LNK-5, UKYC-LNK-1, UKYC-LNK-2, and UKYC-LNK-3.'
),
(
  'UKYC-LNK-3',
  'Link an existing Kalshi account with a different email',
  'Kalshi',
  'Account Linking',
  'Link Existing Kalshi Account',
  'kalshi-kyc-linking-visual-testing',
  5,
  E'1. On a fresh wallet, reach the Kalshi email code screen and tap "Use a different email".\n2. Enter a second existing Kalshi account email and complete the email and text codes.\n3. Confirm that account links without asking for personal details or creating a duplicate.',
  'A user taps "Use a different email" during sign-up, enters their existing Kalshi email, and links that account instead of creating a duplicate.',
  'Run kalshi-kyc-linking-visual-testing on iOS light mode and report plain-English results for UKYC-LNK-7, UKYC-LNK-5, UKYC-LNK-1, UKYC-LNK-2, and UKYC-LNK-3.'
),

-- 3. Level 2 Identity Check (kalshi-kyc-step-up-visual-testing)
(
  'UKYC-STP-1',
  'Verified user is prompted for Level 2 ID & selfie check',
  'Kalshi',
  'Step-Up',
  'Level 2 Identity Check',
  'kalshi-kyc-step-up-visual-testing',
  1,
  E'1. Trigger a Level 2 identity check on an approved Kalshi account and reopen Predictions.\n2. Confirm the "Identity verified" card is replaced by the Level 2 step-up prompt.\n3. Tap Continue and confirm the identity check opens asking for an ID photo and selfie.',
  'When Kalshi requires a Level 2 check, reopening Predictions replaces the "Identity verified" card with a step-up prompt that opens the ID photo and selfie flow.',
  'Run kalshi-kyc-step-up-visual-testing on iOS light mode and report plain-English results for UKYC-STP-1.'
);
