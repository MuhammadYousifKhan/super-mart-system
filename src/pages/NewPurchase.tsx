import { useMemo, useRef, useState, type ClipboardEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Bike, Download, Eye, FileSpreadsheet, Package, Plus, Printer, QrCode, Trash2, Wrench } from 'lucide-react';
import { toast } from 'sonner';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useShowroom } from '@/contexts/useShowroom';
import { Field, NumberInput, Page, PageHeader } from '@/components/showroom/common';
import { PaymentSplitsEditor, defaultSplit } from '@/components/showroom/PaymentSplitsEditor';
import { usePrintCtx } from '@/components/showroom/printing';
import { ModelFormDialog } from '@/components/showroom/stock/ModelFormDialog';
import { PartFormDialog } from '@/components/showroom/stock/PartDialogs';
import { QrStickerDialog } from '@/components/showroom/stock/QrStickerDialog';
import { SupplierQuickDialog } from '@/components/showroom/stock/SupplierQuickDialog';
import {
  blankRow,
  downloadStockInTemplate,
  gridColumns,
  importStockInFile,
  isBlankRow,
  rowKey,
  setCell,
  type UnitRowInput,
} from '@/components/showroom/stock/stockInImport';
import { normSerial, round2, rs, todayStr } from '@/lib/showroom/format';
import { printPurchaseInvoice } from '@/lib/showroom/print';
import { cn } from '@/lib/utils';
import type { ExtraCost, PaymentSplit, PurchaseInvoice, ScooterModel, ScooterUnit } from '@/types/showroom';

type ModelLine = { key: string; kind: 'model'; modelId: string; unitCost: number; rows: UnitRowInput[] };
type PartLine = { key: string; kind: 'part'; partId: string; qty: number; unitCost: number };
type Line = ModelLine | PartLine;

export default function NewPurchase() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { data, derived, accounts, settings, createPurchase, validatePurchase, fresh } = useShowroom();
  const { ctx } = usePrintCtx();

  const [supplierId, setSupplierId] = useState(params.get('supplier') || '');
  const [supplierInvoiceNo, setSupplierInvoiceNo] = useState('');
  const [date, setDate] = useState(todayStr());
  const [paymentTerms, setPaymentTerms] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [extraCosts, setExtraCosts] = useState<ExtraCost[]>([]);
  const [spread, setSpread] = useState<'value' | 'equal'>('value');
  const [paidTo, setPaidTo] = useState<'supplier' | 'separately'>('supplier');
  const [extraAccountId, setExtraAccountId] = useState('');
  const [payNow, setPayNow] = useState(false);
  const [splits, setSplits] = useState<PaymentSplit[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [importErrors, setImportErrors] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<PurchaseInvoice | null>(null);
  const [stickers, setStickers] = useState<ScooterUnit[] | null>(null);
  const [addingSupplier, setAddingSupplier] = useState(false);
  const [addingModel, setAddingModel] = useState<string | null>(null);
  const [addingPart, setAddingPart] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const suppliers = data.suppliers.filter((s) => !s.isDeleted && s.isActive !== false).sort((a, b) => a.name.localeCompare(b.name));
  const models = data.models.filter((m) => !m.isDeleted && m.isActive !== false).sort((a, b) => `${a.brand} ${a.name}`.localeCompare(`${b.brand} ${b.name}`));
  const parts = data.parts.filter((p) => !p.isDeleted && p.isActive !== false).sort((a, b) => a.name.localeCompare(b.name));

  const modelLines = lines.filter((l): l is ModelLine => l.kind === 'model');
  const subtotal = round2(lines.reduce((t, l) => t + (l.kind === 'model' ? l.rows.length : l.qty) * (l.unitCost || 0), 0));
  const extraTotal = round2(extraCosts.reduce((t, x) => t + (Number(x.amount) || 0), 0));
  const invoiceTotal = round2(subtotal + (paidTo === 'supplier' ? extraTotal : 0));
  const scooterCount = modelLines.reduce((t, l) => t + l.rows.length, 0);
  const partQty = lines.reduce((t, l) => t + (l.kind === 'part' ? l.qty : 0), 0);

  // Each scooter's share of the extra costs (same method as the save).
  const shares = useMemo(() => {
    const costs: Array<{ key: string; cost: number }> = [];
    for (const l of modelLines) for (const r of l.rows) costs.push({ key: r.key, cost: l.unitCost || 0 });
    const totalCost = costs.reduce((t, c) => t + c.cost, 0);
    const out = new Map<string, number>();
    costs.forEach((c) => {
      const s = extraTotal <= 0 ? 0 : spread === 'equal' || totalCost <= 0 ? extraTotal / costs.length : (extraTotal * c.cost) / totalCost;
      out.set(c.key, round2(s));
    });
    return out;
  }, [modelLines, extraTotal, spread]);

  // Duplicate checks: against stock records and inside the grid.
  const existing = useMemo(() => {
    const live = data.units.filter((u) => !u.isDeleted);
    return { motors: new Set(live.map((u) => normSerial(u.motorNo))), chassis: new Set(live.map((u) => normSerial(u.chassisNo))) };
  }, [data.units]);
  const gridCounts = useMemo(() => {
    const motors = new Map<string, number>();
    const chassis = new Map<string, number>();
    for (const l of modelLines)
      for (const r of l.rows) {
        const m = normSerial(r.motorNo);
        const c = normSerial(r.chassisNo);
        if (m) motors.set(m, (motors.get(m) || 0) + 1);
        if (c) chassis.set(c, (chassis.get(c) || 0) + 1);
      }
    return { motors, chassis };
  }, [modelLines]);
  const dupMotor = (v: string) => {
    const n = normSerial(v);
    return !!n && (existing.motors.has(n) || (gridCounts.motors.get(n) || 0) > 1);
  };
  const dupChassis = (v: string) => {
    const n = normSerial(v);
    return !!n && (existing.chassis.has(n) || (gridCounts.chassis.get(n) || 0) > 1);
  };
  const dupCount = modelLines.reduce((t, l) => t + l.rows.filter((r) => dupMotor(r.motorNo) || dupChassis(r.chassisNo)).length, 0);

  // ---------------- line editing ----------------
  const updateLine = (key: string, fn: (l: Line) => Line) => setLines((ls) => ls.map((l) => (l.key === key ? fn(l) : l)));
  const addModelLine = (modelId?: string) => {
    const m = modelId ? derived.modelById.get(modelId) : undefined;
    setLines((ls) => [...ls, { key: rowKey(), kind: 'model', modelId: m?.id || '', unitCost: m?.defaultPurchasePrice || 0, rows: [blankRow(m)] }]);
  };
  const addPartLine = (partId?: string) => {
    const p = partId ? derived.partById.get(partId) : undefined;
    setLines((ls) => [...ls, { key: rowKey(), kind: 'part', partId: p?.id || '', qty: 1, unitCost: p?.unitCost || 0 }]);
  };
  const setModel = (key: string, modelId: string) => {
    const m = derived.modelById.get(modelId);
    updateLine(key, (l) => {
      if (l.kind !== 'model') return l;
      const count = Math.max(1, m?.batteriesPerScooter || 1);
      return {
        ...l,
        modelId,
        unitCost: l.unitCost || m?.defaultPurchasePrice || 0,
        rows: l.rows.map((r) => ({
          ...r,
          batterySerials: Array.from({ length: Math.max(count, r.batterySerials.filter(Boolean).length) }, (_, i) => r.batterySerials[i] || ''),
          color: r.color || (m?.colors.length === 1 ? m.colors[0] : ''),
        })),
      };
    });
  };
  const setQty = (key: string, qty: number) =>
    updateLine(key, (l) => {
      if (l.kind !== 'model') return { ...l, qty };
      const n = Math.max(0, Math.min(200, Math.floor(qty)));
      const m = derived.modelById.get(l.modelId);
      if (n >= l.rows.length) return { ...l, rows: [...l.rows, ...Array.from({ length: n - l.rows.length }, () => blankRow(m))] };
      return { ...l, rows: l.rows.slice(0, n) };
    });
  const setRow = (key: string, idx: number, patch: Partial<UnitRowInput>) =>
    updateLine(key, (l) => (l.kind === 'model' ? { ...l, rows: l.rows.map((r, i) => (i === idx ? { ...r, ...patch } : r)) } : l));

  /** Pasting cells copied from Excel fills the grid from the cell pasted into. */
  const onPaste = (e: ClipboardEvent<HTMLInputElement>, line: ModelLine, rowIdx: number, col: string) => {
    const text = e.clipboardData.getData('text');
    if (!/[\t\n]/.test(text.replace(/\r?\n$/, ''))) return;
    e.preventDefault();
    const m = derived.modelById.get(line.modelId);
    const cols = gridColumns(Math.max(1, m?.batteriesPerScooter || 1));
    const start = cols.indexOf(col);
    const pasted = text.replace(/\r/g, '').replace(/\n$/, '').split('\n').map((r) => r.split('\t'));
    updateLine(line.key, (l) => {
      if (l.kind !== 'model') return l;
      const rows = [...l.rows];
      pasted.forEach((cells, i) => {
        const at = rowIdx + i;
        if (!rows[at]) rows[at] = blankRow(m);
        cells.forEach((cell, j) => {
          const c = cols[start + j];
          if (c) rows[at] = setCell(rows[at], c, cell);
        });
      });
      return { ...l, rows };
    });
    toast.success(`Pasted ${pasted.length} row(s)`);
  };

  // ---------------- Excel import ----------------
  const onImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      const taken = { motors: new Set(gridCounts.motors.keys()), chassis: new Set(gridCounts.chassis.keys()) };
      const { groups, errors: errs, count } = await importStockInFile(file, models, data.units.filter((u) => !u.isDeleted), taken);
      if (errs.length) {
        setImportErrors(errs);
        return;
      }
      setLines((ls) => {
        const next = ls.map((l) => (l.kind === 'model' ? { ...l, rows: l.rows.filter((r) => !isBlankRow(r)) } : l));
        for (const g of groups) {
          const same = next.find((l): l is ModelLine => l.kind === 'model' && l.modelId === g.modelId && l.unitCost === g.unitCost);
          if (same) same.rows = [...same.rows, ...g.rows];
          else next.push({ key: rowKey(), kind: 'model', modelId: g.modelId, unitCost: g.unitCost, rows: g.rows });
        }
        return next.filter((l) => l.kind === 'part' || l.rows.length > 0 || !l.modelId);
      });
      toast.success(`${count} scooter(s) added from ${file.name}`);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  // ---------------- save ----------------
  const buildInput = () => ({
    supplierId,
    supplierInvoiceNo,
    date,
    paymentTerms,
    dueDate: dueDate || undefined,
    notes,
    lines: lines.map((l) =>
      l.kind === 'part'
        ? { kind: 'part' as const, partId: l.partId, qty: l.qty, unitCost: l.unitCost }
        : {
            kind: 'model' as const,
            modelId: l.modelId,
            qty: l.rows.length,
            unitCost: l.unitCost,
            units: l.rows.map((r) => ({
              motorNo: r.motorNo,
              chassisNo: r.chassisNo,
              batterySerials: r.batterySerials,
              controllerSerial: r.controllerSerial,
              chargerSerial: r.chargerSerial,
              keyNo: r.keyNo,
              color: r.color,
              year: Number(r.year),
              salePrice: r.salePrice,
            })),
          }
    ),
    extraCosts: extraCosts.filter((x) => Number(x.amount) > 0),
    extraCostsPaidTo: paidTo,
    extraCostsAccountId: paidTo === 'separately' ? extraAccountId : undefined,
    spread,
    payNow: payNow ? { splits } : undefined,
  });

  const save = async () => {
    const input = buildInput();
    const errs = validatePurchase(input);
    setErrors(errs);
    if (errs.length) {
      toast.error(`${errs.length} problem(s) to fix before saving`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setBusy(true);
    try {
      const inv = await createPurchase(input);
      toast.success(`Stock-in ${inv.number} saved: ${scooterCount} scooter(s)`);
      setDone(inv);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setDone(null);
    setSupplierInvoiceNo('');
    setPaymentTerms('');
    setDueDate('');
    setNotes('');
    setLines([]);
    setExtraCosts([]);
    setPayNow(false);
    setSplits([]);
    setErrors([]);
  };

  const newUnits = (inv: PurchaseInvoice) => fresh().data.units.filter((u) => u.purchaseInvoiceId === inv.id && !u.isDeleted);

  return (
    <Page>
      <PageHeader
        title="New stock-in"
        icon={<Package className="h-5 w-5" />}
        actions={
          <Button variant="ghost" size="sm" onClick={() => navigate('/purchases')}>
            <ArrowLeft className="mr-1.5 h-4 w-4" /> Purchases
          </Button>
        }
      />

      {errors.length > 0 && (
        <Alert variant="destructive" className="mb-4">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>Fix these before saving</AlertTitle>
          <AlertDescription>
            <ul className="ml-4 list-disc text-sm">
              {errors.slice(0, 20).map((e, i) => (
                <li key={i}>{e}</li>
              ))}
              {errors.length > 20 && <li>... and {errors.length - 20} more</li>}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      {/* 1. Supplier and invoice */}
      <Card className="mb-4">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">1. Supplier invoice</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Supplier" required className="lg:col-span-2">
            <div className="flex gap-2">
              <Select value={supplierId} onValueChange={setSupplierId}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose supplier" />
                </SelectTrigger>
                <SelectContent>
                  {suppliers.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                      {s.company ? ` (${s.company})` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button type="button" variant="outline" size="icon" onClick={() => setAddingSupplier(true)} title="New supplier">
                <Plus className="h-4 w-4" />
              </Button>
            </div>
            {supplierId && (
              <p className="text-xs text-muted-foreground">Current balance: we owe {rs(Math.max(0, derived.supplierBalance.get(supplierId) || 0))}</p>
            )}
          </Field>
          <Field label="Supplier's invoice no.">
            <Input value={supplierInvoiceNo} onChange={(e) => setSupplierInvoiceNo(e.target.value)} />
          </Field>
          <Field label="Invoice date" required>
            <Input type="date" value={date} max={todayStr()} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Payment terms">
            <Input value={paymentTerms} onChange={(e) => setPaymentTerms(e.target.value)} placeholder="e.g. 30 days, cash on delivery" />
          </Field>
          <Field label="Payment due date">
            <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </Field>
          <Field label="Notes" className="lg:col-span-2">
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
        </CardContent>
      </Card>

      {/* 2-3. Lines and scooter grid */}
      <Card className="mb-4">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
          <CardTitle className="text-base">2. Scooters and parts</CardTitle>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => void downloadStockInTemplate(models)}>
              <Download className="mr-1.5 h-4 w-4" /> Excel template
            </Button>
            <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
              <FileSpreadsheet className="mr-1.5 h-4 w-4" /> Import from Excel
            </Button>
            <input ref={fileRef} type="file" accept=".xlsx,.csv" className="hidden" onChange={(e) => void onImport(e.target.files?.[0])} />
            <Button variant="outline" size="sm" onClick={() => addPartLine()}>
              <Wrench className="mr-1.5 h-4 w-4" /> Add parts
            </Button>
            <Button size="sm" onClick={() => addModelLine()}>
              <Bike className="mr-1.5 h-4 w-4" /> Add scooters
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {lines.length === 0 && (
            <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
              Add a scooter model and quantity: one row per scooter for its numbers (10 scooters = 10 rows). Or import the rows from Excel, or paste
              cells copied from Excel into the grid.
            </div>
          )}
          {lines.map((l, li) =>
            l.kind === 'model' ? (
              <ScooterLineCard
                key={l.key}
                index={li}
                line={l}
                models={models}
                colours={settings.colors}
                shares={shares}
                dupMotor={dupMotor}
                dupChassis={dupChassis}
                onModel={(id) => setModel(l.key, id)}
                onQty={(n) => setQty(l.key, n)}
                onCost={(n) => updateLine(l.key, (x) => ({ ...x, unitCost: n }))}
                onRow={(i, patch) => setRow(l.key, i, patch)}
                onRemoveRow={(i) => updateLine(l.key, (x) => (x.kind === 'model' ? { ...x, rows: x.rows.filter((_, j) => j !== i) } : x))}
                onRemove={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                onPaste={(e, i, col) => onPaste(e, l, i, col)}
                onNewModel={() => setAddingModel(l.key)}
              />
            ) : (
              <div key={l.key} className="grid items-end gap-2 rounded-lg border p-3 sm:grid-cols-[1fr_100px_140px_140px_auto]">
                <Field label={`Line ${li + 1}: part`}>
                  <div className="flex gap-2">
                    <Select
                      value={l.partId}
                      onValueChange={(v) => updateLine(l.key, (x) => (x.kind === 'part' ? { ...x, partId: v, unitCost: x.unitCost || derived.partById.get(v)?.unitCost || 0 } : x))}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Choose part" />
                      </SelectTrigger>
                      <SelectContent>
                        {parts.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.name} ({p.sku}) · {derived.partQty.get(p.id) || 0} in stock
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button type="button" variant="outline" size="icon" title="New part" onClick={() => setAddingPart(l.key)}>
                      <Plus className="h-4 w-4" />
                    </Button>
                  </div>
                </Field>
                <Field label="Qty">
                  <NumberInput value={l.qty} onChange={(n) => updateLine(l.key, (x) => (x.kind === 'part' ? { ...x, qty: n } : x))} min={1} />
                </Field>
                <Field label="Unit cost (Rs)">
                  <NumberInput value={l.unitCost} onChange={(n) => updateLine(l.key, (x) => ({ ...x, unitCost: n }))} min={0} />
                </Field>
                <div className="pb-2 text-right text-sm font-semibold tabular-nums">{rs(l.qty * l.unitCost)}</div>
                <Button variant="ghost" size="icon" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} title="Remove line">
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            )
          )}
          {dupCount > 0 && (
            <p className="flex items-center gap-1.5 text-sm text-destructive">
              <AlertTriangle className="h-4 w-4" /> {dupCount} row(s) have a motor or chassis number that already exists or repeats (marked red).
            </p>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* 4. Extra costs */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <CardTitle className="text-base">3. Extra costs (freight, loading)</CardTitle>
            <Button variant="outline" size="sm" onClick={() => setExtraCosts((x) => [...x, { label: x.length ? 'Loading' : 'Freight', amount: 0 }])}>
              <Plus className="mr-1 h-3.5 w-3.5" /> Add
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {extraCosts.length === 0 && <p className="text-sm text-muted-foreground">None. Extra costs are spread over the scooters so profit per scooter is true.</p>}
            {extraCosts.map((x, i) => (
              <div key={i} className="grid grid-cols-[1fr_140px_36px] gap-2">
                <Input value={x.label} onChange={(e) => setExtraCosts((list) => list.map((y, j) => (j === i ? { ...y, label: e.target.value } : y)))} placeholder="Label" />
                <NumberInput value={x.amount || ''} onChange={(n) => setExtraCosts((list) => list.map((y, j) => (j === i ? { ...y, amount: n } : y)))} min={0} placeholder="Amount" />
                <Button variant="ghost" size="icon" onClick={() => setExtraCosts((list) => list.filter((_, j) => j !== i))}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
            {extraTotal > 0 && (
              <>
                <div className="space-y-1.5">
                  <p className="text-xs font-medium">Spread over the scooters</p>
                  <RadioGroup value={spread} onValueChange={(v) => setSpread(v as 'value' | 'equal')} className="flex gap-4">
                    <label className="flex items-center gap-2 text-sm">
                      <RadioGroupItem value="value" /> By cost (dearer scooter takes more)
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                      <RadioGroupItem value="equal" /> Equally
                    </label>
                  </RadioGroup>
                </div>
                <div className="space-y-1.5">
                  <p className="text-xs font-medium">Who was paid</p>
                  <RadioGroup value={paidTo} onValueChange={(v) => setPaidTo(v as 'supplier' | 'separately')} className="space-y-1">
                    <label className="flex items-center gap-2 text-sm">
                      <RadioGroupItem value="supplier" /> On the supplier's bill (adds to what we owe them)
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                      <RadioGroupItem value="separately" /> Paid separately now (transporter, labour)
                    </label>
                  </RadioGroup>
                  {paidTo === 'separately' && (
                    <Select value={extraAccountId} onValueChange={setExtraAccountId}>
                      <SelectTrigger className="w-60">
                        <SelectValue placeholder="Paid from account" />
                      </SelectTrigger>
                      <SelectContent>
                        {accounts.map((a) => (
                          <SelectItem key={a.id} value={a.id}>
                            {a.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>
                {scooterCount > 0 && (
                  <p className="text-xs text-muted-foreground">
                    {spread === 'equal' ? `${rs(extraTotal / scooterCount)} per scooter` : 'Each scooter\'s share is shown in its row.'}
                  </p>
                )}
              </>
            )}
          </CardContent>
        </Card>

        {/* 5-6. Totals and payment */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">4. Total and payment</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1 text-sm">
              <div className="flex justify-between">
                <span>
                  {scooterCount} scooter(s){partQty ? `, ${partQty} part(s)` : ''}
                </span>
                <span className="tabular-nums">{rs(subtotal)}</span>
              </div>
              {extraTotal > 0 && (
                <div className="flex justify-between text-muted-foreground">
                  <span>Extra costs {paidTo === 'separately' ? '(paid separately, not on bill)' : ''}</span>
                  <span className="tabular-nums">{rs(extraTotal)}</span>
                </div>
              )}
              <div className="flex justify-between border-t pt-2 text-base font-bold">
                <span>Added to supplier balance</span>
                <span className="tabular-nums">{rs(invoiceTotal)}</span>
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={payNow}
                onCheckedChange={(v) => {
                  setPayNow(!!v);
                  if (v && !splits.length) setSplits([defaultSplit(accounts, invoiceTotal)]);
                }}
              />
              Pay the supplier now (fully or partly)
            </label>
            {payNow && <PaymentSplitsEditor value={splits} onChange={setSplits} target={invoiceTotal} compact />}
            <Button className="w-full" size="lg" onClick={() => void save()} disabled={busy || !lines.length}>
              Save stock-in {scooterCount ? `(${scooterCount} scooter${scooterCount === 1 ? '' : 's'})` : ''}
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Import errors */}
      <Dialog open={!!importErrors} onOpenChange={(o) => !o && setImportErrors(null)}>
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>The file has {importErrors?.length} problem(s)</DialogTitle>
            <DialogDescription>Nothing was added. Fix these in Excel and import again.</DialogDescription>
          </DialogHeader>
          <ul className="ml-4 list-disc space-y-1 text-sm">
            {importErrors?.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
          <DialogFooter>
            <Button onClick={() => setImportErrors(null)}>OK</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Saved */}
      <Dialog open={!!done} onOpenChange={(o) => !o && reset()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Stock-in {done?.number} saved</DialogTitle>
            <DialogDescription>
              {done && `${done.lines.filter((l) => l.kind === 'model').reduce((t, l) => t + l.qty, 0)} scooter(s) now in stock. Total ${rs(done.total)}.`}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2 sm:grid-cols-2">
            <Button variant="outline" onClick={() => done && printPurchaseInvoice({ ...ctx, ...fresh() }, done)}>
              <Printer className="mr-1.5 h-4 w-4" /> Print invoice
            </Button>
            <Button variant="outline" disabled={!done || !newUnits(done).length} onClick={() => done && setStickers(newUnits(done))}>
              <QrCode className="mr-1.5 h-4 w-4" /> QR stickers
            </Button>
            <Button variant="outline" onClick={() => done && navigate(`/purchases/${done.id}`)}>
              <Eye className="mr-1.5 h-4 w-4" /> View invoice
            </Button>
            <Button onClick={reset}>
              <Plus className="mr-1.5 h-4 w-4" /> New stock-in
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <QrStickerDialog units={stickers || []} open={!!stickers} onOpenChange={(o) => !o && setStickers(null)} />
      <SupplierQuickDialog open={addingSupplier} onOpenChange={setAddingSupplier} onSaved={(s) => setSupplierId(s.id)} />
      <ModelFormDialog
        open={!!addingModel}
        onOpenChange={(o) => !o && setAddingModel(null)}
        onSaved={(m) => {
          if (addingModel) setModel(addingModel, m.id);
        }}
      />
      <PartFormDialog
        open={!!addingPart}
        onOpenChange={(o) => !o && setAddingPart(null)}
        onSaved={(p) => {
          if (addingPart) updateLine(addingPart, (x) => (x.kind === 'part' ? { ...x, partId: p.id, unitCost: x.unitCost || p.unitCost } : x));
        }}
      />
    </Page>
  );
}

function ScooterLineCard({
  index,
  line,
  models,
  colours,
  shares,
  dupMotor,
  dupChassis,
  onModel,
  onQty,
  onCost,
  onRow,
  onRemoveRow,
  onRemove,
  onPaste,
  onNewModel,
}: {
  index: number;
  line: ModelLine;
  models: ScooterModel[];
  colours: string[];
  shares: Map<string, number>;
  dupMotor: (v: string) => boolean;
  dupChassis: (v: string) => boolean;
  onModel: (id: string) => void;
  onQty: (n: number) => void;
  onCost: (n: number) => void;
  onRow: (i: number, patch: Partial<UnitRowInput>) => void;
  onRemoveRow: (i: number) => void;
  onRemove: () => void;
  onPaste: (e: ClipboardEvent<HTMLInputElement>, i: number, col: string) => void;
  onNewModel: () => void;
}) {
  const model = models.find((m) => m.id === line.modelId);
  const batteries = Math.max(1, model?.batteriesPerScooter || 1, ...line.rows.map((r) => r.batterySerials.length));
  const colourList = model?.colors.length ? model.colors : colours;
  const cell = 'h-8 text-xs';
  const serial = cn(cell, 'font-mono uppercase');
  const thisYear = new Date().getFullYear();
  const anyShare = line.rows.some((r) => (shares.get(r.key) || 0) > 0);

  return (
    <div className="rounded-lg border">
      <div className="grid items-end gap-2 border-b bg-muted/30 p-3 sm:grid-cols-[1fr_100px_150px_auto_auto]">
        <Field label={`Line ${index + 1}: scooter model`}>
          <div className="flex gap-2">
            <Select value={line.modelId} onValueChange={onModel}>
              <SelectTrigger>
                <SelectValue placeholder="Choose model" />
              </SelectTrigger>
              <SelectContent>
                {models.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.brand} {m.name}
                    {m.batteriesPerScooter > 1 ? ` (${m.batteriesPerScooter} batteries)` : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button type="button" variant="outline" size="icon" title="New model" onClick={onNewModel}>
              <Plus className="h-4 w-4" />
            </Button>
          </div>
        </Field>
        <Field label="Quantity">
          <NumberInput value={line.rows.length} onChange={onQty} min={0} step={1} />
        </Field>
        <Field label="Unit cost (Rs)">
          <NumberInput value={line.unitCost} onChange={onCost} min={0} />
        </Field>
        <div className="pb-2 text-right text-sm font-semibold tabular-nums">{rs(line.rows.length * (line.unitCost || 0))}</div>
        <Button variant="ghost" size="icon" onClick={onRemove} title="Remove line">
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
      {line.rows.length > 0 && (
        <div className="overflow-x-auto p-2">
          <table className="w-full min-w-[980px] text-xs">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th className="w-8 px-1 py-1">#</th>
                <th className="px-1 py-1">Motor no. *</th>
                <th className="px-1 py-1">Chassis no. *</th>
                {Array.from({ length: batteries }, (_, i) => (
                  <th key={i} className="px-1 py-1">
                    Battery {batteries > 1 ? i + 1 : ''} *
                  </th>
                ))}
                <th className="px-1 py-1">Controller</th>
                <th className="px-1 py-1">Charger</th>
                <th className="w-20 px-1 py-1">Key</th>
                <th className="w-32 px-1 py-1">Colour *</th>
                <th className="w-20 px-1 py-1">Year *</th>
                <th className="w-28 px-1 py-1">Sale price</th>
                {anyShare && <th className="w-24 px-1 py-1 text-right">Extra cost</th>}
                <th className="w-8" />
              </tr>
            </thead>
            <tbody>
              {line.rows.map((r, i) => (
                <tr key={r.key}>
                  <td className="px-1 py-0.5 text-muted-foreground">{i + 1}</td>
                  <td className="px-1 py-0.5">
                    <Input
                      className={cn(serial, dupMotor(r.motorNo) && 'border-destructive bg-destructive/10')}
                      value={r.motorNo}
                      onChange={(e) => onRow(i, { motorNo: e.target.value })}
                      onPaste={(e) => onPaste(e, i, 'motorNo')}
                      title={dupMotor(r.motorNo) ? 'Already exists or repeated' : undefined}
                    />
                  </td>
                  <td className="px-1 py-0.5">
                    <Input
                      className={cn(serial, dupChassis(r.chassisNo) && 'border-destructive bg-destructive/10')}
                      value={r.chassisNo}
                      onChange={(e) => onRow(i, { chassisNo: e.target.value })}
                      onPaste={(e) => onPaste(e, i, 'chassisNo')}
                      title={dupChassis(r.chassisNo) ? 'Already exists or repeated' : undefined}
                    />
                  </td>
                  {Array.from({ length: batteries }, (_, b) => (
                    <td key={b} className="px-1 py-0.5">
                      <Input
                        className={serial}
                        value={r.batterySerials[b] || ''}
                        onChange={(e) => {
                          const next = [...r.batterySerials];
                          next[b] = e.target.value;
                          onRow(i, { batterySerials: next });
                        }}
                        onPaste={(e) => onPaste(e, i, `battery${b}`)}
                      />
                    </td>
                  ))}
                  <td className="px-1 py-0.5">
                    <Input className={serial} value={r.controllerSerial} onChange={(e) => onRow(i, { controllerSerial: e.target.value })} onPaste={(e) => onPaste(e, i, 'controllerSerial')} />
                  </td>
                  <td className="px-1 py-0.5">
                    <Input className={serial} value={r.chargerSerial} onChange={(e) => onRow(i, { chargerSerial: e.target.value })} onPaste={(e) => onPaste(e, i, 'chargerSerial')} />
                  </td>
                  <td className="px-1 py-0.5">
                    <Input className={cell} value={r.keyNo} onChange={(e) => onRow(i, { keyNo: e.target.value })} onPaste={(e) => onPaste(e, i, 'keyNo')} />
                  </td>
                  <td className="px-1 py-0.5">
                    {model?.colors.length ? (
                      <Select value={r.color} onValueChange={(v) => onRow(i, { color: v })}>
                        <SelectTrigger className={cn(cell, !r.color && 'border-warning')}>
                          <SelectValue placeholder="Colour" />
                        </SelectTrigger>
                        <SelectContent>
                          {colourList.map((c) => (
                            <SelectItem key={c} value={c}>
                              {c}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <>
                        <Input className={cell} list="stockin-colours" value={r.color} onChange={(e) => onRow(i, { color: e.target.value })} onPaste={(e) => onPaste(e, i, 'color')} />
                      </>
                    )}
                  </td>
                  <td className="px-1 py-0.5">
                    <Input
                      className={cn(cell, (r.year < 2000 || r.year > thisYear + 1) && 'border-destructive')}
                      type="number"
                      value={r.year || ''}
                      onChange={(e) => onRow(i, { year: Number(e.target.value) })}
                      onPaste={(e) => onPaste(e, i, 'year')}
                    />
                  </td>
                  <td className="px-1 py-0.5">
                    <Input
                      className={cell}
                      type="number"
                      placeholder={model ? String(model.salePrice) : ''}
                      value={r.salePrice ?? ''}
                      onChange={(e) => onRow(i, { salePrice: e.target.value === '' ? undefined : Number(e.target.value) })}
                      onPaste={(e) => onPaste(e, i, 'salePrice')}
                    />
                  </td>
                  {anyShare && <td className="px-1 py-0.5 text-right tabular-nums text-muted-foreground">{rs(shares.get(r.key) || 0)}</td>}
                  <td className="px-1 py-0.5">
                    <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onRemoveRow(i)} title="Remove row">
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <datalist id="stockin-colours">
            {colours.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <p className="px-1 pt-1 text-xs text-muted-foreground">Tip: copy rows from Excel and paste into the first cell to fill the grid.</p>
        </div>
      )}
    </div>
  );
}
