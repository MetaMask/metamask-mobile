alter table journeys add column if not exists skill text;
alter table journeys add column if not exists display_order integer not null default 100;

update journeys
set skill = 'kalshi-kyc-visual-testing',
    display_order = 1
where id = 'UKYC-NEW-1';

-- kalshi-kyc-visual-testing remaining stories
insert into journeys (
  id, title, feature, category, group_name, skill, display_order, scenario, expected, prompt_template
)
values
(
  'UKYC-NEW-2',
  'Sumsub asks only for personal details (no ID photo or selfie)',
  'Kalshi',
  'Happy paths',
  'New Kalshi user',
  'kalshi-kyc-visual-testing',
  2,
  E'1. Proceed through Predictions Get started, MetaMask Email MFA, 3-page Terms, Kalshi email OTP (888888), and phone OTP (888888).\n2. When the native Sumsub SDK opens, inspect the requested fields and submit with name "test trigger" / "approved", DOB, home address, and SSN.',
  'Sumsub asks only for name, date of birth, home address, and SSN — no ID document photo or selfie step is shown. The name remains "test trigger".',
  'Run kalshi-kyc-visual-testing on iOS light mode and post the UKYC-NEW-2 run JSON to the Kalshi Visual Test Dashboard.'
),
(
  'UKYC-NEW-3',
  'Verified card persists after force-quit and can be dismissed',
  'Kalshi',
  'Happy paths',
  'New Kalshi user',
  'kalshi-kyc-visual-testing',
  3,
  E'1. After completing UKYC-NEW-1 approval and seeing the Identity verified card on Predict Home, force-quit MetaMask Mobile.\n2. Reopen the app and navigate back to Predictions.\n3. Verify the card state and tap the dismiss X button.',
  'After force-quit and reopen, the Predictions card still shows Identity verified with green checkmark, no CTA, and tapping dismiss X removes the card cleanly.',
  'Run kalshi-kyc-visual-testing on iOS light mode and post the UKYC-NEW-3 run JSON to the Kalshi Visual Test Dashboard.'
),
(
  'UKYC-NEW-4',
  'Verifying your identity transitions to Identity verified',
  'Kalshi',
  'Happy paths',
  'New Kalshi user',
  'kalshi-kyc-visual-testing',
  4,
  E'1. Submit the approved Sumsub form in UKYC-NEW-1.\n2. Observe the post-submission status transition from Verifying your identity (Done) to Identity verified.',
  'Verifying your identity shows cleanly and transitions to Identity verified ("Your identity check is complete") without stalling or erroring.',
  'Run kalshi-kyc-visual-testing on iOS light mode and post the UKYC-NEW-4 run JSON to the Kalshi Visual Test Dashboard.'
),
(
  'UKYC-EDG-4',
  'Offline immediately after Sumsub submit recovers cleanly',
  'Kalshi',
  'Edge cases',
  'New Kalshi user',
  'kalshi-kyc-visual-testing',
  5,
  E'1. Submit the approved Sumsub form and turn on airplane mode immediately.\n2. Turn airplane mode off and reopen Predictions.',
  'No second Sumsub submission is triggered. The card shows Verifying your identity, then transitions to Identity verified.',
  'Run kalshi-kyc-visual-testing on iOS light mode and post the UKYC-EDG-4 run JSON to the Kalshi Visual Test Dashboard.'
),

-- kalshi-kyc-linking-visual-testing stories
(
  'UKYC-LNK-7',
  'Leave phone OTP via Back without linking',
  'Kalshi',
  'Existing account',
  'Link an existing Kalshi account',
  'kalshi-kyc-linking-visual-testing',
  1,
  E'1. Start Kalshi onboarding with an email matching a verified demo.kalshi.co account and complete Email OTP (888888) to reach the SMS code screen (last 4 digits 8888).\n2. Tap Back without entering the SMS code.\n3. Inspect the destination screen, Contact support availability, and VendorOnboardingController state.',
  'Nothing is linked (status remains unapproved). Back navigation behavior and Contact support presence are verified and recorded.',
  'Run kalshi-kyc-linking-visual-testing on iOS light mode and post the UKYC-LNK-7 run JSON to the Kalshi Visual Test Dashboard.'
),
(
  'UKYC-LNK-5',
  'Wrong email OTP and wrong SMS OTP show inline error',
  'Kalshi',
  'Existing account',
  'Link an existing Kalshi account',
  'kalshi-kyc-linking-visual-testing',
  2,
  E'1. On KalshiEmailCode for an existing demo.kalshi.co account, enter a wrong 6-digit code (111111) and observe the error.\n2. Enter 888888 to advance to SMS OTP (VendorMfaStep).\n3. Enter a wrong 6-digit SMS code (111111) and observe the error.',
  'Both wrong email OTP and wrong SMS OTP display the inline wrong-code message ("That code is wrong or has expired..."), clear the 6 OTP cells, and stay on their respective screens.',
  'Run kalshi-kyc-linking-visual-testing on iOS light mode and post the UKYC-LNK-5 run JSON to the Kalshi Visual Test Dashboard.'
),
(
  'UKYC-LNK-1',
  'Link existing Kalshi account without Sumsub and verify balance/positions',
  'Kalshi',
  'Existing account',
  'Link an existing Kalshi account',
  'kalshi-kyc-linking-visual-testing',
  3,
  E'1. On VendorMfaStep for a verified demo.kalshi.co account, enter the valid demo SMS code (888888).\n2. Confirm Identity verified screen appears without opening Sumsub.\n3. Check Predict Home balance and Portfolio positions against demo.kalshi.co.',
  'No Sumsub modal opens. Identity verified appears, and Predict Home + Portfolio show $100.00 balance and positions matching demo.kalshi.co.',
  'Run kalshi-kyc-linking-visual-testing on iOS light mode and post the UKYC-LNK-1 run JSON to the Kalshi Visual Test Dashboard.'
),
(
  'UKYC-LNK-2',
  'First Add funds triggers selfie-only step-up (no ID photo)',
  'Kalshi',
  'Existing account',
  'Link an existing Kalshi account',
  'kalshi-kyc-linking-visual-testing',
  4,
  E'1. On Predict Home after linking an existing Kalshi account, tap Add funds and submit a deposit >= $1.\n2. Follow the step-up verification prompt into Sumsub.\n3. Complete the selfie check and retry Add funds.',
  'First Add funds prompts for a selfie-only check with no ID document photo. After completing it, the deposit flow continues without another step-up block.',
  'Run kalshi-kyc-linking-visual-testing on iOS light mode and post the UKYC-LNK-2 run JSON to the Kalshi Visual Test Dashboard.'
),
(
  'UKYC-LNK-3',
  'Link via "Use a different email" without creating a second account',
  'Kalshi',
  'Existing account',
  'Link an existing Kalshi account',
  'kalshi-kyc-linking-visual-testing',
  5,
  E'1. On a fresh wallet session, reach KalshiEmailCode and tap "Use a different email".\n2. Enter a second verified demo.kalshi.co email on "Already have a Kalshi account?" and tap Send code.\n3. Complete Email OTP (888888) and SMS OTP (888888).',
  'No Sumsub modal opens, no second Kalshi account is created, Identity verified appears, and Predict Home shows the linked account''s $100.00 balance.',
  'Run kalshi-kyc-linking-visual-testing on iOS light mode and post the UKYC-LNK-3 run JSON to the Kalshi Visual Test Dashboard.'
)
on conflict (id) do nothing;
