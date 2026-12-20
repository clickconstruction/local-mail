-- Run in the target Supabase project after adding the two Vault entries in README.
create extension if not exists pg_cron;
create extension if not exists pg_net;
do $$
begin
  if (select count(*) from vault.decrypted_secrets where name in ('delivery_url','delivery_cron')) <> 2 then
    raise exception 'Add delivery_url and delivery_cron to Vault first';
  end if;
end $$;
select cron.schedule('local-mail-delivery','* * * * *', $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name='delivery_url') || '/tick',
    headers := jsonb_build_object('Content-Type','application/json','Authorization',
      'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='delivery_cron')),
    body := '{}'::jsonb, timeout_milliseconds := 85000
  );
$job$);
