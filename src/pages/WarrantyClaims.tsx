import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ArrowRight, CheckCircle2, Pencil, Plus, Printer, ShieldCheck, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { ClaimStatusBadge, EmptyState, Field, Page, PageHeader, StatTile } from '@/components/showroom/common';
import { ConfirmDialog } from '@/components/showroom/settings/ConfirmDialog';
import { usePrintCtx } from '@/components/showroom/printing';
import { useAuth } from '@/contexts/useAuth';
import { useShowroom } from '@/contexts/useShowroom';
import { fmtDate, todayStr } from '@/lib/showroom/format';
import { printWarrantyClaim } from '@/lib/showroom/print';
import { daysBetween } from '@/lib/showroom/reports';
import { CLAIM_NEXT, CLAIM_STATUS_LABEL, WHOLE_SCOOTER, claimCoverage, deliveredSaleOf, partCoverage } from '@/lib/showroom/warranty';
import { cn } from '@/lib/utils';
import type { WarrantyClaim, WarrantyClaimStatus, WarrantyResolution } from '@/types/showroom';

const STATUSES: WarrantyClaimStatus[] = ['received', 'with_supplier', 'resolved', 'rejected', 'closed'];
const OTHER = '__other__';
const NONE = '__none__';

export default function WarrantyClaims() {
  const { data, derived, updateWarrantyClaim, deleteWarrantyClaim } = useShowroom();
  const { can } = useAuth();
  const print = usePrintCtx();
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState<'open' | 'all'>('open');
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  const [presetUnit, setPresetUnit] = useState<string | undefined>();
  const [editing, setEditing] = useState<WarrantyClaim | null>(null);
  const [deleting, setDeleting] = useState<WarrantyClaim | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Coming from a scooter's page: /warranty?unit=<id> opens the new-claim form for it.
  const unitParam = params.get('unit');
  useEffect(() => {
    if (!unitParam) return;
    setPresetUnit(unitParam);
    setCreating(true);
    setParams({}, { replace: true });
  }, [unitParam, setParams]);

  const rows = useMemo(
    () =>
      data.warranty_claims
        .filter((c) => !c.isDeleted)
        .map((c) => {
          const unit = c.unitId ? derived.unitById.get(c.unitId) : undefined;
          return { c, unit, model: derived.modelById.get(unit?.modelId || ''), customer: derived.customerById.get(c.customerId), sale: derived.saleById.get(c.saleId) };
        })
        .sort((a, b) => b.c.date.localeCompare(a.c.date) || b.c.number.localeCompare(a.c.number)),
    [data.warranty_claims, derived]
  );

  const counts = useMemo(() => {
    const n: Record<WarrantyClaimStatus, number> = { received: 0, with_supplier: 0, resolved: 0, rejected: 0, closed: 0 };
    for (const r of rows) n[r.c.status]++;
    return n;
  }, [rows]);

  const shown = rows.filter((r) => {
    if (view === 'open' && r.c.status === 'closed') return false;
    const t = q.trim().toLowerCase();
    if (!t) return true;
    return [r.c.number, r.c.part, r.c.issue, r.customer?.name, r.customer?.phone, r.unit?.chassisNo, r.unit?.motorNo, r.sale?.number]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(t));
  });

  const advance = async (c: WarrantyClaim) => {
    const step = CLAIM_NEXT[c.status];
    if (!step) return;
    // Resolving needs the outcome, so it goes through the form.
    if (step.status === 'resolved') {
      setEditing({ ...c, status: 'resolved' });
      return;
    }
    setBusyId(c.id);
    try {
      await updateWarrantyClaim(c.id, { status: step.status });
      toast.success(`${c.number}: ${CLAIM_STATUS_LABEL[step.status]}`);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Page>
      <PageHeader
        title="Warranty claims"
        icon={<ShieldCheck className="h-5 w-5" />}
        actions={
          can.warrantyClaims && (
            <Button
              onClick={() => {
                setPresetUnit(undefined);
                setCreating(true);
              }}
            >
              <Plus className="mr-1.5 h-4 w-4" /> New claim
            </Button>
          )
        }
      />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Received" value={counts.received} tone={counts.received ? 'warn' : undefined} />
        <StatTile label="With supplier" value={counts.with_supplier} />
        <StatTile label="Ready to hand back" value={counts.resolved + counts.rejected} tone={counts.resolved + counts.rejected ? 'warn' : undefined} />
        <StatTile label="Closed" value={counts.closed} />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <ToggleGroup type="single" value={view} onValueChange={(v) => v && setView(v as 'open' | 'all')} variant="outline" size="sm">
          <ToggleGroupItem value="open">Open</ToggleGroupItem>
          <ToggleGroupItem value="all">All</ToggleGroupItem>
        </ToggleGroup>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Claim, customer, chassis, motor or part" className="max-w-sm" />
        <span className="ml-auto text-sm text-muted-foreground">{shown.length} shown</span>
      </div>

      {shown.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck className="h-8 w-8" />}
          title={view === 'open' ? 'No open warranty claims' : 'No warranty claims yet'}
          text="When a customer brings a scooter back with a faulty part, register a claim here and follow it until it is handed back."
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Claim</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead>Scooter</TableHead>
                <TableHead>Part / problem</TableHead>
                <TableHead>Warranty</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Days</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map(({ c, unit, model, customer, sale }) => {
                const age = daysBetween(c.date, c.closedDate || todayStr());
                const next = CLAIM_NEXT[c.status];
                return (
                  <TableRow key={c.id}>
                    <TableCell>
                      <div className="font-mono text-xs font-medium">{c.number}</div>
                      <div className="text-xs text-muted-foreground">{fmtDate(c.date)}</div>
                    </TableCell>
                    <TableCell>
                      {customer ? (
                        <Link to={`/customers/${customer.id}`} className="font-medium hover:underline">
                          {customer.name}
                        </Link>
                      ) : (
                        '-'
                      )}
                      <div className="text-xs text-muted-foreground">{customer?.phone}</div>
                    </TableCell>
                    <TableCell className="text-xs">
                      {c.partId ? (
                        <>
                          Spare part{c.qty && c.qty > 1 ? ` x${c.qty}` : ''}
                          {sale && (
                            <div className="font-mono text-muted-foreground">
                              <Link to={`/sales/${sale.id}`} className="hover:underline">
                                {sale.number}
                              </Link>
                            </div>
                          )}
                        </>
                      ) : (
                        model ? `${model.brand} ${model.name}` : '-'
                      )}
                      {unit && (
                        <div className="font-mono text-muted-foreground">
                          <Link to={`/stock/units/${unit.id}`} className="hover:underline">
                            {unit.chassisNo}
                          </Link>
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="max-w-[260px] text-xs">
                      <div className="font-medium">{c.part}</div>
                      <div className="truncate text-muted-foreground" title={c.issue}>
                        {c.issue}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs">
                      {c.inWarranty ? (
                        <span className="inline-flex items-center gap-1 text-success">
                          <CheckCircle2 className="h-3.5 w-3.5" /> In warranty
                        </span>
                      ) : (
                        <span className={cn('inline-flex items-center gap-1', c.accepted ? 'text-warning' : 'text-destructive')} title={c.coverageNote}>
                          <AlertTriangle className="h-3.5 w-3.5" /> {c.accepted ? 'Goodwill' : 'Not covered'}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <ClaimStatusBadge status={c.status} />
                      {c.resolution && <div className="mt-0.5 text-xs capitalize text-muted-foreground">{c.resolution}</div>}
                    </TableCell>
                    <TableCell className={cn('text-right tabular-nums', c.status !== 'closed' && age > 30 && 'text-destructive')}>{age}</TableCell>
                    <TableCell className="whitespace-nowrap text-right">
                      {next && can.warrantyClaims && (
                        <Button size="sm" variant="outline" className="mr-1" disabled={busyId === c.id} onClick={() => void advance(c)}>
                          {next.label} <ArrowRight className="ml-1 h-3.5 w-3.5" />
                        </Button>
                      )}
                      <Button variant="ghost" size="icon" title="Print claim slip" onClick={() => printWarrantyClaim(print.ctx, c)}>
                        <Printer className="h-4 w-4" />
                      </Button>
                      {can.warrantyClaims && (
                        <Button variant="ghost" size="icon" title="Edit" onClick={() => setEditing(c)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                      )}
                      {can.deleteMasterData && (
                        <Button variant="ghost" size="icon" title="Delete" onClick={() => setDeleting(c)}>
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      <NewClaimDialog open={creating} presetUnitId={presetUnit} onOpenChange={setCreating} />
      <ClaimDialog claim={editing} onOpenChange={(o) => !o && setEditing(null)} />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete claim ${deleting?.number || ''}?`}
        description="The claim is removed from the list. This is recorded in the activity log."
        confirmText="Delete"
        destructive
        onConfirm={async () => {
          if (!deleting) return;
          try {
            await deleteWarrantyClaim(deleting.id);
            toast.success('Claim deleted');
          } catch (err) {
            toast.error((err as Error).message);
          }
        }}
      />
    </Page>
  );
}

// ------------------------------------------------------------------
// New claim
// ------------------------------------------------------------------

function NewClaimDialog({ open, presetUnitId, onOpenChange }: { open: boolean; presetUnitId?: string; onOpenChange: (o: boolean) => void }) {
  const { data, derived, createWarrantyClaim } = useShowroom();
  const [kind, setKind] = useState<'unit' | 'part'>('unit');
  const [search, setSearch] = useState('');
  const [unitId, setUnitId] = useState('');
  const [pick, setPick] = useState<{ saleId: string; partId: string } | null>(null);
  const [qty, setQty] = useState('1');
  const [partChoice, setPartChoice] = useState('');
  const [otherPart, setOtherPart] = useState('');
  const [issue, setIssue] = useState('');
  const [date, setDate] = useState(todayStr());
  const [km, setKm] = useState('');
  const [goodwill, setGoodwill] = useState(false);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [wasOpen, setWasOpen] = useState(false);

  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setKind('unit');
      setSearch('');
      setUnitId(presetUnitId || '');
      setPick(null);
      setQty('1');
      setPartChoice('');
      setOtherPart('');
      setIssue('');
      setDate(todayStr());
      setKm('');
      setGoodwill(false);
      setNotes('');
    }
  }

  const switchKind = (k: 'unit' | 'part') => {
    setKind(k);
    setSearch('');
    setUnitId('');
    setPick(null);
    setPartChoice('');
    setGoodwill(false);
  };

  const unitMatches = useMemo(() => {
    const t = search.trim().toLowerCase();
    if (kind !== 'unit' || !t) return [];
    return data.units
      .filter((u) => !u.isDeleted && deliveredSaleOf(u, derived))
      .filter((u) => [u.chassisNo, u.motorNo, ...u.batterySerials].some((v) => v && v.toLowerCase().includes(t)))
      .slice(0, 6);
  }, [kind, search, data.units, derived]);

  // Spare parts sold over the counter: search by sale number, customer, part name or barcode.
  const partMatches = useMemo(() => {
    const t = search.trim().toLowerCase();
    if (kind !== 'part' || !t) return [];
    const out: Array<{ saleId: string; partId: string; number: string; customer: string; part: string; qty: number; date: string }> = [];
    for (const s of data.sales) {
      if (s.isDeleted || (s.status !== 'open' && s.status !== 'paid')) continue;
      const customer = derived.customerById.get(s.customerId);
      for (const l of s.lines) {
        if ((l.kind !== 'part' && l.kind !== 'free') || !l.partId) continue;
        const p = derived.partById.get(l.partId);
        if (!p) continue;
        const hay = [s.number, customer?.name, customer?.phone, p.name, p.sku, p.barcode].filter(Boolean).join(' ').toLowerCase();
        if (hay.includes(t)) out.push({ saleId: s.id, partId: p.id, number: s.number, customer: customer?.name || '-', part: p.name, qty: l.qty, date: s.date });
      }
    }
    return out.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
  }, [kind, search, data.sales, derived]);

  const unit = kind === 'unit' && unitId ? derived.unitById.get(unitId) : undefined;
  const model = unit ? derived.modelById.get(unit.modelId) : undefined;
  const pickedSale = kind === 'part' && pick ? derived.saleById.get(pick.saleId) : undefined;
  const pickedPart = kind === 'part' && pick ? derived.partById.get(pick.partId) : undefined;
  const sale = kind === 'unit' ? (unit ? deliveredSaleOf(unit, derived) : undefined) : pickedSale;
  const customer = sale ? derived.customerById.get(sale.customerId) : undefined;
  const maxQty = pickedSale && pickedPart ? pickedSale.lines.find((l) => l.partId === pickedPart.id && (l.kind === 'part' || l.kind === 'free'))?.qty || 1 : 1;
  const part = kind === 'part' ? pickedPart?.name || '' : partChoice === OTHER ? otherPart.trim() : partChoice;
  const kmNum = km.trim() === '' ? undefined : Number(km);
  const cov =
    kind === 'part'
      ? pick && pickedPart
        ? partCoverage(derived, pick.partId, pick.saleId, date)
        : undefined
      : unit && part
        ? claimCoverage(derived, unit, part, date, kmNum)
        : undefined;
  const target = kind === 'part' ? !!pick && !!sale : !!unit && !!sale;

  const submit = async () => {
    setBusy(true);
    try {
      const claim = await createWarrantyClaim({
        ...(kind === 'part' ? { partId: pick?.partId, saleId: pick?.saleId, qty: Number(qty) || 1 } : { unitId }),
        part,
        issue,
        date,
        odometerKm: kind === 'unit' ? kmNum : undefined,
        accepted: cov && !cov.inWarranty ? goodwill : undefined,
        notes,
      });
      toast.success(`Warranty claim ${claim.number} registered`);
      onOpenChange(false);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>New warranty claim</DialogTitle>
          <DialogDescription>For a scooter (or a part of it, like the battery) or for a spare part sold over the counter.</DialogDescription>
        </DialogHeader>
        <ToggleGroup type="single" value={kind} onValueChange={(v) => v && switchKind(v as 'unit' | 'part')} variant="outline" size="sm" className="justify-start">
          <ToggleGroupItem value="unit">Scooter / its parts</ToggleGroupItem>
          <ToggleGroupItem value="part">Spare part / accessory</ToggleGroupItem>
        </ToggleGroup>
        <div className="grid gap-3 sm:grid-cols-2">
          {!target ? (
            kind === 'unit' ? (
              <Field label="Chassis / motor / battery number" className="sm:col-span-2" hint="Only scooters delivered to a customer can be claimed.">
                <Input autoFocus value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Type or scan" />
                {search.trim() && unitMatches.length === 0 && <p className="mt-1 text-xs text-muted-foreground">No delivered scooter matches.</p>}
                {unitMatches.map((u) => {
                  const m = derived.modelById.get(u.modelId);
                  const s = deliveredSaleOf(u, derived);
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => setUnitId(u.id)}
                      className="mt-1 flex w-full items-center justify-between rounded-md border px-3 py-2 text-left text-sm hover:bg-muted"
                    >
                      <span>
                        <span className="font-medium">{m ? `${m.brand} ${m.name}` : 'Scooter'}</span>
                        <span className="ml-2 font-mono text-xs text-muted-foreground">{u.chassisNo}</span>
                      </span>
                      <span className="text-xs text-muted-foreground">{derived.customerById.get(s?.customerId || '')?.name}</span>
                    </button>
                  );
                })}
              </Field>
            ) : (
              <Field label="Sale, customer, part name or barcode" className="sm:col-span-2" hint="Finds the part on the sale it was sold on.">
                <Input autoFocus value={search} onChange={(e) => setSearch(e.target.value)} placeholder="e.g. S-00012, Ali, charger" />
                {search.trim() && partMatches.length === 0 && <p className="mt-1 text-xs text-muted-foreground">No sold spare part matches.</p>}
                {partMatches.map((m) => (
                  <button
                    key={`${m.saleId}:${m.partId}`}
                    type="button"
                    onClick={() => {
                      setPick({ saleId: m.saleId, partId: m.partId });
                      setQty('1');
                    }}
                    className="mt-1 flex w-full items-center justify-between rounded-md border px-3 py-2 text-left text-sm hover:bg-muted"
                  >
                    <span>
                      <span className="font-medium">{m.part}</span>
                      <span className="ml-2 font-mono text-xs text-muted-foreground">{m.number}</span>
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {m.customer} · {fmtDate(m.date)}
                    </span>
                  </button>
                ))}
              </Field>
            )
          ) : (
            <div className="flex items-center justify-between rounded-md border bg-muted/40 px-3 py-2 text-sm sm:col-span-2">
              <div>
                {kind === 'unit' ? (
                  <>
                    <div className="font-medium">{model ? `${model.brand} ${model.name}` : 'Scooter'}</div>
                    <div className="font-mono text-xs text-muted-foreground">
                      {unit?.chassisNo} · {unit?.motorNo}
                    </div>
                  </>
                ) : (
                  <div className="font-medium">{pickedPart?.name}</div>
                )}
                <div className="text-xs text-muted-foreground">
                  {customer ? `${customer.name}${customer.phone ? ` · ${customer.phone}` : ''} · ` : ''}sale {sale?.number}
                </div>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setUnitId('');
                  setPick(null);
                  setPartChoice('');
                }}
              >
                Change
              </Button>
            </div>
          )}

          {target && (
            <>
              {kind === 'unit' ? (
                <>
                  <Field label="Part" required>
                    <Select value={partChoice} onValueChange={setPartChoice}>
                      <SelectTrigger>
                        <SelectValue placeholder="Choose part" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={WHOLE_SCOOTER}>{WHOLE_SCOOTER}</SelectItem>
                        {(model?.warranty || []).map((w) => (
                          <SelectItem key={w.part} value={w.part}>
                            {w.part}
                          </SelectItem>
                        ))}
                        <SelectItem value={OTHER}>Other part</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                  {partChoice === OTHER ? (
                    <Field label="Part name" required>
                      <Input value={otherPart} onChange={(e) => setOtherPart(e.target.value)} placeholder="e.g. Display" />
                    </Field>
                  ) : (
                    <Field label="Odometer (km)">
                      <Input type="number" min={0} value={km} onChange={(e) => setKm(e.target.value)} />
                    </Field>
                  )}
                </>
              ) : (
                <Field label={`Quantity claimed (sold: ${maxQty})`}>
                  <Input type="number" min={1} max={maxQty} value={qty} onChange={(e) => setQty(e.target.value)} />
                </Field>
              )}
              <Field label="Problem" required className="sm:col-span-2">
                <Textarea value={issue} onChange={(e) => setIssue(e.target.value)} rows={3} placeholder="What the customer reports" />
              </Field>
              <Field label="Received on">
                <Input type="date" max={todayStr()} value={date} onChange={(e) => setDate(e.target.value)} />
              </Field>
              {kind === 'unit' && partChoice === OTHER && (
                <Field label="Odometer (km)">
                  <Input type="number" min={0} value={km} onChange={(e) => setKm(e.target.value)} />
                </Field>
              )}
              {cov && (
                <div
                  className={cn(
                    'flex items-start gap-2 rounded-md border px-3 py-2 text-sm sm:col-span-2',
                    cov.inWarranty ? 'border-success/30 bg-success/10 text-success' : 'border-destructive/30 bg-destructive/10 text-destructive'
                  )}
                >
                  {cov.inWarranty ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}
                  <div>
                    <div className="font-medium">{cov.inWarranty ? 'Inside warranty' : 'Outside warranty'}</div>
                    <div className="text-xs">{cov.note}</div>
                    {!cov.inWarranty && (
                      <label className="mt-2 flex items-center gap-2 text-xs text-foreground">
                        <input type="checkbox" checked={goodwill} onChange={(e) => setGoodwill(e.target.checked)} />
                        Accept anyway as goodwill
                      </label>
                    )}
                  </div>
                </div>
              )}
              <Field label="Notes" className="sm:col-span-2">
                <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Scratches, accessories left with the item ..." />
              </Field>
            </>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={busy || !target || !part || !issue.trim()}>
            Register claim
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ------------------------------------------------------------------
// Edit / move a claim
// ------------------------------------------------------------------

function ClaimDialog({ claim, onOpenChange }: { claim: WarrantyClaim | null; onOpenChange: (o: boolean) => void }) {
  const { data, derived, updateWarrantyClaim } = useShowroom();
  const [form, setForm] = useState<Partial<WarrantyClaim>>({});
  const [busy, setBusy] = useState(false);
  const [lastKey, setLastKey] = useState<string | null>(null);
  const key = claim ? `${claim.id}:${claim.status}:${claim.updatedAt}` : null;
  if (key !== lastKey) {
    setLastKey(key);
    if (claim) setForm({ ...claim });
  }
  const set = (patch: Partial<WarrantyClaim>) => setForm((f) => ({ ...f, ...patch }));
  const unit = claim?.unitId ? derived.unitById.get(claim.unitId) : undefined;
  const suppliers = data.suppliers.filter((s) => !s.isDeleted);
  const status = form.status;
  const isReplace = form.resolution === 'replaced';
  const serialPart = !!claim?.unitId && /battery|controller|charger/i.test(form.part || '');

  const submit = async () => {
    if (!claim) return;
    setBusy(true);
    try {
      await updateWarrantyClaim(claim.id, {
        issue: form.issue,
        accepted: form.accepted,
        status: form.status,
        supplierId: form.supplierId || undefined,
        supplierRef: form.supplierRef?.trim() || undefined,
        sentToSupplierDate: form.sentToSupplierDate || undefined,
        resolution: form.status === 'rejected' ? undefined : form.resolution,
        resolutionNotes: form.resolutionNotes?.trim() || undefined,
        oldSerial: form.oldSerial?.trim() || undefined,
        newSerial: form.newSerial?.trim() || undefined,
        resolvedDate: form.resolvedDate || undefined,
        closedDate: form.closedDate || undefined,
        notes: form.notes?.trim() || undefined,
      });
      toast.success('Claim updated');
      onOpenChange(false);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={!!claim} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            Claim {claim?.number} · {claim?.part}
          </DialogTitle>
          <DialogDescription>
            {unit ? `${unit.chassisNo} · ` : ''}
            {claim?.coverageNote}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Status" className="sm:col-span-2">
            <Select value={form.status} onValueChange={(v) => set({ status: v as WarrantyClaimStatus })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {CLAIM_STATUS_LABEL[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Problem" className="sm:col-span-2">
            <Textarea value={form.issue || ''} onChange={(e) => set({ issue: e.target.value })} rows={2} />
          </Field>
          {claim && !claim.inWarranty && (
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input type="checkbox" checked={!!form.accepted} onChange={(e) => set({ accepted: e.target.checked })} />
              Accept this out-of-warranty claim as goodwill
            </label>
          )}

          <Field label="Supplier (claimed from)">
            <Select value={form.supplierId || NONE} onValueChange={(v) => set({ supplierId: v === NONE ? undefined : v })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>None</SelectItem>
                {suppliers.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Supplier's claim / ref. no.">
            <Input value={form.supplierRef || ''} onChange={(e) => set({ supplierRef: e.target.value })} />
          </Field>
          <Field label="Sent to supplier on">
            <Input type="date" value={form.sentToSupplierDate || ''} onChange={(e) => set({ sentToSupplierDate: e.target.value })} />
          </Field>

          {(status === 'resolved' || status === 'closed' || status === 'rejected') && (
            <>
              {status !== 'rejected' && (
                <Field label="Outcome">
                  <Select value={form.resolution || ''} onValueChange={(v) => set({ resolution: v as WarrantyResolution })}>
                    <SelectTrigger>
                      <SelectValue placeholder="Repaired or replaced" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="repaired">Repaired</SelectItem>
                      <SelectItem value="replaced">Replaced</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              )}
              <Field label="Resolved / rejected on">
                <Input type="date" value={form.resolvedDate || ''} onChange={(e) => set({ resolvedDate: e.target.value })} />
              </Field>
              {status !== 'rejected' && isReplace && (
                <>
                  <Field label="Old part serial" hint={serialPart ? 'Leave empty to add the new serial next to the existing ones.' : undefined}>
                    <Input value={form.oldSerial || ''} onChange={(e) => set({ oldSerial: e.target.value })} />
                  </Field>
                  <Field label="New part serial" required={serialPart} hint={serialPart ? "Saved on the scooter's record when the claim is resolved." : undefined}>
                    <Input value={form.newSerial || ''} onChange={(e) => set({ newSerial: e.target.value })} />
                  </Field>
                </>
              )}
              <Field label={status === 'rejected' ? 'Reason for rejecting' : 'Work done'} required={status === 'rejected'} className="sm:col-span-2">
                <Textarea value={form.resolutionNotes || ''} onChange={(e) => set({ resolutionNotes: e.target.value })} rows={2} />
              </Field>
            </>
          )}
          {status === 'closed' && (
            <Field label="Handed back on">
              <Input type="date" value={form.closedDate || ''} onChange={(e) => set({ closedDate: e.target.value })} />
            </Field>
          )}
          <Field label="Notes" className="sm:col-span-2">
            <Textarea value={form.notes || ''} onChange={(e) => set({ notes: e.target.value })} rows={2} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={busy}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
