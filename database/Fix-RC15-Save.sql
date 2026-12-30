BEGIN;
create or replace function public.hc14_settings(p_save jsonb default null,p_revision bigint default null,p_test boolean default false) returns jsonb language plpgsql security definer set search_path='' as $$
declare cfg hc14.config;e record;r jsonb;k text;days int[]:='{}';d integer;
begin
if not public.hc_v7_duty_active(auth.uid(),'admin') then raise exception 'Active Master required';end if;
select * into cfg from hc14.config where id for update;
if p_save is not null then
if jsonb_typeof(p_save->'whatsapp') is distinct from 'boolean' or coalesce(p_save->>'wa_limit','') !~ '^[1-9][0-9]{0,3}$' then raise exception 'Enter a WhatsApp cap of 1 to 9999';end if;
if p_revision is distinct from cfg.revision then raise exception 'Settings changed. Reopen and try again.';end if;
if coalesce(p_save->>'time','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(p_save->>'limit','') !~ '^[1-9][0-9]{0,2}$' or (p_save->>'limit')::int>300 or jsonb_typeof(p_save->'enabled') is distinct from 'boolean' or jsonb_typeof(p_save->'email') is distinct from 'boolean' then raise exception 'Check schedule or email cap';end if;
for e in select * from hc14.events loop
r:=p_save->'rules'->e.code;
foreach k in array array['student','parent','push','inbox','email','wa'] loop
if jsonb_typeof(r->k) is distinct from 'boolean' then raise exception 'Missing rule %',e.code;end if;end loop;
if e.pos between 2 and 8 then
d:=(r->>'day')::int;
if d is null or d not between -90 and 90 or d=any(days) or (e.pos<5 and d>=0) or (e.pos=5 and d<>0) or (e.pos=6 and d<>1) or (e.pos>6 and d<=1) then raise exception 'Use different days, 1–90 before or 2–90 after';end if;
days:=days||d;
elsif r->>'day' is not null then raise exception 'Unexpected schedule';end if;
end loop;
update hc14.config set settings=p_save,revision=revision+1 where id is true and revision=p_revision returning * into cfg; if not found then raise exception 'Settings changed. Reload and retry.';end if;
end if;
if p_test then
if exists(select from hc14.mail where uid=auth.uid() and code='test' and created>now()-interval '1 minute') then raise exception 'Wait one minute between tests';end if;
insert into hc14.mail(uid,code) values(auth.uid(),'test');end if;
return jsonb_build_object('wa_waiting',(select count(*) from hc14.wa where state='waiting'),'wa_recent',(select jsonb_agg(t) from (select code,created,state,reason from hc14.wa order by created desc limit 10)t),'settings',cfg.settings,'revision',cfg.revision,'events',(select jsonb_agg(to_jsonb(x) order by pos) from hc14.events x),'used',(select count(*) from hc14.sends where stamp>now()-interval '24 hours'),'recent',(select jsonb_agg(t) from (select code,created,state,reason from hc14.mail order by created desc limit 10)t),'waiting',(select count(*) from hc14.mail where state='waiting'));
end $$;
COMMIT;
