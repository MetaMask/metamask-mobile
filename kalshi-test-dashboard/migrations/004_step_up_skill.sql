insert into journeys (
  id, title, feature, category, group_name, skill, display_order, scenario, expected, prompt_template
)
values (
  'UKYC-STP-1',
  'Kalshi asks for Level 2',
  'Kalshi',
  'Step-up',
  'Level 2 step-up',
  'kalshi-kyc-step-up-visual-testing',
  1,
  E'1. On an approved Kalshi account where Level 2 step-up is triggered, open Predictions and follow the Level 2 verification prompt.\n2. Confirm the card lists Photograph your ID and Take a selfie, then complete both steps in Sumsub.\n3. Return to Predictions and verify Identity verified and trading availability.',
  'Level 2 step-up prompts for Photograph your ID and Take a selfie, then transitions cleanly to Identity verified and trading continues to work.',
  'Run the kalshi-kyc-step-up-visual-testing skill on iOS light mode and report results for UKYC-STP-1 using the POST /api/runs skill-run contract.'
)
on conflict (id) do nothing;
