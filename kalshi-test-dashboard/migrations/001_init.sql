create table if not exists journeys (
  id text primary key,
  title text not null,
  feature text not null,
  category text not null,
  group_name text not null,
  scenario text not null,
  expected text not null,
  prompt_template text not null,
  created_at timestamptz not null default now()
);

create table if not exists test_runs (
  id text primary key,
  journey_id text not null references journeys(id) on delete cascade,
  status text not null,
  summary text not null,
  platform text not null default 'ios',
  theme text not null default 'light',
  environment text not null default 'uat',
  build_ref text,
  duration_ms integer,
  ran_at timestamptz not null default now(),
  steps_json jsonb not null default '[]'::jsonb,
  network_json jsonb not null default '[]'::jsonb,
  logs_json jsonb not null default '[]'::jsonb,
  agent_session_url text,
  reported_by text
);

create index if not exists test_runs_journey_ran_at_idx on test_runs (journey_id, ran_at desc);
create index if not exists test_runs_ran_at_idx on test_runs (ran_at desc);

insert into journeys (
  id,
  title,
  feature,
  category,
  group_name,
  scenario,
  expected,
  prompt_template
)
values (
  'UKYC-NEW-1',
  'Sign-up, approved',
  'Kalshi',
  'Happy paths',
  'New Kalshi user',
  E'1. Open Predictions and tap Get started on the Get started in a few steps card.\n2. Verify your identity (Step 1 of 3): tap Agree and continue. Our verification partners (Step 2 of 3): tick the boxes and tap Agree and continue. Kalshi terms (Step 3 of 3): tick the Socure consent and tap Agree and continue.\n3. Enter Kalshi''s verification code: enter the 6-digit code Kalshi sent to your MetaMask email.\n4. Verify your phone number: enter it, tap Send code, then enter the texted code on Enter Kalshi''s verification code.\n5. In Sumsub enter name test trigger / approved, date of birth, home address and SSN, then submit.',
  'Verifying your identity shows (button Done), then Identity verified, Your identity check is complete. The Predictions card says Identity verified, You''re all set. Start predicting what happens next. Add funds works.',
  'Run visual test journey UKYC-NEW-1 (Kalshi sign-up, approved) on iOS light mode and report the run JSON (status, summary, step checkpoints, network requests, and error logs) to the Kalshi Visual Test Dashboard.'
)
on conflict (id) do nothing;
