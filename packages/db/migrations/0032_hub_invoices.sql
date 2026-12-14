-- Hub invoices: what a partner hub owes Talentral, issued by the platform team. They share the
-- TAL-<year>-<0001> sequence with placement invoices (invoice_counters), so no two invoices ever
-- carry the same number. Amounts are whole naira. An invoice stays "issued" (awaiting payment)
-- until the platform team records the payment with its reference and the date it arrived, so the
-- console only ever shows money as paid when there is a record of it. Each invoice keeps a
-- snapshot of the hub's name and the description, because invoices are financial records.
-- No interest or late-payment charge is ever added. Additive only.

create table public.hub_invoices (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete restrict,
  number text not null unique,
  hub_name text not null,
  description text not null check (char_length(description) between 3 and 300),
  amount bigint not null check (amount > 0),
  vat_percent numeric(4, 2) not null default 0 check (vat_percent >= 0 and vat_percent <= 20),
  vat bigint not null default 0 check (vat >= 0),
  total bigint not null check (total > 0),
  issued_at timestamptz not null default now(),
  due_on date not null,
  due_note text check (char_length(due_note) <= 120),
  status text not null default 'issued' check (status in ('issued', 'paid', 'waived', 'void')),
  paid_on date,
  paid_recorded_at timestamptz,
  payment_reference text check (char_length(payment_reference) <= 120),
  status_note text check (char_length(status_note) <= 500),
  created_by uuid references public.users (id) on delete set null,
  constraint hub_invoices_paid_record check (
    (status = 'paid' and paid_on is not null and payment_reference is not null and paid_recorded_at is not null)
    or (status <> 'paid' and paid_on is null and paid_recorded_at is null))
);
create index on public.hub_invoices (tenant_id, issued_at desc);
create index on public.hub_invoices (status, due_on);
alter table public.hub_invoices enable row level security;
grant select on public.hub_invoices to app_user;
-- The platform team sees every hub invoice; a hub's owners and admins see their own. Nobody
-- writes to the table directly: issuing and status changes go through the functions below.
create policy hub_invoices_read on public.hub_invoices for select to app_user
  using (app.is_platform_admin() or app.has_role(tenant_id, array['owner', 'admin']));

-- Issues an invoice to a hub. Platform team only. p_due_on is the date payment falls due (for
-- founding hubs, the day their cohort closes); p_due_note says what that date is.
create function app.issue_hub_invoice(
  p_tenant uuid, p_description text, p_amount bigint, p_vat_percent numeric default 0,
  p_due_on date default null, p_due_note text default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  hub record; v bigint; yr integer := extract(year from now() at time zone 'Africa/Lagos')::integer; n integer; inv uuid;
  today date := (now() at time zone 'Africa/Lagos')::date;
begin
  if not app.is_platform_admin() then raise exception 'Only the platform team issues hub invoices' using errcode = '42501'; end if;
  select t.id, t.name, t.kind into hub from public.tenants t where t.id = p_tenant;
  if hub.id is null or hub.kind <> 'hub' then raise exception 'Hub not found' using errcode = '42501'; end if;
  if char_length(trim(coalesce(p_description, ''))) < 3 then raise exception 'Describe what the invoice is for' using errcode = '22023'; end if;
  if char_length(trim(p_description)) > 300 then raise exception 'Keep the description under 300 characters' using errcode = '22023'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Enter the amount' using errcode = '22023'; end if;
  if coalesce(p_vat_percent, 0) < 0 or coalesce(p_vat_percent, 0) > 20 then raise exception 'VAT must be between 0 and 20 percent' using errcode = '22023'; end if;
  if p_due_on is null then raise exception 'Enter the date payment is due' using errcode = '22023'; end if;
  if p_due_on < today then raise exception 'The due date cannot be in the past' using errcode = '22023'; end if;
  if p_due_on > today + 730 then raise exception 'The due date must be within two years' using errcode = '22023'; end if;
  v := round(p_amount * coalesce(p_vat_percent, 0) / 100);
  insert into public.invoice_counters (year, last) values (yr, 1)
  on conflict (year) do update set last = public.invoice_counters.last + 1 returning last into n;
  insert into public.hub_invoices (tenant_id, number, hub_name, description, amount, vat_percent, vat, total, due_on, due_note, created_by)
  values (hub.id, 'TAL-' || yr || '-' || lpad(n::text, 4, '0'), hub.name, trim(p_description), p_amount, coalesce(p_vat_percent, 0), v,
    p_amount + v, p_due_on, nullif(trim(coalesce(p_due_note, '')), ''), app.uid())
  returning id into inv;
  insert into public.audit_log (tenant_id, actor_id, action, target_type, target_id, metadata)
  values (hub.id, app.uid(), 'hub_invoice.issued', 'hub_invoice', inv, jsonb_build_object('total', p_amount + v, 'due_on', p_due_on));
  return inv;
end
$$;
revoke all on function app.issue_hub_invoice(uuid, text, bigint, numeric, date, text) from public;
grant execute on function app.issue_hub_invoice(uuid, text, bigint, numeric, date, text) to app_user;

-- Records a payment (needs the payment reference and the date it arrived, not in the future),
-- waives or voids with a reason, or reopens as unpaid. Platform team only.
create function app.set_hub_invoice_status(
  p_invoice uuid, p_status text, p_reference text default null, p_paid_on date default null, p_note text default null)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  t uuid; ref text := nullif(trim(coalesce(p_reference, '')), ''); today date := (now() at time zone 'Africa/Lagos')::date;
begin
  if not app.is_platform_admin() then raise exception 'Only the platform team changes hub invoices' using errcode = '42501'; end if;
  if p_status not in ('issued', 'paid', 'waived', 'void') then raise exception 'Unknown status' using errcode = '22023'; end if;
  if p_status = 'paid' then
    if ref is null then raise exception 'Enter the payment reference' using errcode = '22023'; end if;
    if p_paid_on is null then raise exception 'Enter the date the payment arrived' using errcode = '22023'; end if;
    if p_paid_on > today then raise exception 'The payment date cannot be in the future' using errcode = '22023'; end if;
  end if;
  if p_status in ('waived', 'void') and char_length(trim(coalesce(p_note, ''))) < 5 then
    raise exception 'Give a reason of at least 5 characters' using errcode = '22023';
  end if;
  update public.hub_invoices set status = p_status,
    paid_on = case when p_status = 'paid' then p_paid_on end,
    paid_recorded_at = case when p_status = 'paid' then now() end,
    payment_reference = case when p_status = 'paid' then ref end,
    status_note = nullif(trim(coalesce(p_note, '')), '')
  where id = p_invoice
  returning tenant_id into t;
  if t is null then raise exception 'Invoice not found' using errcode = '42501'; end if;
  insert into public.audit_log (tenant_id, actor_id, action, target_type, target_id, metadata)
  values (t, app.uid(), 'hub_invoice.' || case p_status when 'issued' then 'reopened' else p_status end, 'hub_invoice', p_invoice,
    jsonb_build_object('reference', ref, 'paid_on', p_paid_on));
  return true;
end
$$;
revoke all on function app.set_hub_invoice_status(uuid, text, text, date, text) from public;
grant execute on function app.set_hub_invoice_status(uuid, text, text, date, text) to app_user;
