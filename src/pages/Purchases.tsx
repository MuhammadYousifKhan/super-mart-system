import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Package, Plus, Search, Trash2, Undo2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useShowroom } from '@/contexts/useShowroom';
import { EmptyState, Field, NumberInput, Page, PageHeader, StatTile } from '@/components/showroom/common';
import { UnitScanInput } from '@/components/showroom/UnitScanInput';
import { cmpText, fmtDate, rs, round2, todayStr } from '@/lib/showroom/format';
import { cn } from '@/lib/utils';
import type { PurchaseReturnPartLine, ScooterUnit } from '@/types/showroom';
import { useShowMore } from '@/components/showroom/showMore';

const ANY = '__any__';

function monthStart(): string {
  return `${todayStr().slice(0, 7)}-01`;
}

export default function Purchases() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'invoices';
  const navigate = useNavigate();
  return (
    <Page>
      <PageHeader
        title="Purchases"
        icon={<Package className="h-5 w-5" />}
        actions={
          <Button onClick={() => navigate('/purchases/new')}>
            <Plus className="mr-1.5 h-4 w-4" /> New stock-in
          </Button>
        }
      />
      <Tabs
        value={tab}
        onValueChange={(t) => {
          const next = new URLSearchParams(params);
          next.set('tab', t);
          setParams(next, { replace: true });
        }}
      >
        <TabsList className="mb-4">
          <TabsTrigger value="invoices">Invoices</TabsTrigger>
          <TabsTrigger value="returns">Purchase returns</TabsTrigger>
        </TabsList>
        <TabsContent value="invoices">
          <InvoicesTab />
        </TabsContent>
        <TabsContent value="returns">
          <ReturnsTab />
        </TabsContent>
      </Tabs>
    </Page>
  );
}

function InvoicesTab() {
  const { data, derived } = useShowroom();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [supplierId, setSupplierId] = useState(ANY);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [showCancelled, setShowCancelled] = useState(false);

  const suppliers = data.suppliers.filter((s) => !s.isDeleted).sort((a, b) => a.name.localeCompare(b.name));
  const t = q.trim().toLowerCase();
  const rows = useMemo(
    () =>
      data.purchase_invoices
        .filter((p) => !p.isDeleted)
        .filter((p) => showCancelled || p.status === 'posted')
        .filter((p) => supplierId === ANY || p.supplierId === supplierId)
        .filter((p) => (!from || p.date >= from) && (!to || p.date <= to))
        .filter((p) => {
          if (!t) return true;
          const sup = derived.supplierById.get(p.supplierId)?.name || '';
          const unitHit = p.lines.some((l) => (l.unitIds || []).some((id) => {
            const u = derived.unitById.get(id) || data.units.find((x) => x.id === id);
            return !!u && (u.chassisNo.toLowerCase().includes(t) || u.motorNo.toLowerCase().includes(t));
          }));
          return `${p.number} ${p.supplierInvoiceNo || ''} ${sup}`.toLowerCase().includes(t) || unitHit;
        })
        .sort((a, b) => cmpText(b.date, a.date) || cmpText(b.number, a.number)),
    [data.purchase_invoices, data.units, derived, showCancelled, supplierId, from, to, t]
  );

  const posted = rows.filter((r) => r.status === 'posted');
  const total = posted.reduce((s, p) => s + p.total, 0);
  const scooters = posted.reduce((s, p) => s + p.lines.filter((l) => l.kind === 'model').reduce((x, l) => x + l.qty, 0), 0);
  const month = monthStart();
  const thisMonth = data.purchase_invoices.filter((p) => !p.isDeleted && p.status === 'posted' && p.date >= month);
  const payable = [...derived.supplierBalance.values()].reduce((s, b) => s + Math.max(0, b), 0);

  const { visible, more } = useShowMore(rows);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="This month" value={rs(thisMonth.reduce((s, p) => s + p.total, 0))} hint={`${thisMonth.length} invoice(s)`} />
        <StatTile
          label="Scooters in this month"
          value={thisMonth.reduce((s, p) => s + p.lines.filter((l) => l.kind === 'model').reduce((x, l) => x + l.qty, 0), 0)}
        />
        <StatTile label="Shown below" value={rs(total)} hint={`${posted.length} invoice(s), ${scooters} scooter(s)`} />
        <StatTile label="Owed to suppliers" value={rs(payable)} tone={payable > 0 ? 'bad' : undefined} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1 md:max-w-xs">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" placeholder="Invoice no., supplier, chassis" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Select value={supplierId} onValueChange={setSupplierId}>
          <SelectTrigger className="w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY}>All suppliers</SelectItem>
            {suppliers.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {s.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input type="date" className="w-40" value={from} onChange={(e) => setFrom(e.target.value)} title="From" />
        <span className="text-sm text-muted-foreground">to</span>
        <Input type="date" className="w-40" value={to} onChange={(e) => setTo(e.target.value)} title="To" />
        {(from || to) && (
          <Button variant="ghost" size="sm" onClick={() => { setFrom(''); setTo(''); }}>
            <X className="h-4 w-4" />
          </Button>
        )}
        <Button variant={showCancelled ? 'default' : 'outline'} size="sm" onClick={() => setShowCancelled(!showCancelled)}>
          Show cancelled
        </Button>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon={<Package className="h-10 w-10" />}
          title="No purchase invoices"
          text="Every scooter enters stock on a supplier invoice, so it traces back to a supplier, a cost and a date."
          action={
            <Button onClick={() => navigate('/purchases/new')}>
              <Plus className="mr-1.5 h-4 w-4" /> New stock-in
            </Button>
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>No.</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Supplier</TableHead>
                <TableHead>Supplier inv.</TableHead>
                <TableHead className="text-right">Scooters</TableHead>
                <TableHead className="text-right">Parts qty</TableHead>
                <TableHead className="text-right">Extra costs</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((p) => (
                <TableRow key={p.id} className={cn('cursor-pointer', p.status === 'cancelled' && 'text-muted-foreground')} onClick={() => navigate(`/purchases/${p.id}`)}>
                  <TableCell className="font-mono text-xs">{p.number}</TableCell>
                  <TableCell>{fmtDate(p.date)}</TableCell>
                  <TableCell className="font-medium">{derived.supplierById.get(p.supplierId)?.name || '-'}</TableCell>
                  <TableCell>{p.supplierInvoiceNo || '-'}</TableCell>
                  <TableCell className="text-right tabular-nums">{p.lines.filter((l) => l.kind === 'model').reduce((s, l) => s + l.qty, 0)}</TableCell>
                  <TableCell className="text-right tabular-nums">{p.lines.filter((l) => l.kind === 'part').reduce((s, l) => s + l.qty, 0)}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {p.extraCostTotal ? rs(p.extraCostTotal) : '-'}
                    {p.extraCostTotal > 0 && p.extraCostsPaidTo === 'separately' && <span className="block text-[11px] text-muted-foreground">paid separately</span>}
                  </TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">{rs(p.total)}</TableCell>
                  <TableCell>
                    {p.status === 'cancelled' ? (
                      <Badge variant="outline" className="text-muted-foreground line-through">
                        Cancelled
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="border-success/40 text-success">
                        Posted
                      </Badge>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell colSpan={4} className="font-semibold">
                  Total (posted)
                </TableCell>
                <TableCell className="text-right font-semibold tabular-nums">{scooters}</TableCell>
                <TableCell />
                <TableCell />
                <TableCell className="text-right font-semibold tabular-nums">{rs(total)}</TableCell>
                <TableCell />
              </TableRow>
            </TableFooter>
          </Table>
          {more}
        </div>
      )}
    </div>
  );
}

function ReturnsTab() {
  const { data, derived } = useShowroom();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const rows = data.purchase_returns.filter((r) => !r.isDeleted).sort((a, b) => b.date.localeCompare(a.date) || b.number.localeCompare(a.number));

  const { visible, more } = useShowMore(rows);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">Send a scooter back by its chassis number: it leaves stock and the supplier balance drops.</p>
        <Button onClick={() => setOpen(true)}>
          <Undo2 className="mr-1.5 h-4 w-4" /> New purchase return
        </Button>
      </div>
      {rows.length === 0 ? (
        <EmptyState icon={<Undo2 className="h-10 w-10" />} title="No purchase returns" />
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>No.</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Supplier</TableHead>
                <TableHead>Scooters</TableHead>
                <TableHead>Parts</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead>By</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-mono text-xs">{r.number}</TableCell>
                  <TableCell>{fmtDate(r.date)}</TableCell>
                  <TableCell className="font-medium">{derived.supplierById.get(r.supplierId)?.name || '-'}</TableCell>
                  <TableCell>
                    <div className="flex flex-col gap-0.5">
                      {r.unitIds.map((id) => {
                        const u = derived.unitById.get(id) || data.units.find((x) => x.id === id);
                        return (
                          <button key={id} type="button" className="text-left font-mono text-xs text-primary hover:underline" onClick={() => navigate(`/stock/units/${id}`)}>
                            {u?.chassisNo || id}
                          </button>
                        );
                      })}
                      {!r.unitIds.length && '-'}
                    </div>
                  </TableCell>
                  <TableCell className="text-xs">
                    {r.partLines.map((pl) => `${derived.partById.get(pl.partId)?.name || 'Part'} ×${pl.qty}`).join(', ') || '-'}
                  </TableCell>
                  <TableCell className="max-w-[220px] truncate">{r.reason || '-'}</TableCell>
                  <TableCell>{r.userName}</TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">{rs(r.amount)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {more}
        </div>
      )}
      <PurchaseReturnDialog open={open} onOpenChange={setOpen} />
    </div>
  );
}

function PurchaseReturnDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { data, derived, createPurchaseReturn } = useShowroom();
  const [supplierId, setSupplierId] = useState('');
  const [units, setUnits] = useState<ScooterUnit[]>([]);
  const [parts, setParts] = useState<PurchaseReturnPartLine[]>([]);
  const [amount, setAmount] = useState<number | null>(null);
  const [reason, setReason] = useState('');
  const [date, setDate] = useState(todayStr());
  const [busy, setBusy] = useState(false);
  const [lastOpen, setLastOpen] = useState(false);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) {
      setSupplierId('');
      setUnits([]);
      setParts([]);
      setAmount(null);
      setReason('');
      setDate(todayStr());
    }
  }

  const suppliers = data.suppliers.filter((s) => !s.isDeleted).sort((a, b) => a.name.localeCompare(b.name));
  const partsList = data.parts.filter((p) => !p.isDeleted).sort((a, b) => a.name.localeCompare(b.name));
  const supplierUnitIds = data.units.filter((u) => !u.isDeleted && u.supplierId !== supplierId).map((u) => u.id);
  const defaultAmount = round2(units.reduce((s, u) => s + u.purchaseCost, 0) + parts.reduce((s, p) => s + p.qty * p.unitCost, 0));
  const finalAmount = amount ?? defaultAmount;

  const submit = async () => {
    setBusy(true);
    try {
      const r = await createPurchaseReturn({
        supplierId,
        date,
        unitIds: units.map((u) => u.id),
        partLines: parts.filter((p) => p.partId && p.qty > 0),
        amount: finalAmount,
        reason,
      });
      toast.success(`Purchase return ${r.number} saved`);
      onOpenChange(false);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Purchase return</DialogTitle>
          <DialogDescription>Scooters must be in stock. The amount is taken off what you owe the supplier.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Supplier" required>
            <Select
              value={supplierId}
              onValueChange={(v) => {
                setSupplierId(v);
                setUnits([]);
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="Choose supplier" />
              </SelectTrigger>
              <SelectContent>
                {suppliers.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Date">
            <Input type="date" value={date} max={todayStr()} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>

        {supplierId && (
          <div className="space-y-2">
            <p className="text-sm font-medium">Scooters</p>
            <UnitScanInput
              statuses={['in_stock']}
              excludeIds={[...units.map((u) => u.id), ...supplierUnitIds]}
              placeholder="Scan or type chassis number (this supplier's scooters in stock)"
              onSelect={(u) => setUnits((list) => [...list, u])}
            />
            {units.map((u) => {
              const m = derived.modelById.get(u.modelId);
              return (
                <div key={u.id} className="flex items-center justify-between rounded-lg border p-2 text-sm">
                  <div>
                    <div className="font-medium">
                      {m ? `${m.brand} ${m.name}` : 'Scooter'} · {u.color}
                    </div>
                    <div className="font-mono text-xs text-muted-foreground">
                      CH {u.chassisNo} · MT {u.motorNo}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="tabular-nums">{rs(u.purchaseCost)}</span>
                    <Button variant="ghost" size="icon" onClick={() => setUnits((list) => list.filter((x) => x.id !== u.id))}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              );
            })}

            <div className="flex items-center justify-between pt-2">
              <p className="text-sm font-medium">Parts</p>
              <Button variant="outline" size="sm" onClick={() => setParts((p) => [...p, { partId: '', qty: 1, unitCost: 0 }])}>
                <Plus className="mr-1 h-3.5 w-3.5" /> Add part
              </Button>
            </div>
            {parts.map((pl, i) => (
              <div key={i} className="grid grid-cols-[1fr_80px_110px_36px] items-center gap-2">
                <Select
                  value={pl.partId}
                  onValueChange={(v) => setParts((list) => list.map((x, idx) => (idx === i ? { ...x, partId: v, unitCost: derived.partById.get(v)?.unitCost || 0 } : x)))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Part" />
                  </SelectTrigger>
                  <SelectContent>
                    {partsList.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name} ({derived.partQty.get(p.id) || 0} in stock)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <NumberInput value={pl.qty} onChange={(n) => setParts((list) => list.map((x, idx) => (idx === i ? { ...x, qty: n } : x)))} min={1} />
                <NumberInput value={pl.unitCost} onChange={(n) => setParts((list) => list.map((x, idx) => (idx === i ? { ...x, unitCost: n } : x)))} min={0} />
                <Button variant="ghost" size="icon" onClick={() => setParts((list) => list.filter((_, idx) => idx !== i))}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}

            <div className="grid gap-3 pt-2 sm:grid-cols-2">
              <Field label="Amount off supplier balance (Rs)" hint={amount !== null && amount !== defaultAmount ? `Cost of items: ${rs(defaultAmount)}` : 'Defaults to the cost of the items'}>
                <NumberInput value={finalAmount} onChange={(n) => setAmount(n)} min={0} />
              </Field>
              <Field label="Reason">
                <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Defective battery" />
              </Field>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={busy || !supplierId || (!units.length && !parts.some((p) => p.partId))}>
            Save return {finalAmount ? rs(finalAmount) : ''}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
