-- Enable pg_cron and pg_net first; create Vault secret hc53_dispatch_secret in dashboard.
select cron.schedule('hc53-push-dispatch','* * * * *', $job$
 select net.http_post(url:='https://example-project.supabase.co/functions/v1/send-push-notification', headers:=jsonb_build_object('Content-Type','application/json','x-hc-push-secret',decrypted_secret),body:='{"dispatch":true}'::jsonb,timeout_milliseconds:=120000) from vault.decrypted_secrets where name='hc53_dispatch_secret';
$job$);
