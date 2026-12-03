import { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useShowroom } from '@/contexts/useShowroom';
import { AttachmentsPanel } from '@/components/showroom/AttachmentsPanel';
import { Field, NumberInput } from '@/components/showroom/common';
import { cn } from '@/lib/utils';
import type { ScooterModel, WarrantyTerm } from '@/types/showroom';

const WARRANTY_PARTS = ['Motor', 'Battery', 'Controller', 'Frame', 'Charger'];

/** A text input that offers the saved list values but accepts a new one. */
function ListInput({ id, value, options, onChange, placeholder }: { id: string; value: string; options: string[]; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <>
      <Input list={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
      <datalist id={id}>
        {options.map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
    </>
  );
}

const emptyModel = (): Partial<ScooterModel> => ({
  brand: '',
  name: '',
  category: 'Scooter',
  batteriesPerScooter: 1,
  warranty: [
    { part: 'Motor', months: 24 },
    { part: 'Battery', months: 12 },
    { part: 'Charger', months: 3 },
  ],
  colors: [],
  salePrice: 0,
  isActive: true,
});

/** Add or edit a scooter model: the specs every scooter of that type shares. */
export function ModelFormDialog({
  open,
  onOpenChange,
  model,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  model?: ScooterModel;
  onSaved?: (m: ScooterModel) => void;
}) {
  const { saveModel, settings } = useShowroom();
  const [form, setForm] = useState<Partial<ScooterModel>>(emptyModel);
  const [saved, setSaved] = useState<ScooterModel | null>(null);
  const [newColour, setNewColour] = useState('');
  const [busy, setBusy] = useState(false);
  const [lastOpen, setLastOpen] = useState(false);

  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) {
      setForm(model ? { ...model, warranty: model.warranty.map((w) => ({ ...w })), colors: [...model.colors] } : emptyModel());
      setSaved(null);
      setNewColour('');
    }
  }

  const set = (patch: Partial<ScooterModel>) => setForm((f) => ({ ...f, ...patch }));
  const colours = form.colors || [];
  const colourOptions = Array.from(new Set([...settings.colors, ...colours]));
  const toggleColour = (c: string) => set({ colors: colours.includes(c) ? colours.filter((x) => x !== c) : [...colours, c] });
  const warranty = form.warranty || [];
  const setWarranty = (i: number, patch: Partial<WarrantyTerm>) => set({ warranty: warranty.map((w, idx) => (idx === i ? { ...w, ...patch } : w)) });
  const optNum = (n: number) => (n ? n : undefined);

  const submit = async () => {
    setBusy(true);
    try {
      const m = await saveModel({
        ...form,
        motorPowerW: optNum(Number(form.motorPowerW)),
        batteryVoltageV: optNum(Number(form.batteryVoltageV)),
        batteryCapacityAh: optNum(Number(form.batteryCapacityAh)),
        rangeKm: optNum(Number(form.rangeKm)),
        topSpeedKmh: optNum(Number(form.topSpeedKmh)),
        chargingHours: optNum(Number(form.chargingHours)),
        maxLoadKg: optNum(Number(form.maxLoadKg)),
        defaultPurchasePrice: optNum(Number(form.defaultPurchasePrice)),
        warranty: warranty
          .filter((w) => w.part.trim())
          .map((w) => ({ part: w.part.trim(), months: Number(w.months) || 0, extraMonths: optNum(Number(w.extraMonths)), km: optNum(Number(w.km)) })),
      });
      toast.success(model ? 'Model updated' : 'Model added');
      onSaved?.(m);
      if (model) onOpenChange(false);
      else setSaved(m);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const target = saved || model;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{model ? `Edit ${model.brand} ${model.name}` : saved ? 'Model added' : 'New scooter model'}</DialogTitle>
          <DialogDescription>
            {saved ? 'Add 1-5 photos now, or later from the model list.' : 'Specs are entered once per model. Each scooter only needs its numbers at stock-in.'}
          </DialogDescription>
        </DialogHeader>

        {!saved && (
          <div className="space-y-5">
            <section className="grid gap-3 sm:grid-cols-3">
              <Field label="Brand" required>
                <ListInput id="model-brands" value={form.brand || ''} options={settings.brands} onChange={(v) => set({ brand: v })} placeholder="Evee, Yadea..." />
              </Field>
              <Field label="Model name" required>
                <Input value={form.name || ''} onChange={(e) => set({ name: e.target.value })} placeholder="S1 Air" />
              </Field>
              <Field label="Category">
                <ListInput id="model-categories" value={form.category || ''} options={settings.categories} onChange={(v) => set({ category: v })} />
              </Field>
            </section>

            <section>
              <p className="mb-2 text-sm font-semibold">Motor and battery</p>
              <div className="grid gap-3 sm:grid-cols-4">
                <Field label="Motor power (W)">
                  <NumberInput value={form.motorPowerW || ''} onChange={(n) => set({ motorPowerW: n })} min={0} />
                </Field>
                <Field label="Motor type">
                  <ListInput id="model-motor-types" value={form.motorType || ''} options={settings.motorTypes} onChange={(v) => set({ motorType: v })} />
                </Field>
                <Field label="Battery chemistry">
                  <ListInput id="model-chem" value={form.batteryChemistry || ''} options={settings.batteryChemistries} onChange={(v) => set({ batteryChemistry: v })} />
                </Field>
                <Field label="Batteries per scooter" hint="2 for removable / dual">
                  <NumberInput value={form.batteriesPerScooter || 1} onChange={(n) => set({ batteriesPerScooter: Math.max(1, Math.floor(n)) })} min={1} step={1} />
                </Field>
                <Field label="Battery voltage (V)">
                  <NumberInput value={form.batteryVoltageV || ''} onChange={(n) => set({ batteryVoltageV: n })} min={0} />
                </Field>
                <Field label="Battery capacity (Ah)">
                  <NumberInput value={form.batteryCapacityAh || ''} onChange={(n) => set({ batteryCapacityAh: n })} min={0} />
                </Field>
                <Field label="Charging time (h)">
                  <NumberInput value={form.chargingHours || ''} onChange={(n) => set({ chargingHours: n })} min={0} />
                </Field>
              </div>
            </section>

            <section>
              <p className="mb-2 text-sm font-semibold">Performance and build</p>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Claimed range (km)">
                  <NumberInput value={form.rangeKm || ''} onChange={(n) => set({ rangeKm: n })} min={0} />
                </Field>
                <Field label="Top speed (km/h)">
                  <NumberInput value={form.topSpeedKmh || ''} onChange={(n) => set({ topSpeedKmh: n })} min={0} />
                </Field>
                <Field label="Max load (kg)">
                  <NumberInput value={form.maxLoadKg || ''} onChange={(n) => set({ maxLoadKg: n })} min={0} />
                </Field>
                <Field label="Brakes">
                  <Input value={form.brakes || ''} onChange={(e) => set({ brakes: e.target.value })} placeholder="Front disc / rear drum" />
                </Field>
                <Field label="Wheel size">
                  <Input value={form.wheelSize || ''} onChange={(e) => set({ wheelSize: e.target.value })} placeholder="10 in" />
                </Field>
              </div>
            </section>

            <section>
              <p className="mb-2 text-sm font-semibold">Colours</p>
              <div className="flex flex-wrap gap-2">
                {colourOptions.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => toggleColour(c)}
                    className={cn(
                      'rounded-full border px-3 py-1 text-xs transition',
                      colours.includes(c) ? 'border-primary bg-primary/15 text-primary' : 'text-muted-foreground hover:border-primary/50'
                    )}
                  >
                    {c}
                  </button>
                ))}
                <div className="flex items-center gap-1">
                  <Input
                    className="h-7 w-32 text-xs"
                    placeholder="New colour"
                    value={newColour}
                    onChange={(e) => setNewColour(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && newColour.trim()) {
                        e.preventDefault();
                        if (!colours.includes(newColour.trim())) set({ colors: [...colours, newColour.trim()] });
                        setNewColour('');
                      }
                    }}
                  />
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7"
                    disabled={!newColour.trim()}
                    onClick={() => {
                      if (!colours.includes(newColour.trim())) set({ colors: [...colours, newColour.trim()] });
                      setNewColour('');
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
              {colours.length > 0 && <p className="mt-1 text-xs text-muted-foreground">Comes in: {colours.join(', ')}</p>}
            </section>

            <section>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm font-semibold">Warranty per part</p>
                <Button type="button" variant="outline" size="sm" onClick={() => set({ warranty: [...warranty, { part: '', months: 12 }] })}>
                  <Plus className="mr-1 h-3.5 w-3.5" /> Add part
                </Button>
              </div>
              <div className="space-y-2">
                {warranty.length > 0 && (
                  <div className="grid grid-cols-[1fr_80px_90px_100px_32px] gap-2 text-xs text-muted-foreground">
                    <span>Part</span>
                    <span>Months</span>
                    <span>+ extra months</span>
                    <span>Km limit</span>
                    <span />
                  </div>
                )}
                {warranty.map((w, i) => (
                  <div key={i} className="grid grid-cols-[1fr_80px_90px_100px_32px] gap-2">
                    <ListInput id={`warranty-part-${i}`} value={w.part} options={WARRANTY_PARTS} onChange={(v) => setWarranty(i, { part: v })} />
                    <NumberInput value={w.months} onChange={(n) => setWarranty(i, { months: n })} min={0} />
                    <NumberInput value={w.extraMonths || ''} onChange={(n) => setWarranty(i, { extraMonths: n })} min={0} placeholder="0" />
                    <NumberInput value={w.km || ''} onChange={(n) => setWarranty(i, { km: n })} min={0} placeholder="none" />
                    <Button type="button" variant="ghost" size="icon" onClick={() => set({ warranty: warranty.filter((_, idx) => idx !== i) })}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
                {warranty.length === 0 && <p className="text-xs text-muted-foreground">No warranty terms. Add the parts the brand covers.</p>}
              </div>
            </section>

            <section className="grid gap-3 sm:grid-cols-3">
              <Field label="Default purchase price (Rs)">
                <NumberInput value={form.defaultPurchasePrice || ''} onChange={(n) => set({ defaultPurchasePrice: n })} min={0} />
              </Field>
              <Field label="Sale price (Rs)" required>
                <NumberInput value={form.salePrice || ''} onChange={(n) => set({ salePrice: n })} min={0} />
              </Field>
              <Field label="Active">
                <div className="flex h-10 items-center gap-2">
                  <Switch checked={form.isActive !== false} onCheckedChange={(v) => set({ isActive: v })} />
                  <span className="text-sm text-muted-foreground">{form.isActive !== false ? 'Shown at stock-in' : 'Hidden'}</span>
                </div>
              </Field>
              <Field label="Notes" className="sm:col-span-3">
                <Textarea rows={2} value={form.notes || ''} onChange={(e) => set({ notes: e.target.value })} />
              </Field>
            </section>
          </div>
        )}

        {target && <AttachmentsPanel ownerType="model" ownerId={target.id} kinds={['photo']} max={5} title="Photos (1-5)" />}

        <DialogFooter>
          {saved ? (
            <Button onClick={() => onOpenChange(false)}>
              <X className="mr-1.5 h-4 w-4" /> Done
            </Button>
          ) : (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button onClick={() => void submit()} disabled={busy}>
                {model ? 'Save model' : 'Add model'}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
