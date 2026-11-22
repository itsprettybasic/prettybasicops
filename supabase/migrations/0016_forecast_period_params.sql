-- Parameter periode forecast yang bisa diatur di Parameter PPIC
alter table ppic_parameters
  add column if not exists period_days int not null default 30,
  add column if not exists period_end_offset_days int not null default 7,
  add column if not exists weekly_multiplier numeric not null default 4;
