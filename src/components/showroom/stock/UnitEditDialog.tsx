import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useShowroom } from '@/contexts/useShowroom';
import { Field, NumberInput } from '@/components/showroom/common';
import type { ScooterUnit } from '@/types/showroom';

/** Correct a scooter's numbers, colour, year, price or notes. Cost only while it is in stock. */
export function UnitEditDialog({ unit, onOpenChange }: { unit: ScooterUnit | null; onOpenChange: (o: boolean) => void }) {
  const { updateUnit, derived, settings, branches } = useShowroom();
  const [form, setForm] = useState<Partial<ScooterUnit>>({});
  const [busy, setBusy] = useState(false);
  const [lastId, setLastId] = useState<string | null>(null);

  if ((unit?.id ?? null) !== lastId) {
    setLastId(unit?.id ?? null);
    if (unit) setForm({ ...unit, batterySerials: [...unit.batterySerials] });
  }

  const model = unit ? derived.modelById.get(unit.modelId) : undefined;
  const colours = Array.from(new Set([...(model?.colors || []), ...(model?.colors?.length ? [] : settings.colors), unit?.color || ''].filter(Boolean)));
  const batteryCount = Math.max(model?.batteriesPerScooter || 1, form.batterySerials?.length || 0, 1);
  const set = (patch: Partial<ScooterUnit>) => setForm((f) => ({ ...f, ...patch }));

  const submit = async () => {
    if (!unit) return;
    setBusy(true);
    try {
      await updateUnit(unit.id, {
        motorNo: form.motorNo,
        chassisNo: form.chassisNo,
        batterySerials: form.batterySerials,
        controllerSerial: form.controllerSerial ?? '',
        chargerSerial: form.chargerSerial ?? '',
        keyNo: form.keyNo ?? '',
        color: form.color,
        year: Number(form.year),
        salePrice: Number(form.salePrice),
        notes: form.notes ?? '',
        branchId: form.branchId,
        purchaseCost: unit.status === 'in_stock' ? Number(form.purchaseCost) : undefined,
      });
      toast.success('Scooter updated');
      onOpenChange(false);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={!!unit} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit scooter</DialogTitle>
          <DialogDescription>
            {model ? `${model.brand} ${model.name}` : 'Scooter'} · changes are saved in the activity log.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Motor number" required>
            <Input className="font-mono uppercase" value={form.motorNo || ''} onChange={(e) => set({ motorNo: e.target.value })} />
          </Field>
          <Field label="Chassis number" required>
            <Input className="font-mono uppercase" value={form.chassisNo || ''} onChange={(e) => set({ chassisNo: e.target.value })} />
          </Field>
          {Array.from({ length: batteryCount }, (_, i) => (
            <Field key={i} label={`Battery serial ${batteryCount > 1 ? i + 1 : ''}`.trim()}>
              <Input
                className="font-mono uppercase"
                value={form.batterySerials?.[i] || ''}
                onChange={(e) => {
                  const next = [...(form.batterySerials || [])];
                  next[i] = e.target.value;
                  set({ batterySerials: next });
                }}
              />
            </Field>
          ))}
          <Field label="Controller serial">
            <Input className="font-mono uppercase" value={form.controllerSerial || ''} onChange={(e) => set({ controllerSerial: e.target.value })} />
          </Field>
          <Field label="Charger serial">
            <Input className="font-mono uppercase" value={form.chargerSerial || ''} onChange={(e) => set({ chargerSerial: e.target.value })} />
          </Field>
          <Field label="Key number">
            <Input value={form.keyNo || ''} onChange={(e) => set({ keyNo: e.target.value })} />
          </Field>
          <Field label="Colour" required>
            {colours.length ? (
              <Select value={form.color || ''} onValueChange={(v) => set({ color: v })}>
                <SelectTrigger>
                  <SelectValue placeholder="Colour" />
                </SelectTrigger>
                <SelectContent>
                  {colours.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Input value={form.color || ''} onChange={(e) => set({ color: e.target.value })} />
            )}
          </Field>
          <Field label="Manufacturing year" required>
            <NumberInput value={form.year} onChange={(n) => set({ year: n })} />
          </Field>
          <Field label="Sale price (Rs)">
            <NumberInput value={form.salePrice} onChange={(n) => set({ salePrice: n })} min={0} />
          </Field>
          <Field label="Purchase cost (Rs)" hint={unit?.status === 'in_stock' ? undefined : 'Cost can only be changed while the scooter is in stock.'}>
            <NumberInput value={form.purchaseCost} onChange={(n) => set({ purchaseCost: n })} min={0} disabled={unit?.status !== 'in_stock'} />
          </Field>
          {branches.length > 1 && (
            <Field label="Branch">
              <Select value={form.branchId || ''} onValueChange={(v) => set({ branchId: v })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {branches.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
          <Field label="Notes (scratches, PDI remarks)" className="sm:col-span-2">
            <Textarea rows={2} value={form.notes || ''} onChange={(e) => set({ notes: e.target.value })} />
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
