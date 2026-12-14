import Link from 'next/link';
import { Receipt } from 'lucide-react';
import { withUser } from '@talentral/db';
import { INVOICE_STATUS_LABELS, invoiceOverdue, naira, watToday, type InvoiceStatus } from '@talentral/domain';
import { TopBar } from '@/components/top-bar';
import { Badge, Card, EmptyState, PageHeader, Stat } from '@/components/ui';
import { requirePlatformAdmin } from '@/lib/auth';
import { formatDate } from '@/lib/format';
import { IssueHubInvoiceForm } from './forms';

export const metadata = { title: 'Hub invoices' };

type Hub = { id: string; name: string; status: 'active' | 'suspended'; state: string | null; invoices: number; open: number };
type Invoice = { id: string; number: string; hub_name: string; description: string; total: string; issued_at: Date; due_on: string;
  status: InvoiceStatus; paid_on: string | null };

const TONE: Record<InvoiceStatus, 'amber' | 'teal' | 'neutral'> = { issued: 'amber', paid: 'teal', waived: 'neutral', void: 'neutral' };

// What partner hubs owe Talentral: every hub with an invoice form, and every hub invoice with its
// status. An invoice reads as paid only once a payment reference and date are recorded on it.
export default async function HubInvoices() {
  const user = await requirePlatformAdmin();
  const { hubs, invoices } = await withUser(user.id, async (tx) => ({
    hubs: await tx<Hub[]>`
      select t.id, t.name, t.status, t.state,
        (select count(*)::int from public.hub_invoices i where i.tenant_id = t.id and i.status <> 'void') as invoices,
        (select count(*)::int from public.hub_invoices i where i.tenant_id = t.id and i.status = 'issued') as open
      from public.tenants t where t.kind = 'hub' order by t.created_at`,
    invoices: await tx<Invoice[]>`
      select id, number, hub_name, description, total::text, issued_at, due_on::text, status, paid_on::text
      from public.hub_invoices order by issued_at desc limit 300`,
  }));
  const today = watToday(new Date());
  const year = today.slice(0, 4);
  const sum = (rows: Invoice[]) => rows.reduce((t, r) => t + Number(r.total), 0);
  const outstanding = invoices.filter((i) => i.status === 'issued');
  const overdue = outstanding.filter((i) => invoiceOverdue(i, today));
  const paidThisYear = invoices.filter((i) => i.status === 'paid' && i.paid_on?.startsWith(year));
  const notInvoiced = hubs.filter((h) => h.invoices === 0).length;

  return (
    <div className="min-h-dvh">
      <TopBar user={user} />
      <main id="main" tabIndex={-1} className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6">
        <PageHeader label="Talentral platform" title="Hub invoices"
          description="Invoices to partner hubs, numbered in the same TAL series as placement invoices. An invoice stays awaiting payment until you record the payment reference and the date the money arrived. No interest or late-payment charge is ever added." />

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Awaiting payment" value={naira(sum(outstanding))} hint={`${outstanding.length} invoice${outstanding.length === 1 ? '' : 's'}`} />
          <Stat label="Overdue" value={naira(sum(overdue))} hint={`${overdue.length} invoice${overdue.length === 1 ? '' : 's'}`} />
          <Stat label={`Paid in ${year}`} value={naira(sum(paidThisYear))} hint="Recorded payments only" />
          <Stat label="Hubs not invoiced" value={notInvoiced} hint={`of ${hubs.length} hubs`} />
        </div>

        <section aria-labelledby="hubs-heading">
          <h2 id="hubs-heading" className="mb-3 text-lg font-semibold">Hubs</h2>
          {hubs.length === 0 ? <Card className="p-5 text-sm text-muted">No hubs yet.</Card> : (
            <ul className="space-y-3" aria-label="Hubs">
              {hubs.map((h) => (
                <li key={h.id}>
                  <Card className="p-0">
                    <details className="group">
                      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-5 py-4 [&::-webkit-details-marker]:hidden">
                        <span className="min-w-0">
                          <span className="block font-semibold">{h.name}</span>
                          <span className="block text-sm text-muted">{h.state ?? 'State not set'}{h.status === 'suspended' ? ' · paused' : ''}</span>
                        </span>
                        <span className="flex items-center gap-2">
                          {h.invoices === 0 ? <Badge tone="neutral">No invoice yet</Badge>
                            : h.open > 0 ? <Badge tone="amber">{h.open} awaiting payment</Badge>
                            : <Badge tone="teal">{h.invoices} invoice{h.invoices === 1 ? '' : 's'}, none open</Badge>}
                          <span className="text-sm font-medium text-blue group-open:hidden">Issue invoice</span>
                          <span className="hidden text-sm font-medium text-muted group-open:inline">Close</span>
                        </span>
                      </summary>
                      <div className="border-t border-line px-5 py-4">
                        <IssueHubInvoiceForm tenantId={h.id} minDue={today} />
                      </div>
                    </details>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="all-heading">
          <h2 id="all-heading" className="mb-3 text-lg font-semibold">All hub invoices</h2>
          {invoices.length === 0 ? <EmptyState icon={Receipt} title="No hub invoices yet">Issue one from a hub above. Nothing is sent to the hub automatically.</EmptyState> : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Hub invoices table">
                <table className="w-full min-w-[680px] text-left text-sm">
                  <thead className="border-b border-line bg-canvas/70 text-xs font-medium text-muted">
                    <tr><th className="px-5 py-2.5">Invoice</th><th className="px-4 py-2.5">Hub</th><th className="px-4 py-2.5">For</th><th className="px-4 py-2.5 text-right">Total</th><th className="px-4 py-2.5">Due</th><th className="px-4 py-2.5">Status</th></tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {invoices.map((i) => {
                      const late = invoiceOverdue(i, today);
                      return (
                        <tr key={i.id} className="hover:bg-canvas/60">
                          <td className="px-5 py-3"><Link href={`/platform/invoices/${i.id}`} className="font-mono font-medium hover:text-blue">{i.number}</Link><span className="block text-xs text-muted">{formatDate(i.issued_at)}</span></td>
                          <td className="px-4 py-3">{i.hub_name}</td>
                          <td className="px-4 py-3">{i.description}</td>
                          <td className="px-4 py-3 text-right font-medium tabular-nums">{naira(Number(i.total))}</td>
                          <td className="px-4 py-3 tabular-nums">{formatDate(i.due_on)}</td>
                          <td className="px-4 py-3"><Badge tone={late ? 'danger' : TONE[i.status]}>{late ? 'Overdue' : INVOICE_STATUS_LABELS[i.status]}</Badge>
                            {i.status === 'paid' && i.paid_on && <span className="block text-xs text-muted">{formatDate(i.paid_on)}</span>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </section>
      </main>
    </div>
  );
}
