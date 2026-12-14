import Link from 'next/link';
import { notFound } from 'next/navigation';
import { withUser } from '@talentral/db';
import { invoiceOverdue, watToday } from '@talentral/domain';
import { TopBar } from '@/components/top-bar';
import { Alert, Card } from '@/components/ui';
import { requirePlatformAdmin } from '@/lib/auth';
import { invoiceIssuer } from '@/lib/invoice-issuer';
import { HubInvoiceStatusForm } from '../forms';
import { HubInvoiceDocument, type HubInvoiceRow } from '../hub-invoice-document';

export const metadata = { title: 'Hub invoice' };

export default async function HubInvoicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ issued?: string }> }) {
  const user = await requirePlatformAdmin();
  const { id } = await params;
  const { issued } = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [inv] = await withUser(user.id, (tx) => tx<HubInvoiceRow[]>`
    select i.id, i.number, i.hub_name, i.description, i.amount::text, i.vat_percent::text, i.vat::text, i.total::text, i.issued_at, i.due_on::text,
      i.due_note, i.status, i.paid_on::text, i.payment_reference, i.status_note, t.contact_email::text, t.state, t.address
    from public.hub_invoices i join public.tenants t on t.id = i.tenant_id where i.id = ${id}`);
  if (!inv) notFound();
  const today = watToday(new Date());
  const overdue = invoiceOverdue(inv, today);
  const issuer = invoiceIssuer();
  return (
    <div className="min-h-dvh">
      <div className="print:hidden"><TopBar user={user} /></div>
      <main id="main" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-8 sm:px-6 print:p-0">
        <p className="mb-4 print:hidden"><Link href="/platform/invoices" className="text-sm font-medium text-muted hover:text-ink">← Hub invoices</Link></p>
        {issued && <div className="mb-4 print:hidden"><Alert tone="teal" title={`Invoice ${inv.number} issued`}>Nothing has been sent to the hub. Print it or save it as a PDF to send, and record the payment here when it arrives.</Alert></div>}
        {!issuer.bank && <div className="mb-4 print:hidden"><Alert tone="amber">Bank details are not set. Add INVOICE_BANK, INVOICE_ACCOUNT_NAME and INVOICE_ACCOUNT_NUMBER to show them on invoices.</Alert></div>}
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
          <HubInvoiceDocument inv={inv} issuer={issuer} overdue={overdue} />
          <aside className="print:hidden">
            <Card className="p-5">
              <h2 className="mb-3 text-base font-semibold">Payment</h2>
              <HubInvoiceStatusForm invoiceId={inv.id} status={inv.status} today={today} />
              <p className="mt-4 border-t border-line pt-4 text-xs text-muted">Use your browser’s Print to save this invoice as a PDF.</p>
            </Card>
          </aside>
        </div>
      </main>
    </div>
  );
}
