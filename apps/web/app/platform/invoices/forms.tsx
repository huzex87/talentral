'use client';
import { useActionState, useState } from 'react';
import { hubInvoiceTotals, naira, type InvoiceStatus } from '@talentral/domain';
import { Alert, Button, Field, Input, Textarea } from '@/components/ui';
import { issueHubInvoice, setHubInvoiceStatus, type HubInvoiceState } from './actions';

// Issues one invoice to a hub. The amount is typed in each time: there is no built-in price.
export function IssueHubInvoiceForm({ tenantId, minDue }: { tenantId: string; minDue: string }) {
  const [state, action, pending] = useActionState<HubInvoiceState, FormData>(issueHubInvoice.bind(null, tenantId), {});
  const [amount, setAmount] = useState('');
  const [vat, setVat] = useState('0');
  const num = (v: string) => Number(v.replace(/[,\s₦]/g, ''));
  const totals = amount.trim() ? hubInvoiceTotals(num(amount), num(vat) || 0) : null;
  const id = (k: string) => `hinv-${tenantId.slice(0, 8)}-${k}`;
  return (
    <form action={action} className="space-y-3">
      {state.message && <Alert tone="danger">{state.message}</Alert>}
      <Field label="What it is for" htmlFor={id('desc')} required>
        <Input id={id('desc')} name="description" maxLength={300} required defaultValue="Founding hub plan, one cohort" />
      </Field>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Field label="Amount (₦)" htmlFor={id('amount')} required>
          <Input id={id('amount')} name="amount" inputMode="numeric" required value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="50,000" />
        </Field>
        <Field label="VAT %" htmlFor={id('vat')} hint="0 unless VAT-registered">
          <Input id={id('vat')} name="vat_percent" inputMode="decimal" value={vat} onChange={(e) => setVat(e.target.value)} />
        </Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Payment due on" htmlFor={id('due')} required hint="For founding hubs, the day the cohort closes">
          <Input id={id('due')} name="due_on" type="date" min={minDue} required />
        </Field>
        <Field label="What that date is (optional)" htmlFor={id('note')}>
          <Input id={id('note')} name="due_note" maxLength={120} placeholder="Cohort close" />
        </Field>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-canvas px-4 py-3 text-sm">
        <span className="text-muted">{totals ? <>Amount {naira(totals.subtotal)}{totals.vat ? <> · VAT {naira(totals.vat)}</> : null}</> : 'Enter the amount'}</span>
        <span className="font-display text-lg font-semibold tabular-nums">{totals ? naira(totals.total) : '₦0'}</span>
      </div>
      <Button type="submit" disabled={pending || !totals} aria-busy={pending}>{pending ? 'Issuing…' : 'Issue invoice'}</Button>
    </form>
  );
}

// Records a payment only with its reference and the date it arrived; waives or voids with a reason.
export function HubInvoiceStatusForm({ invoiceId, status, today }: { invoiceId: string; status: InvoiceStatus; today: string }) {
  const [paidState, markPaid, paying] = useActionState<HubInvoiceState, FormData>(setHubInvoiceStatus.bind(null, invoiceId, 'paid'), {});
  const [waiveState, waive, waiving] = useActionState<HubInvoiceState, FormData>(setHubInvoiceStatus.bind(null, invoiceId, 'waived'), {});
  const [voidState, voidIt, voiding] = useActionState<HubInvoiceState, FormData>(setHubInvoiceStatus.bind(null, invoiceId, 'void'), {});
  const [reopenState, reopen, reopening] = useActionState<HubInvoiceState, FormData>(setHubInvoiceStatus.bind(null, invoiceId, 'issued'), {});
  const msg = [paidState, waiveState, voidState, reopenState].find((s) => s.message);
  if (status !== 'issued') {
    return (
      <form action={reopen} className="space-y-2">
        {msg?.message && <Alert tone={msg.ok ? 'teal' : 'danger'}>{msg.message}</Alert>}
        <Button variant="secondary" disabled={reopening}>{reopening ? 'Reopening…' : 'Reopen as unpaid'}</Button>
      </form>
    );
  }
  return (
    <div className="space-y-4">
      {msg?.message && <Alert tone={msg.ok ? 'teal' : 'danger'}>{msg.message}</Alert>}
      <form action={markPaid} className="space-y-2">
        <Field label="Payment reference" htmlFor={`href-${invoiceId}`} required hint="Bank transfer reference or receipt number">
          <Input id={`href-${invoiceId}`} name="reference" maxLength={120} required />
        </Field>
        <Field label="Date the money arrived" htmlFor={`hpaid-${invoiceId}`} required>
          <Input id={`hpaid-${invoiceId}`} name="paid_on" type="date" max={today} required />
        </Field>
        <Button disabled={paying}>{paying ? 'Saving…' : 'Record payment'}</Button>
      </form>
      <form className="space-y-2 border-t border-line pt-4">
        <Field label="Reason to waive or void" htmlFor={`hnote-${invoiceId}`}><Textarea id={`hnote-${invoiceId}`} name="note" rows={2} maxLength={500} /></Field>
        <div className="flex flex-wrap gap-2">
          <Button formAction={waive} variant="secondary" disabled={waiving}>{waiving ? 'Saving…' : 'Waive'}</Button>
          <Button formAction={voidIt} variant="danger" disabled={voiding}>{voiding ? 'Saving…' : 'Void'}</Button>
        </div>
      </form>
    </div>
  );
}
