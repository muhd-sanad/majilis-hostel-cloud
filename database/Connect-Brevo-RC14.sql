-- Optional email dispatcher. Run AFTER the Edge Function and Vault secret are configured.
-- This URL is the RC13 project. Change it for a separate staging project.
begin;
do $$ begin
if not exists(select from vault.decrypted_secrets where name='hc14_dispatch_secret' and length(decrypted_secret)>=32) then raise exception 'Create hc14_dispatch_secret in Vault first';end if;
end $$;
select cron.schedule('hc14-email','* * * * *',$job$
select net.http_post(url:='https://example-project.supabase.co/functions/v1/hc14-mail',
headers:=jsonb_build_object('Content-Type','application/json','x-hc14-secret',decrypted_secret),body:='{}'::jsonb,timeout_milliseconds:=110000)
from vault.decrypted_secrets where name='hc14_dispatch_secret' and exists(select from hc14.mail where state='waiting' and next_at<=now())
$job$);
commit;
