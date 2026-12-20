-- Not exposed through PostgREST. Only the delivery service connects to this schema.
create schema if not exists delivery;
revoke all on schema delivery from public;
create table delivery.accounts (
  owner text primary key,
  email text not null,
  provider text not null,
  grant_box text,
  customer text unique
);
create table delivery.devices (
  digest text primary key,
  owner text not null references delivery.accounts
);
create table delivery.auth (
  state text primary key,
  box text not null,
  expires timestamptz not null default now()+interval '15 minutes'
);
create table delivery.jobs (
  id serial primary key,
  owner text not null references delivery.accounts,
  request_id uuid not null,
  fingerprint text not null,
  due timestamptz not null,
  box text,
  status text not null default 'scheduled'
    check (status in ('scheduled','sending','accepted','failed','uncertain','cancelled')),
  updated timestamptz not null default now(),
  unique (owner,request_id)
);
create index delivery_waiting on delivery.jobs(due) where status='scheduled';
create index delivery_account on delivery.jobs(owner,status);
create table delivery.worker (singleton boolean primary key check(singleton), seen timestamptz not null);
