alter table test_runs add column if not exists skill text;
alter table test_runs add column if not exists skill_run_id text;

create index if not exists test_runs_skill_run_id_idx on test_runs (skill_run_id);
