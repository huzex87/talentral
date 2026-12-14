'use server';
// Hub invoices: what partner hubs owe Talentral. Issuing and payment records go through the
// database functions, which check the platform role, number the invoice and write the audit log.
// Nothing here emails a hub: the team sends or prints the invoice themselves.
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { withUser } from '@talentral/db';
import { requirePlatformAdmin } from '@/lib/auth';

export interface HubInvoiceState { ok?: boolean; message?: string }

const UUID = /^[0-9a-f-]{36}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const money = (v: FormDataEntryValue | null) => String(v ?? '').replace(/[,\s₦]/g, '');

const issueSchema = z.object({
  description: z.string().trim().min(3).max(300),
  amount: z.coerce.number().int().positive().max(1_000_000_000),
  vat_percent: z.coerce.number().min(0).max(20),
  due_on: z.string().regex(DAY),
  due_note: z.string().trim().max(120),
});

// The database's own wording for a bad entry is written for people; anything else stays generic.
function friendly(e: unknown, fallback: string): string {
  const m = (e as Error).message ?? '';
  return /^(Describe|Keep|Enter|VAT|The due date|The payment date|Give a reason|Hub not found|Invoice not found)/.test(m) ? `${m}.` : fallback;
}

export async function issueHubInvoice(tenantId: string, _prev: HubInvoiceState, form: FormData): Promise<HubInvoiceState> {
  const user = await requirePlatformAdmin();
  if (!UUID.test(tenantId)) return { message: 'Hub not found.' };
  const parsed = issueSchema.safeParse({
    description: form.get('description') ?? '', amount: money(form.get('amount')), vat_percent: money(form.get('vat_percent')) || 0,
    due_on: form.get('due_on') ?? '', due_note: form.get('due_note') ?? '',
  });
  if (!parsed.success) return { message: 'Check the invoice: a description, a whole-naira amount, VAT from 0 to 20, and the due date.' };
  const d = parsed.data;
  let id: string;
  try {
    const [row] = await withUser(user.id, (tx) => tx<{ id: string }[]>`
      select app.issue_hub_invoice(${tenantId}, ${d.description}, ${d.amount}, ${d.vat_percent}, ${d.due_on}, ${d.due_note || null}) as id`);
    id = row!.id;
  } catch (e) {
    return { message: friendly(e, 'Could not issue the invoice.') };
  }
  revalidatePath('/platform/invoices', 'layout');
  redirect(`/platform/invoices/${id}?issued=1`);
}

export async function setHubInvoiceStatus(invoiceId: string, status: 'issued' | 'paid' | 'waived' | 'void', _prev: HubInvoiceState, form: FormData): Promise<HubInvoiceState> {
  const user = await requirePlatformAdmin();
  if (!UUID.test(invoiceId)) return { message: 'Invoice not found.' };
  const reference = String(form.get('reference') ?? '').trim().slice(0, 120) || null;
  const paidOnRaw = String(form.get('paid_on') ?? '').trim();
  const paidOn = DAY.test(paidOnRaw) ? paidOnRaw : null;
  const note = String(form.get('note') ?? '').trim().slice(0, 500) || null;
  if (status === 'paid' && (!reference || !paidOn)) return { message: 'Enter the payment reference and the date the money arrived.' };
  try {
    await withUser(user.id, (tx) => tx`select app.set_hub_invoice_status(${invoiceId}, ${status}, ${reference}, ${paidOn}, ${note})`);
  } catch (e) {
    return { message: friendly(e, 'Could not update the invoice.') };
  }
  revalidatePath('/platform/invoices', 'layout');
  return { ok: true, message: status === 'paid' ? 'Payment recorded.' : status === 'issued' ? 'Reopened as unpaid.' : status === 'waived' ? 'Waived.' : 'Voided.' };
}
