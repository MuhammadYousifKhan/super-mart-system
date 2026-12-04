import { useState } from 'react';
import { ChevronDown, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useShowroom } from '@/contexts/useShowroom';
import { isDelivered } from '@/lib/showroom/derive';
import { printPurchaseInvoice, printReceipt, printSaleDoc, type PrintCtx, type SaleDoc } from '@/lib/showroom/print';
import type { Payment, PrintLanguage, PrintPaper, PurchaseInvoice, Sale } from '@/types/showroom';

const PREFS_KEY = 'showroom.printPrefs';

/** Paper and language chosen on this device (defaults come from Settings). */
function loadPrefs(): { paper?: PrintPaper; lang?: PrintLanguage } {
  try {
    return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
  } catch {
    return {};
  }
}

export function usePrintCtx() {
  const { data, derived, settings } = useShowroom();
  const [prefs, setPrefs] = useState(loadPrefs);
  const ctx: PrintCtx = { data, derived, settings, paper: prefs.paper || settings.printPaper, lang: prefs.lang || settings.printLanguage };
  const update = (p: { paper?: PrintPaper; lang?: PrintLanguage }) => {
    const next = { ...prefs, ...p };
    setPrefs(next);
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  };
  return { ctx, update };
}

function PrefsItems({ ctx, update }: ReturnType<typeof usePrintCtx>) {
  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuLabel className="text-xs text-muted-foreground">Paper</DropdownMenuLabel>
      <DropdownMenuRadioGroup value={ctx.paper} onValueChange={(v) => update({ paper: v as PrintPaper })}>
        <DropdownMenuRadioItem value="a4" onSelect={(e) => e.preventDefault()}>A4</DropdownMenuRadioItem>
        <DropdownMenuRadioItem value="a5" onSelect={(e) => e.preventDefault()}>A5</DropdownMenuRadioItem>
        <DropdownMenuRadioItem value="thermal80" onSelect={(e) => e.preventDefault()}>80 mm thermal</DropdownMenuRadioItem>
      </DropdownMenuRadioGroup>
      <DropdownMenuLabel className="text-xs text-muted-foreground">Labels</DropdownMenuLabel>
      <DropdownMenuRadioGroup value={ctx.lang} onValueChange={(v) => update({ lang: v as PrintLanguage })}>
        <DropdownMenuRadioItem value="en" onSelect={(e) => e.preventDefault()}>English</DropdownMenuRadioItem>
        <DropdownMenuRadioItem value="ur" onSelect={(e) => e.preventDefault()}>اردو (Urdu)</DropdownMenuRadioItem>
      </DropdownMenuRadioGroup>
    </>
  );
}

/** Print menu for a sale: invoice, delivery note, warranty card, schedule card, paid-in-full certificate. */
export function SaleDocsMenu({ sale, size = 'sm', variant = 'outline' }: { sale: Sale; size?: 'sm' | 'default'; variant?: 'outline' | 'default' }) {
  const p = usePrintCtx();
  const { derived } = useShowroom();
  const delivered = isDelivered(sale) && sale.status !== 'returned';
  const hasUnit = sale.lines.some((l) => l.kind === 'unit' && l.unitId);
  const paid = derived.saleFin.get(sale.id)?.status === 'paid';
  const go = (doc: SaleDoc) => printSaleDoc(p.ctx, sale, doc);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant={variant} size={size}>
          <Printer className="mr-1.5 h-4 w-4" /> Print <ChevronDown className="ml-1 h-3.5 w-3.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem onSelect={() => go('invoice')}>{sale.status === 'booked' ? 'Booking receipt' : 'Sale invoice'}</DropdownMenuItem>
        {delivered && hasUnit && <DropdownMenuItem onSelect={() => go('delivery')}>Delivery note</DropdownMenuItem>}
        {delivered && hasUnit && <DropdownMenuItem onSelect={() => go('warranty')}>Warranty card</DropdownMenuItem>}
        {sale.plan && <DropdownMenuItem onSelect={() => go('schedule')}>Installment schedule card</DropdownMenuItem>}
        {delivered && paid && hasUnit && <DropdownMenuItem onSelect={() => go('certificate')}>Paid-in-full certificate</DropdownMenuItem>}
        <PrefsItems {...p} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function ReceiptPrintButton({ payment, size = 'sm' }: { payment: Payment; size?: 'sm' | 'icon' }) {
  const p = usePrintCtx();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size={size} title="Print receipt">
          <Printer className="h-4 w-4" />
          {size === 'sm' && <span className="ml-1.5">Print</span>}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => printReceipt(p.ctx, payment)}>Print {payment.receiptNo}</DropdownMenuItem>
        <PrefsItems {...p} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function PurchasePrintButton({ invoice }: { invoice: PurchaseInvoice }) {
  const p = usePrintCtx();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm">
          <Printer className="mr-1.5 h-4 w-4" /> Print
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => printPurchaseInvoice(p.ctx, invoice)}>Print {invoice.number}</DropdownMenuItem>
        <PrefsItems {...p} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
