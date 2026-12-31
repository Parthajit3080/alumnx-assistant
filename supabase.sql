create table if not exists public.turns (
 id uuid primary key,
 owner uuid not null references auth.users on delete cascade,
 thread uuid not null,
 created bigint not null,
 payload jsonb,
 rating text,
 inferred text,
 inference_usage jsonb,
 claimed bigint
);
create index if not exists turns_owner on public.turns(owner, thread, created);
alter table public.turns enable row level security;
revoke all on public.turns from anon, authenticated;
grant select on public.turns to authenticated;
drop policy if exists own_history on public.turns;
create policy own_history on public.turns for select to authenticated using (auth.uid()=owner);

create table if not exists public.kb (
 id int primary key, title text, body text,
 terms tsvector generated always as (to_tsvector('english',title||' '||body)) stored
);
create index if not exists kb_search on public.kb using gin(terms);
alter table public.kb enable row level security;
revoke all on public.kb from anon, authenticated;
grant select, insert, update on public.turns, public.kb to service_role;
create or replace function public.lookup_kb(words text)
returns table(id int) language sql stable set search_path=public as $$
 select kb.id from kb, websearch_to_tsquery('english',words) q
 where terms @@ q order by ts_rank(terms,q) desc limit 5
$$;
revoke all on function public.lookup_kb(text) from public;
grant execute on function public.lookup_kb(text) to service_role;
