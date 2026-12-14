import { INVOICE_STATUS_LABELS, naira, type InvoiceStatus } from '@talentral/domain';
import { TalentralLogo } from '@/components/logo';
import { Badge, cx } from '@/components/ui';
import { formatDate } from '@/lib/format';
import type { InvoiceIssuer } from '@/lib/invoice-issuer';

export interface HubInvoiceRow {
  id: string; number: string; hub_name: string; description: string; amount: string; vat_percent: string; vat: string; total: string;
  issued_at: Date; due_on: string; due_note: string | null; status: InvoiceStatus; paid_on: string | null; payment_reference: string | null;
  status_note: string | null; contact_email: string | null; state: string | null; address: string | null;
}

const TONE: Record<InvoiceStatus, 'amber' | 'teal' | 'neutral'> = { issued: 'amber', paid: 'teal', waived: 'neutral', void: 'neutral' };

// The invoice as the hub receives it. Prints to one A4 page; amounts are whole naira.
export function HubInvoiceDocument({ inv, issuer, overdue }: { inv: HubInvoiceRow; issuer: InvoiceIssuer; overdue?: boolean }) {
  const n = (v: string | number) => naira(Number(v));
  return (
    <article className="rounded-[var(--radius-card)] border border-line bg-white p-6 shadow-[var(--shadow-card)] sm:p-10 print:border-0 print:p-0 print:shadow-none" aria-label={`Invoice ${inv.number}`}>
      <header className="flex flex-wrap items-start justify-between gap-6 border-b border-line pb-6">
        <div className="space-y-2">
          <TalentralLogo height={26} />
          <div className="text-sm text-muted">
            <p className="font-semibold text-ink">{issuer.name}</p>
            {issuer.address && <p className="whitespace-pre-line">{issuer.address}</p>}
            {issuer.email && <p>{issuer.email}</p>}
            {issuer.tin && <p>TIN {issuer.tin}</p>}
          </div>
        </div>
        <div className="text-right">
          <p className="font-display text-3xl font-semibold tracking-[-0.02em]">Invoice</p>
          <p className="mt-1 font-mono text-sm">{inv.number}</p>
          <div className="mt-2 flex justify-end gap-1.5">
            <Badge tone={overdue ? 'danger' : TONE[inv.status]}>{overdue ? 'Overdue' : INVOICE_STATUS_LABELS[inv.status]}</Badge>
          </div>
        </div>
      </header>

      <section className="grid gap-6 border-b border-line py-6 sm:grid-cols-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.06em] text-muted">Billed to</p>
          <p className="mt-1 font-semibold">{inv.hub_name}</p>
          {inv.address && <p className="whitespace-pre-line text-sm text-muted">{inv.address}</p>}
          {inv.state && <p className="text-sm text-muted">{inv.state}</p>}
          {inv.contact_email && <p className="text-sm text-muted">{inv.contact_email}</p>}
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.06em] text-muted">Issued</p>
          <p className="mt-1 tabular-nums">{formatDate(inv.issued_at)}</p>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.06em] text-muted">Due</p>
          <p className={cx('mt-1 tabular-nums', overdue && 'font-semibold text-danger')}>{formatDate(inv.due_on)}</p>
          {inv.due_note && <p className="text-sm text-muted">{inv.due_note}</p>}
        </div>
      </section>

      <div className="overflow-x-auto py-6" tabIndex={0} role="region" aria-label="Invoice lines">
        <table className="w-full min-w-[320px] text-left text-sm">
          <thead className="text-xs font-medium uppercase tracking-[0.04em] text-muted">
            <tr className="border-b border-line"><th className="pb-2 pr-4">Description</th><th className="pb-2 text-right">Amount</th></tr>
          </thead>
          <tbody>
            <tr className="border-b border-line align-top">
              <td className="py-3 pr-4 font-medium">{inv.description}</td>
              <td className="py-3 text-right tabular-nums">{n(inv.amount)}</td>
            </tr>
            {Number(inv.vat) > 0 && (
              <tr className="border-b border-line"><td className="py-3 pr-4">VAT at {Number(inv.vat_percent)}%</td><td className="py-3 text-right tabular-nums">{n(inv.vat)}</td></tr>
            )}
          </tbody>
          <tfoot>
            <tr><td className="pt-4 pr-4 text-right font-semibold">Total due</td><td className="pt-4 text-right font-display text-2xl font-semibold tabular-nums">{n(inv.total)}</td></tr>
          </tfoot>
        </table>
      </div>

      <section className="grid gap-6 border-t border-line pt-6 sm:grid-cols-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.06em] text-muted">How to pay</p>
          {issuer.bank ? (
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-muted">Bank</dt><dd>{issuer.bank.bank}</dd>
              <dt className="text-muted">Account name</dt><dd>{issuer.bank.accountName}</dd>
              <dt className="text-muted">Account number</dt><dd className="font-mono">{issuer.bank.accountNumber}</dd>
              <dt className="text-muted">Reference</dt><dd className="font-mono">{inv.number}</dd>
            </dl>
          ) : <p className="mt-2 text-sm text-muted">Bank details are sent separately by the Talentral team. Please quote {inv.number} with your payment.</p>}
        </div>
        <div className="text-sm text-muted">
          {inv.status === 'paid' && <p className="font-medium text-teal-700">Paid {formatDate(inv.paid_on)}{inv.payment_reference ? ` · ${inv.payment_reference}` : ''}. Thank you.</p>}
          {(inv.status === 'waived' || inv.status === 'void') && <p className="font-medium text-ink">{INVOICE_STATUS_LABELS[inv.status]}{inv.status_note ? `: ${inv.status_note}` : ''}</p>}
          <p className="mt-2">Payment is due by the date shown. No interest or late-payment charge is ever added.</p>
        </div>
      </section>
    </article>
  );
}
