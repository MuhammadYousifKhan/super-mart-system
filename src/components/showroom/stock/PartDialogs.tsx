import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useShowroom } from '@/contexts/useShowroom';
import { Field, NumberInput } from '@/components/showroom/common';
import type { Part } from '@/types/showroom';

/** Add or edit a spare part / accessory (quantity stock). */
export function PartFormDialog({
  open,
  onOpenChange,
  part,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  part?: Part;
  onSaved?: (p: Part) => void;
}) {
  const { savePart, settings } = useShowroom();
  const [form, setForm] = useState<Partial<Part>>({});
  const [busy, setBusy] = useState(false);
  const [lastOpen, setLastOpen] = useState(false);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) setForm(part ? { ...part } : { name: '', sku: '', category: settings.partCategories[0] || 'Accessory', unitCost: 0, salePrice: 0, minQty: 0, openingQty: 0, isActive: true });
  }
  const set = (patch: Partial<Part>) => setForm((f) => ({ ...f, ...patch }));

  const submit = async () => {
    setBusy(true);
    try {
      const p = await savePart(form);
      toast.success(part ? 'Part updated' : 'Part added');
      onSaved?.(p);
      onOpenChange(false);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{part ? `Edit ${part.name}` : 'New part / accessory'}</DialogTitle>
          <DialogDescription>Chargers, batteries, tyres, helmets and other items sold by quantity.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" required className="sm:col-span-2">
            <Input value={form.name || ''} onChange={(e) => set({ name: e.target.value })} autoFocus />
          </Field>
          <Field label="SKU">
            <Input className="uppercase" value={form.sku || ''} onChange={(e) => set({ sku: e.target.value })} />
          </Field>
          <Field label="Barcode">
            <Input value={form.barcode || ''} onChange={(e) => set({ barcode: e.target.value })} />
          </Field>
          <Field label="Category">
            <Input list="part-categories" value={form.category || ''} onChange={(e) => set({ category: e.target.value })} />
            <datalist id="part-categories">
              {settings.partCategories.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </Field>
          <Field label="Low-stock alert at">
            <NumberInput value={form.minQty ?? 0} onChange={(n) => set({ minQty: n })} min={0} />
          </Field>
          <Field label="Warranty (months)" hint="0 = no warranty. Counted from the sale date.">
            <NumberInput value={form.warrantyMonths ?? 0} onChange={(n) => set({ warrantyMonths: n })} min={0} />
          </Field>
          <Field label="Cost (Rs)">
            <NumberInput value={form.unitCost ?? 0} onChange={(n) => set({ unitCost: n })} min={0} />
          </Field>
          <Field label="Sale price (Rs)">
            <NumberInput value={form.salePrice ?? 0} onChange={(n) => set({ salePrice: n })} min={0} />
          </Field>
          {!part && (
            <Field label="Quantity in hand now">
              <NumberInput value={form.openingQty ?? 0} onChange={(n) => set({ openingQty: n })} min={0} />
            </Field>
          )}
          <Field label="Active">
            <div className="flex h-10 items-center gap-2">
              <Switch checked={form.isActive !== false} onCheckedChange={(v) => set({ isActive: v })} />
            </div>
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={busy}>
            {part ? 'Save' : 'Add part'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Correct a part's quantity (count found, damaged ...), with a reason. */
export function AdjustStockDialog({ part, onOpenChange }: { part: Part | null; onOpenChange: (o: boolean) => void }) {
  const { adjustPartStock, derived } = useShowroom();
  const [mode, setMode] = useState<'add' | 'remove' | 'count'>('add');
  const [qty, setQty] = useState(0);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [lastId, setLastId] = useState<string | null>(null);
  if ((part?.id ?? null) !== lastId) {
    setLastId(part?.id ?? null);
    setMode('add');
    setQty(0);
    setReason('');
  }
  const have = part ? derived.partQty.get(part.id) || 0 : 0;
  const change = mode === 'add' ? qty : mode === 'remove' ? -qty : qty - have;

  const submit = async () => {
    if (!part) return;
    setBusy(true);
    try {
      await adjustPartStock(part.id, change, reason);
      toast.success(`${part.name}: ${change > 0 ? '+' : ''}${change}`);
      onOpenChange(false);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={!!part} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Adjust stock: {part?.name}</DialogTitle>
          <DialogDescription>In stock now: {have}. Purchases and sales change stock by themselves; use this only for corrections.</DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          {(['add', 'remove', 'count'] as const).map((m) => (
            <Button key={m} type="button" size="sm" variant={mode === m ? 'default' : 'outline'} onClick={() => setMode(m)}>
              {m === 'add' ? 'Add' : m === 'remove' ? 'Remove' : 'Set counted qty'}
            </Button>
          ))}
        </div>
        <Field label={mode === 'count' ? 'Quantity counted' : 'Quantity'}>
          <NumberInput value={qty} onChange={setQty} min={0} autoFocus />
        </Field>
        <Field label="Reason" required>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Stock count, damaged, found" />
        </Field>
        <p className="text-sm text-muted-foreground">
          Change: <b>{change > 0 ? `+${change}` : change}</b> → new quantity {have + change}
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={busy || !change || !reason.trim()}>
            Save adjustment
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
