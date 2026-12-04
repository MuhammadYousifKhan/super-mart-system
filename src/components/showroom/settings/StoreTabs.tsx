import { useRef, useState } from 'react';
import { ImagePlus, Plus, Save, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useShowroom } from '@/contexts/useShowroom';
import { Field, NumberInput } from '@/components/showroom/common';
import { ThermalPrinterSettings } from '@/components/settings/ThermalPrinterSettings';
import { logoToDataUrl } from '@/lib/showroom/images';
import { addPeriods, previewPlan } from '@/lib/showroom/installments';
import { rs, todayStr } from '@/lib/showroom/format';
import type { InstallmentDefaults, PrintLanguage, PrintPaper, ShowroomSettings } from '@/types/showroom';

function useSave() {
  const { updateSettings } = useShowroom();
  const [busy, setBusy] = useState(false);
  const save = async (patch: Partial<ShowroomSettings>, message = 'Settings saved') => {
    setBusy(true);
    try {
      await updateSettings(patch);
      toast.success(message);
      return true;
    } catch (err) {
      toast.error((err as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { save, busy };
}

/** Store name, logo and the texts printed on invoices. */
export function StoreTab() {
  const { settings } = useShowroom();
  const { save, busy } = useSave();
  const [form, setForm] = useState(() => ({
    storeName: settings.storeName,
    tagline: settings.tagline || '',
    address: settings.address,
    phone: settings.phone,
    email: settings.email || '',
    ntn: settings.ntn || '',
    logo: settings.logo || '',
    invoiceFooter: settings.invoiceFooter,
    invoiceTerms: settings.invoiceTerms,
  }));
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  const onLogo = async (file?: File) => {
    if (!file) return;
    try {
      set({ logo: await logoToDataUrl(file) });
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const submit = () => {
    if (!form.storeName.trim()) {
      toast.error('Enter the showroom name.');
      return;
    }
    void save({ ...form, storeName: form.storeName.trim(), logo: form.logo || undefined });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Showroom details</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-xl border bg-muted">
            {form.logo ? <img src={form.logo} alt="Logo" className="h-full w-full object-contain" /> : <ImagePlus className="h-8 w-8 text-muted-foreground" />}
          </div>
          <div className="space-y-2">
            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
                <ImagePlus className="mr-1.5 h-4 w-4" /> {form.logo ? 'Change logo' : 'Upload logo'}
              </Button>
              {form.logo && (
                <Button type="button" variant="ghost" size="sm" onClick={() => set({ logo: '' })}>
                  <Trash2 className="mr-1.5 h-4 w-4" /> Remove
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">Square image works best.</p>
          </div>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void onLogo(e.target.files?.[0])} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Showroom name" required>
            <Input value={form.storeName} onChange={(e) => set({ storeName: e.target.value })} />
          </Field>
          <Field label="Tagline">
            <Input value={form.tagline} onChange={(e) => set({ tagline: e.target.value })} placeholder="Electric scooters, bikes and loaders" />
          </Field>
          <Field label="Address" className="sm:col-span-2">
            <Input value={form.address} onChange={(e) => set({ address: e.target.value })} />
          </Field>
          <Field label="Phone">
            <Input value={form.phone} onChange={(e) => set({ phone: e.target.value })} />
          </Field>
          <Field label="Email">
            <Input type="email" value={form.email} onChange={(e) => set({ email: e.target.value })} />
          </Field>
          <Field label="NTN">
            <Input value={form.ntn} onChange={(e) => set({ ntn: e.target.value })} />
          </Field>
          <Field label="Invoice footer">
            <Input value={form.invoiceFooter} onChange={(e) => set({ invoiceFooter: e.target.value })} placeholder="Thank you! Ride safe." />
          </Field>
          <Field label="Terms and conditions" className="sm:col-span-2">
            <Textarea value={form.invoiceTerms} onChange={(e) => set({ invoiceTerms: e.target.value })} rows={5} />
          </Field>
        </div>
        <div className="flex justify-end">
          <Button onClick={submit} disabled={busy}>
            <Save className="mr-1.5 h-4 w-4" /> Save
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/** Default paper and language of printouts, and the desktop thermal printer. */
export function PrintingTab() {
  const { settings } = useShowroom();
  const { save, busy } = useSave();
  const [paper, setPaper] = useState<PrintPaper>(settings.printPaper);
  const [lang, setLang] = useState<PrintLanguage>(settings.printLanguage);
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Printouts</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Paper">
              <Select value={paper} onValueChange={(v) => setPaper(v as PrintPaper)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="a4">A4 (laser / inkjet printer)</SelectItem>
                  <SelectItem value="a5">A5 (half-size sheet)</SelectItem>
                  <SelectItem value="thermal80">80 mm thermal roll</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="Labels on printouts">
              <Select value={lang} onValueChange={(v) => setLang(v as PrintLanguage)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="en">English</SelectItem>
                  <SelectItem value="ur">اردو (Urdu)</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          </div>
          <div className="flex justify-end">
            <Button onClick={() => void save({ printPaper: paper, printLanguage: lang })} disabled={busy}>
              <Save className="mr-1.5 h-4 w-4" /> Save
            </Button>
          </div>
        </CardContent>
      </Card>
      <ThermalPrinterSettings storeName={settings.storeName} />
    </div>
  );
}

type ListKey = 'brands' | 'categories' | 'motorTypes' | 'batteryChemistries' | 'colors' | 'partCategories' | 'expenseCategories';

const LISTS: Array<{ key: ListKey; title: string; hint: string }> = [
  { key: 'brands', title: 'Brands', hint: 'Scooter brands you sell' },
  { key: 'categories', title: 'Vehicle categories', hint: 'Scooter, electric bike, loader ...' },
  { key: 'motorTypes', title: 'Motor types', hint: 'BLDC hub, mid-drive ...' },
  { key: 'batteryChemistries', title: 'Battery chemistries', hint: 'Graphene, LFP, lithium-ion NCM, dry gel ...' },
  { key: 'colors', title: 'Colours', hint: 'Suggested colours for models' },
  { key: 'partCategories', title: 'Part categories', hint: 'Charger, battery, tyre, helmet ...' },
  { key: 'expenseCategories', title: 'Expense categories', hint: 'Rent, salaries, electricity ...' },
];

function ChipList({ listKey, title, hint }: { listKey: ListKey; title: string; hint: string }) {
  const { settings } = useShowroom();
  const { save, busy } = useSave();
  const items = settings[listKey];
  const [adding, setAdding] = useState('');
  const [editing, setEditing] = useState<{ index: number; value: string } | null>(null);

  const commit = async (next: string[]) => {
    await save({ [listKey]: next } as Partial<ShowroomSettings>, `${title} saved`);
  };
  const exists = (v: string, except = -1) => items.some((x, i) => i !== except && x.toLowerCase() === v.toLowerCase());

  const add = async () => {
    const v = adding.trim();
    if (!v) return;
    if (exists(v)) {
      toast.error(`${v} is already in the list.`);
      return;
    }
    await commit([...items, v]);
    setAdding('');
  };

  const rename = async () => {
    if (!editing) return;
    const v = editing.value.trim();
    if (!v || v === items[editing.index]) {
      setEditing(null);
      return;
    }
    if (exists(v, editing.index)) {
      toast.error(`${v} is already in the list.`);
      return;
    }
    await commit(items.map((x, i) => (i === editing.index ? v : x)));
    setEditing(null);
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>{hint}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {items.length === 0 && <span className="text-sm text-muted-foreground">Empty</span>}
          {items.map((item, i) =>
            editing?.index === i ? (
              <Input
                key={i}
                autoFocus
                value={editing.value}
                className="h-7 w-40"
                onChange={(e) => setEditing({ index: i, value: e.target.value })}
                onBlur={() => void rename()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void rename();
                  if (e.key === 'Escape') setEditing(null);
                }}
              />
            ) : (
              <Badge key={i} variant="secondary" className="gap-1 py-1 pl-2.5 pr-1 text-sm font-normal">
                <button type="button" onClick={() => setEditing({ index: i, value: item })} title="Rename">
                  {item}
                </button>
                <button
                  type="button"
                  className="rounded-full p-0.5 hover:bg-destructive/20 hover:text-destructive"
                  disabled={busy}
                  onClick={() => void commit(items.filter((_, idx) => idx !== i))}
                  title="Remove"
                >
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            )
          )}
        </div>
        <div className="flex gap-2">
          <Input
            value={adding}
            onChange={(e) => setAdding(e.target.value)}
            placeholder={`Add to ${title.toLowerCase()}`}
            className="max-w-xs"
            onKeyDown={(e) => {
              if (e.key === 'Enter') void add();
            }}
          />
          <Button variant="outline" size="sm" onClick={() => void add()} disabled={busy || !adding.trim()}>
            <Plus className="mr-1 h-4 w-4" /> Add
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export function ListsTab() {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {LISTS.map((l) => (
        <ChipList key={l.key} listKey={l.key} title={l.title} hint={l.hint} />
      ))}
    </div>
  );
}

/** Registration and plate charges, installment defaults and stock aging. */
export function SalesDefaultsTab() {
  const { settings } = useShowroom();
  const { save, busy } = useSave();
  const [registrationFee, setRegistrationFee] = useState(settings.registrationFee);
  const [plateCharge, setPlateCharge] = useState(settings.plateCharge);
  const [agingDays, setAgingDays] = useState(settings.agingDays);
  const [inst, setInst] = useState<InstallmentDefaults>({ ...settings.installment });
  const set = (patch: Partial<InstallmentDefaults>) => setInst((i) => ({ ...i, ...patch }));

  const examplePrice = 275000;
  const down = Math.round((examplePrice * inst.downPaymentPct) / 100);
  const example = previewPlan({
    price: examplePrice,
    downPayment: down,
    count: Math.max(1, inst.count || 1),
    frequency: inst.frequency,
    markupPct: inst.markupPct,
    firstDueDate: addPeriods(todayStr(), 1, inst.frequency),
  });

  const submit = () => {
    if (inst.downPaymentPct < 0 || inst.downPaymentPct > 100) {
      toast.error('Down payment must be between 0 and 100%.');
      return;
    }
    if (!(inst.count >= 1)) {
      toast.error('Number of installments must be at least 1.');
      return;
    }
    void save({
      registrationFee: Math.max(0, registrationFee || 0),
      plateCharge: Math.max(0, plateCharge || 0),
      agingDays: Math.max(1, Math.floor(agingDays || 90)),
      installment: { ...inst, count: Math.floor(inst.count), graceDays: Math.max(0, Math.floor(inst.graceDays || 0)) },
    });
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Registration and number plate</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
          <Field label="Registration fee (Rs)">
            <NumberInput value={registrationFee} onChange={setRegistrationFee} min={0} />
          </Field>
          <Field label="Number plate charge (Rs)">
            <NumberInput value={plateCharge} onChange={setPlateCharge} min={0} />
          </Field>
          <Field label="Stock aging warning (days)">
            <NumberInput value={agingDays} onChange={setAgingDays} min={1} step={1} />
          </Field>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Installment plan defaults</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Down payment (%)">
              <NumberInput value={inst.downPaymentPct} onChange={(n) => set({ downPaymentPct: n })} min={0} />
            </Field>
            <Field label="Number of installments">
              <NumberInput value={inst.count} onChange={(n) => set({ count: n })} min={1} step={1} />
            </Field>
            <Field label="Frequency">
              <Select value={inst.frequency} onValueChange={(v) => set({ frequency: v as InstallmentDefaults['frequency'] })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="monthly">Monthly</SelectItem>
                  <SelectItem value="weekly">Weekly</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="Markup (%)" hint="0 = no markup">
              <NumberInput value={inst.markupPct} onChange={(n) => set({ markupPct: n })} min={0} />
            </Field>
          </div>
          <div className="rounded-lg border p-3">
            <label className="flex items-center gap-2 text-sm font-medium">
              <Switch checked={inst.lateFeeEnabled} onCheckedChange={(v) => set({ lateFeeEnabled: v })} /> Charge a late fee on overdue installments
            </label>
            {inst.lateFeeEnabled && (
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <Field label="Late fee type">
                  <Select value={inst.lateFeeType} onValueChange={(v) => set({ lateFeeType: v as InstallmentDefaults['lateFeeType'] })}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="fixed">Fixed amount</SelectItem>
                      <SelectItem value="percent">% of the installment</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field label={inst.lateFeeType === 'percent' ? 'Late fee (%)' : 'Late fee (Rs)'}>
                  <NumberInput value={inst.lateFeeValue} onChange={(n) => set({ lateFeeValue: n })} min={0} />
                </Field>
                <Field label="Grace days">
                  <NumberInput value={inst.graceDays} onChange={(n) => set({ graceDays: n })} min={0} step={1} />
                </Field>
              </div>
            )}
            <p className="mt-2 text-xs text-muted-foreground">Charged once per overdue installment. Off by default, as agreed with the client.</p>
          </div>
          <p className="text-sm text-muted-foreground">
            Example on {rs(examplePrice)}: down payment {rs(down)}, then {example.schedule.length} {inst.frequency} installments of{' '}
            {rs(example.installmentAmount)}
            {example.markupAmount ? ` (markup ${rs(example.markupAmount)})` : ''}; customer pays {rs(example.grandTotal)} in all.
          </p>
        </CardContent>
      </Card>
      <div className="flex justify-end">
        <Button onClick={submit} disabled={busy}>
          <Save className="mr-1.5 h-4 w-4" /> Save
        </Button>
      </div>
    </div>
  );
}
