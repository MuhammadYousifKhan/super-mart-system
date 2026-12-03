import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Bike, CheckCircle2, Download, FileSpreadsheet, Loader2, Package, Truck, Upload, Users, Wrench, X } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/contexts/useAuth';
import { useShowroom } from '@/contexts/useShowroom';
import { Page, PageHeader } from '@/components/showroom/common';
import { cellList, cellNum, cellText, downloadXlsx, readTable, type Cell } from '@/lib/showroom/excel';
import { formatCnic, normSerial, rs } from '@/lib/showroom/format';
import type { Customer, Part, ScooterModel, Supplier, UnitCondition, WarrantyTerm } from '@/types/showroom';

// ------------------------------------------------------------------
// A generic import: template, reading, checking every row, then saving all at once.
// ------------------------------------------------------------------

interface ColSpec {
  field: string;
  header: string;
  aliases?: string[];
  required?: boolean;
  note: string;
  sample: string | number;
}

interface RowError {
  row: number;
  column: string;
  message: string;
}

type SheetRow = Record<string, Cell> & { rowNumber: number };

interface Checked<V> {
  values: V[];
  previews: string[][];
  errors: RowError[];
}

interface ImportSpec<V> {
  id: string;
  title: string;
  description: ReactNode;
  icon: ReactNode;
  fileName: string;
  columns: ColSpec[];
  previewHeaders: string[];
  check: (rows: SheetRow[]) => Checked<V>;
  run: (values: V[]) => Promise<number>;
}

/** Collects errors while reading cells. */
function rowReader(row: SheetRow, errors: RowError[], cols: ColSpec[]) {
  const header = (field: string) => cols.find((c) => c.field === field)?.header || field;
  const err = (field: string, message: string) => errors.push({ row: row.rowNumber, column: header(field), message });
  const text = (field: string, required = false) => {
    const t = cellText(row[field]);
    if (required && !t) err(field, 'Required');
    return t;
  };
  const num = (field: string, opts: { required?: boolean; min?: number; integer?: boolean } = {}) => {
    const raw = cellText(row[field]);
    if (!raw) {
      if (opts.required) err(field, 'Required');
      return undefined;
    }
    const n = cellNum(row[field]);
    if (Number.isNaN(n)) {
      err(field, `"${raw}" is not a number`);
      return undefined;
    }
    if (opts.min !== undefined && n < opts.min) {
      err(field, `Must be ${opts.min} or more`);
      return undefined;
    }
    if (opts.integer && !Number.isInteger(n)) {
      err(field, 'Must be a whole number');
      return undefined;
    }
    return n;
  };
  return { err, text, num };
}

/** Phone numbers typed in Excel lose the leading 0 (3001234567): put it back. */
function fixPhone(t: string): string {
  const digits = t.replace(/\D/g, '');
  if (/^3\d{9}$/.test(digits)) return `0${digits}`;
  return t;
}

/** "Motor 24m 20000km; Battery 12+3m; Charger 3 months" -> warranty terms. */
function parseWarranty(text: string): WarrantyTerm[] | string {
  const terms: WarrantyTerm[] = [];
  for (const seg of text.split(/[;\n]+/).map((s) => s.trim()).filter(Boolean)) {
    const part = seg.match(/^[^\d]+/)?.[0].replace(/[:\-=]/g, ' ').trim();
    const mm = seg.match(/(\d+)\s*(?:\+\s*(\d+))?\s*(?:m\b|mo\b|mon|month)/i);
    const km = seg.match(/([\d,]+)\s*km/i);
    if (!part || !mm) return `Cannot read "${seg}". Write it like "Battery 12+3m 15000km".`;
    terms.push({
      part: part.replace(/\s+/g, ' '),
      months: Number(mm[1]),
      extraMonths: mm[2] ? Number(mm[2]) : undefined,
      km: km ? Number(km[1].replace(/,/g, '')) : undefined,
    });
  }
  return terms;
}

function ImportCard<V>({ spec, disabled }: { spec: ImportSpec<V>; disabled?: boolean }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<(Checked<V> & { count: number }) | null>(null);

  const template = async () => {
    try {
      await downloadXlsx(spec.fileName, [
        {
          name: 'Data',
          rows: [spec.columns.map((c) => c.header), spec.columns.map((c) => c.sample)],
          widths: spec.columns.map((c) => Math.max(14, c.header.length + 4)),
        },
        {
          name: 'Notes',
          rows: [['Column', 'Required', 'What to write'], ...spec.columns.map((c) => [c.header, c.required ? 'Yes' : 'No', c.note])],
          widths: [26, 10, 80],
        },
      ]);
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setFileName(file.name);
    try {
      const aliases: Record<string, string[]> = {};
      for (const c of spec.columns) aliases[c.field] = [c.header, ...(c.aliases || [])];
      const { rows, missing } = await readTable(file, aliases);
      const missingRequired = spec.columns.filter((c) => c.required && missing.includes(c.field));
      if (missingRequired.length) {
        setResult({
          values: [],
          previews: [],
          count: rows.length,
          errors: missingRequired.map((c) => ({ row: 1, column: c.header, message: 'Column not found in the header row (use the template)' })),
        });
        return;
      }
      if (!rows.length) {
        setResult({ values: [], previews: [], count: 0, errors: [{ row: 2, column: '-', message: 'The sheet has no data rows' }] });
        return;
      }
      setResult({ ...spec.check(rows as SheetRow[]), count: rows.length });
    } catch (err) {
      toast.error((err as Error).message);
      setResult(null);
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const run = async () => {
    if (!result || result.errors.length || !result.values.length) return;
    setBusy(true);
    try {
      const n = await spec.run(result.values);
      toast.success(`Imported ${n} row${n === 1 ? '' : 's'}: ${spec.title}`);
      setResult(null);
      setFileName('');
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const clean = result && result.errors.length === 0 && result.values.length > 0;

  return (
    <Card>
      <CardHeader className="space-y-1">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">{spec.icon}</div>
            <div>
              <CardTitle className="text-base">{spec.title}</CardTitle>
              <CardDescription>{spec.description}</CardDescription>
            </div>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => void template()}>
            <Download className="mr-1.5 h-4 w-4" /> Download template
          </Button>
          <Button variant="outline" size="sm" disabled={busy || disabled} onClick={() => inputRef.current?.click()}>
            {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Upload className="mr-1.5 h-4 w-4" />} Choose file
          </Button>
          <input ref={inputRef} type="file" accept=".xlsx,.csv" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
          {result && (
            <Button variant="ghost" size="sm" onClick={() => { setResult(null); setFileName(''); }}>
              <X className="mr-1 h-4 w-4" /> Clear
            </Button>
          )}
        </div>

        {result && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <FileSpreadsheet className="h-4 w-4 text-muted-foreground" />
              <span className="font-medium">{fileName}</span>
              <span className="text-muted-foreground">· {result.count} row{result.count === 1 ? '' : 's'} read</span>
              {result.errors.length ? (
                <Badge variant="outline" className="border-destructive/30 bg-destructive/10 text-destructive">
                  {result.errors.length} problem{result.errors.length === 1 ? '' : 's'}
                </Badge>
              ) : (
                <Badge variant="outline" className="border-success/30 bg-success/15 text-success">
                  <CheckCircle2 className="mr-1 h-3 w-3" /> Ready to import
                </Badge>
              )}
            </div>

            {result.errors.length > 0 && (
              <div className="rounded-lg border border-destructive/30">
                <div className="flex items-center gap-2 border-b border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  <AlertTriangle className="h-4 w-4" /> Fix these in the file and choose it again. Nothing is saved until the file is clean.
                </div>
                <div className="max-h-64 overflow-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-20">Row</TableHead>
                        <TableHead className="w-44">Column</TableHead>
                        <TableHead>Problem</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {result.errors.slice(0, 300).map((e, i) => (
                        <TableRow key={i}>
                          <TableCell className="tabular-nums">{e.row}</TableCell>
                          <TableCell>{e.column}</TableCell>
                          <TableCell>{e.message}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                {result.errors.length > 300 && <p className="px-3 py-2 text-xs text-muted-foreground">... and {result.errors.length - 300} more</p>}
              </div>
            )}

            {result.previews.length > 0 && (
              <div className="max-h-72 overflow-auto rounded-lg border">
                <Table>
                  <TableHeader className="sticky top-0 bg-muted">
                    <TableRow>
                      {spec.previewHeaders.map((h) => (
                        <TableHead key={h} className="whitespace-nowrap">
                          {h}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {result.previews.slice(0, 100).map((p, i) => (
                      <TableRow key={i}>
                        {p.map((v, j) => (
                          <TableCell key={j} className="whitespace-nowrap text-sm">
                            {v}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {result.previews.length > 100 && <p className="px-3 py-2 text-xs text-muted-foreground">Showing the first 100 of {result.previews.length} rows.</p>}
              </div>
            )}

            <Button onClick={() => void run()} disabled={!clean || busy}>
              {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Upload className="mr-1.5 h-4 w-4" />}
              Import {result.values.length} row{result.values.length === 1 ? '' : 's'}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ------------------------------------------------------------------
// The five imports
// ------------------------------------------------------------------

type OpeningUnit = {
  modelId: string;
  motorNo: string;
  chassisNo: string;
  batterySerials: string[];
  color: string;
  year: number;
  cost: number;
  salePrice?: number;
  condition?: UnitCondition;
  supplierId?: string;
  keyNo?: string;
};

export default function ImportData() {
  const { data, derived, settings, importModels, importOpeningUnits, importCustomers, importSuppliers, importParts } = useShowroom();
  const { can } = useAuth();
  const maxYear = new Date().getFullYear() + 1;

  const models = useMemo(() => data.models.filter((m) => !m.isDeleted), [data.models]);

  /** Finds a model by "Brand Name" or by name alone (when only one model has that name). */
  const findModel = useMemo(() => {
    const full = new Map<string, ScooterModel>();
    const byName = new Map<string, ScooterModel[]>();
    const key = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
    for (const m of models) {
      full.set(key(`${m.brand} ${m.name}`), m);
      const list = byName.get(key(m.name)) || [];
      list.push(m);
      byName.set(key(m.name), list);
    }
    return (text: string): ScooterModel | string => {
      const k = key(text);
      if (full.has(k)) return full.get(k)!;
      const list = byName.get(k) || [];
      if (list.length === 1) return list[0];
      if (list.length > 1) return `"${text}" matches ${list.length} models: write the brand too`;
      return `Unknown model "${text}". Add it first (Scooter models import or Stock > Models).`;
    };
  }, [models]);

  const modelSpec: ImportSpec<Partial<ScooterModel>> = {
    id: 'models',
    title: 'Scooter models',
    description: 'Specs entered once per model: brand, motor, battery, range, warranty and price.',
    icon: <Bike className="h-5 w-5" />,
    fileName: 'template-scooter-models',
    columns: [
      { field: 'brand', header: 'Brand', required: true, note: `e.g. ${settings.brands.slice(0, 4).join(', ')}`, sample: 'DemoRide' },
      { field: 'name', header: 'Model name', aliases: ['model', 'name'], required: true, note: 'e.g. S1 Air', sample: 'City 500' },
      { field: 'category', header: 'Category', note: settings.categories.join(', '), sample: 'Scooter' },
      { field: 'motorPowerW', header: 'Motor power (W)', aliases: ['motor power', 'watts', 'power'], note: 'Watts, number only', sample: 500 },
      { field: 'motorType', header: 'Motor type', note: settings.motorTypes.join(', '), sample: 'BLDC hub' },
      { field: 'batteryChemistry', header: 'Battery chemistry', aliases: ['battery type', 'chemistry'], note: settings.batteryChemistries.join(', '), sample: 'Graphene' },
      { field: 'batteryVoltageV', header: 'Battery voltage (V)', aliases: ['voltage'], note: 'e.g. 48, 60, 72', sample: 48 },
      { field: 'batteryCapacityAh', header: 'Battery capacity (Ah)', aliases: ['capacity', 'ah'], note: 'e.g. 26, 38', sample: 26 },
      { field: 'batteriesPerScooter', header: 'Batteries per scooter', aliases: ['batteries', 'battery count'], note: '1 or 2 (removable/dual). Default 1', sample: 1 },
      { field: 'rangeKm', header: 'Range (km)', aliases: ['range'], note: 'Claimed range', sample: 60 },
      { field: 'topSpeedKmh', header: 'Top speed (km/h)', aliases: ['top speed', 'speed'], note: 'km/h', sample: 45 },
      { field: 'chargingHours', header: 'Charging time (h)', aliases: ['charging time', 'charging hours'], note: 'Hours', sample: 6 },
      { field: 'brakes', header: 'Brakes', note: 'Text', sample: 'Front disc / rear drum' },
      { field: 'wheelSize', header: 'Wheel size', note: 'Text', sample: '10 in' },
      { field: 'maxLoadKg', header: 'Max load (kg)', aliases: ['max load'], note: 'kg', sample: 150 },
      { field: 'colors', header: 'Colours', aliases: ['colors', 'colour', 'color'], note: 'The colours this model comes in, separated by commas', sample: 'Black, White, Red' },
      { field: 'warranty', header: 'Warranty', note: 'Per part, separated by ";". Months with "m", optional extra months with "+", optional km. e.g. Motor 24m 20000km; Battery 12+3m; Charger 3m', sample: 'Motor 24m 20000km; Battery 12+3m; Charger 3m' },
      { field: 'defaultPurchasePrice', header: 'Purchase price', aliases: ['default purchase price', 'cost'], note: 'Usual cost from the supplier (optional)', sample: 118000 },
      { field: 'salePrice', header: 'Sale price', aliases: ['price'], required: true, note: 'Default sale price, Rs', sample: 145000 },
    ],
    previewHeaders: ['Brand', 'Model', 'Category', 'Motor', 'Battery', 'Range', 'Colours', 'Warranty', 'Sale price'],
    check: (rows) => {
      const out: Checked<Partial<ScooterModel>> = { values: [], previews: [], errors: [] };
      const seen = new Map<string, number>();
      const existing = new Set(models.map((m) => `${m.brand} ${m.name}`.toLowerCase()));
      for (const row of rows) {
        const r = rowReader(row, out.errors, modelSpec.columns);
        const brand = r.text('brand', true);
        const name = r.text('name', true);
        const key = `${brand} ${name}`.toLowerCase();
        if (brand && name) {
          if (existing.has(key)) r.err('name', `${brand} ${name} already exists`);
          else if (seen.has(key)) r.err('name', `Repeated (row ${seen.get(key)})`);
          seen.set(key, row.rowNumber);
        }
        const warrantyText = r.text('warranty');
        let warranty: WarrantyTerm[] = [];
        if (warrantyText) {
          const w = parseWarranty(warrantyText);
          if (typeof w === 'string') r.err('warranty', w);
          else warranty = w;
        }
        const m: Partial<ScooterModel> = {
          brand,
          name,
          category: r.text('category') || 'Scooter',
          motorPowerW: r.num('motorPowerW', { min: 0 }),
          motorType: r.text('motorType') || undefined,
          batteryChemistry: r.text('batteryChemistry') || undefined,
          batteryVoltageV: r.num('batteryVoltageV', { min: 0 }),
          batteryCapacityAh: r.num('batteryCapacityAh', { min: 0 }),
          batteriesPerScooter: r.num('batteriesPerScooter', { min: 1, integer: true }) ?? 1,
          rangeKm: r.num('rangeKm', { min: 0 }),
          topSpeedKmh: r.num('topSpeedKmh', { min: 0 }),
          chargingHours: r.num('chargingHours', { min: 0 }),
          brakes: r.text('brakes') || undefined,
          wheelSize: r.text('wheelSize') || undefined,
          maxLoadKg: r.num('maxLoadKg', { min: 0 }),
          colors: cellList(row.colors),
          warranty,
          defaultPurchasePrice: r.num('defaultPurchasePrice', { min: 0 }),
          salePrice: r.num('salePrice', { required: true, min: 0 }) ?? 0,
        };
        out.values.push(m);
        out.previews.push([
          brand,
          name,
          m.category || '',
          m.motorPowerW ? `${m.motorPowerW}W` : '',
          [m.batteryVoltageV && `${m.batteryVoltageV}V`, m.batteryCapacityAh && `${m.batteryCapacityAh}Ah`, m.batteryChemistry, (m.batteriesPerScooter || 1) > 1 && `x${m.batteriesPerScooter}`].filter(Boolean).join(' '),
          m.rangeKm ? `${m.rangeKm} km` : '',
          (m.colors || []).join(', '),
          warranty.map((w) => `${w.part} ${w.months}${w.extraMonths ? `+${w.extraMonths}` : ''}m${w.km ? ` ${w.km}km` : ''}`).join('; '),
          rs(m.salePrice || 0),
        ]);
      }
      return out;
    },
    run: (values) => importModels(values),
  };

  const unitSpec: ImportSpec<OpeningUnit> = {
    id: 'units',
    title: 'Opening stock (scooters)',
    description: 'Scooters already in the showroom when you start using the system. One row per scooter.',
    icon: <Package className="h-5 w-5" />,
    fileName: 'template-opening-stock',
    columns: [
      { field: 'model', header: 'Model', aliases: ['model name', 'brand model'], required: true, note: 'Brand and model name exactly as in the system, e.g. "DemoRide City 500"', sample: models[0] ? `${models[0].brand} ${models[0].name}` : 'DemoRide City 500' },
      { field: 'motorNo', header: 'Motor number', aliases: ['motor no', 'motor'], required: true, note: 'Unique', sample: 'MTR000101' },
      { field: 'chassisNo', header: 'Chassis number', aliases: ['chassis no', 'chassis', 'frame number', 'frame no'], required: true, note: 'Unique', sample: 'CHS000101' },
      { field: 'batterySerials', header: 'Battery serial(s)', aliases: ['battery serials', 'battery serial', 'battery'], required: true, note: 'One per battery; separate two serials with a comma', sample: 'BAT000101' },
      { field: 'color', header: 'Colour', aliases: ['color'], required: true, note: "One of the model's colours", sample: models[0]?.colors[0] || 'Black' },
      { field: 'year', header: 'Year', aliases: ['manufacturing year', 'model year'], required: true, note: 'Manufacturing year', sample: new Date().getFullYear() },
      { field: 'cost', header: 'Cost', aliases: ['purchase cost', 'cost price'], required: true, note: 'What the scooter cost the shop, Rs (drives profit per scooter)', sample: 118000 },
      { field: 'salePrice', header: 'Sale price', aliases: ['price'], note: "Leave empty to use the model's sale price", sample: '' },
      { field: 'condition', header: 'Condition', note: 'New or Used. Empty = New', sample: 'New' },
      { field: 'keyNo', header: 'Key number', aliases: ['key no', 'key'], note: 'Optional', sample: '' },
      { field: 'supplier', header: 'Supplier', aliases: ['supplier name'], note: 'Optional. Must match a supplier already in the system', sample: '' },
    ],
    previewHeaders: ['Model', 'Motor no.', 'Chassis no.', 'Battery serials', 'Colour', 'Year', 'Cost', 'Sale price', 'Condition'],
    check: (rows) => {
      const out: Checked<OpeningUnit> = { values: [], previews: [], errors: [] };
      const seen = new Map<string, number>();
      const suppliers = data.suppliers.filter((s) => !s.isDeleted);
      for (const row of rows) {
        const r = rowReader(row, out.errors, unitSpec.columns);
        const modelText = r.text('model', true);
        let model: ScooterModel | undefined;
        if (modelText) {
          const found = findModel(modelText);
          if (typeof found === 'string') r.err('model', found);
          else model = found;
        }
        const motorNo = normSerial(r.text('motorNo', true));
        const chassisNo = normSerial(r.text('chassisNo', true));
        for (const [field, value] of [['motorNo', motorNo], ['chassisNo', chassisNo]] as const) {
          if (!value) continue;
          const existing = derived.unitByNumber.get(value);
          if (existing) r.err(field, `${value} already exists (scooter ${existing.chassisNo})`);
          else if (seen.has(value)) r.err(field, `${value} is repeated (row ${seen.get(value)})`);
          seen.set(value, row.rowNumber);
        }
        const batterySerials = cellList(row.batterySerials).map(normSerial).filter(Boolean);
        if (cellText(row.batterySerials) && model && batterySerials.length < (model.batteriesPerScooter || 1)) {
          r.err('batterySerials', `${model.name} has ${model.batteriesPerScooter} batteries: give ${model.batteriesPerScooter} serials`);
        } else if (!cellText(row.batterySerials)) {
          r.err('batterySerials', 'Required');
        }
        let color = r.text('color', true);
        if (color && model?.colors.length) {
          const match = model.colors.find((c) => c.toLowerCase() === color.toLowerCase());
          if (!match) r.err('color', `${model.name} comes in ${model.colors.join(', ')}`);
          else color = match;
        }
        const year = r.num('year', { required: true, integer: true });
        if (year !== undefined && (year < 2000 || year > maxYear)) r.err('year', `Year must be between 2000 and ${maxYear}`);
        const cost = r.num('cost', { required: true, min: 0 });
        const salePrice = r.num('salePrice', { min: 0 });
        const condText = r.text('condition').toLowerCase();
        let condition: UnitCondition = 'new';
        if (condText === 'used' || condText === 'old') condition = 'used';
        else if (condText && condText !== 'new') r.err('condition', 'Write New or Used');
        const supplierText = r.text('supplier');
        let supplierId: string | undefined;
        if (supplierText) {
          const s = suppliers.find((x) => x.name.toLowerCase() === supplierText.toLowerCase());
          if (!s) r.err('supplier', `No supplier named "${supplierText}". Add it first or leave empty.`);
          else supplierId = s.id;
        }
        out.values.push({
          modelId: model?.id || '',
          motorNo,
          chassisNo,
          batterySerials,
          color,
          year: year || 0,
          cost: cost || 0,
          salePrice,
          condition,
          supplierId,
          keyNo: r.text('keyNo') || undefined,
        });
        out.previews.push([
          model ? `${model.brand} ${model.name}` : modelText,
          motorNo,
          chassisNo,
          batterySerials.join(', '),
          color,
          year ? String(year) : '',
          rs(cost || 0),
          rs(salePrice ?? model?.salePrice ?? 0),
          condition === 'used' ? 'Used' : 'New',
        ]);
      }
      return out;
    },
    run: (values) => importOpeningUnits(values),
  };

  const customerSpec: ImportSpec<Pick<Customer, 'name' | 'phone' | 'cnic' | 'address' | 'fatherName' | 'openingBalance'>> = {
    id: 'customers',
    title: 'Customers with balances due',
    description: 'Existing customers and what they still owe from before this system.',
    icon: <Users className="h-5 w-5" />,
    fileName: 'template-customers',
    columns: [
      { field: 'name', header: 'Name', aliases: ['customer name', 'customer'], required: true, note: 'Full name', sample: 'Ali Raza' },
      { field: 'fatherName', header: 'Father name', aliases: ['father', 'so'], note: 'Optional', sample: 'Muhammad Raza' },
      { field: 'phone', header: 'Phone', aliases: ['mobile', 'phone number', 'contact'], note: '03XX-XXXXXXX', sample: '0301-1234567' },
      { field: 'cnic', header: 'CNIC', aliases: ['cnic number', 'nic', 'id card'], note: '13 digits, with or without dashes', sample: '35202-1234567-1' },
      { field: 'address', header: 'Address', note: 'Optional', sample: 'Model Town, Lahore' },
      { field: 'openingBalance', header: 'Balance due', aliases: ['balance', 'opening balance', 'dues', 'due'], note: 'What the customer owes now, Rs. A minus amount means the customer has paid in advance (credit).', sample: 25000 },
    ],
    previewHeaders: ['Name', 'Father name', 'Phone', 'CNIC', 'Address', 'Balance due'],
    check: (rows) => {
      const out: Checked<Pick<Customer, 'name' | 'phone' | 'cnic' | 'address' | 'fatherName' | 'openingBalance'>> = { values: [], previews: [], errors: [] };
      const existingCnic = new Map(data.customers.filter((c) => !c.isDeleted && c.cnic).map((c) => [c.cnic!, c.name]));
      const existingNamePhone = new Set(data.customers.filter((c) => !c.isDeleted).map((c) => `${c.name.toLowerCase()}|${c.phone.replace(/\D/g, '')}`));
      const seenCnic = new Map<string, number>();
      for (const row of rows) {
        const r = rowReader(row, out.errors, customerSpec.columns);
        const name = r.text('name', true);
        const phone = fixPhone(r.text('phone'));
        const cnicRaw = r.text('cnic');
        let cnic: string | undefined;
        if (cnicRaw) {
          const digits = cnicRaw.replace(/\D/g, '');
          if (digits.length !== 13) r.err('cnic', `"${cnicRaw}" is not 13 digits`);
          else {
            cnic = formatCnic(digits);
            if (existingCnic.has(cnic)) r.err('cnic', `Already in the system: ${existingCnic.get(cnic)}`);
            else if (seenCnic.has(cnic)) r.err('cnic', `Repeated (row ${seenCnic.get(cnic)})`);
            seenCnic.set(cnic, row.rowNumber);
          }
        }
        if (name && existingNamePhone.has(`${name.toLowerCase()}|${phone.replace(/\D/g, '')}`)) r.err('name', `${name} with this phone is already in the system`);
        const bal = r.num('openingBalance') ?? 0;
        out.values.push({ name, fatherName: r.text('fatherName') || undefined, phone, cnic, address: r.text('address') || undefined, openingBalance: bal });
        out.previews.push([name, r.text('fatherName'), phone, cnic || '', r.text('address'), bal < 0 ? `credit ${rs(-bal)}` : rs(bal)]);
      }
      return out;
    },
    run: (values) => importCustomers(values),
  };

  const supplierSpec: ImportSpec<Pick<Supplier, 'name' | 'phone' | 'company' | 'address' | 'ntn' | 'openingBalance'>> = {
    id: 'suppliers',
    title: 'Supplier balances',
    description: 'Suppliers and what you owe each of them today.',
    icon: <Truck className="h-5 w-5" />,
    fileName: 'template-suppliers',
    columns: [
      { field: 'name', header: 'Name', aliases: ['supplier name', 'supplier'], required: true, note: 'Supplier name', sample: 'DemoRide Distributors' },
      { field: 'company', header: 'Company', note: 'Optional', sample: 'DemoRide Pvt Ltd' },
      { field: 'phone', header: 'Phone', aliases: ['mobile', 'contact'], note: 'Optional', sample: '0300-0000001' },
      { field: 'address', header: 'Address', note: 'Optional', sample: 'Lahore' },
      { field: 'ntn', header: 'NTN', note: 'Optional', sample: '' },
      { field: 'openingBalance', header: 'Balance (we owe)', aliases: ['balance', 'opening balance', 'payable', 'we owe'], note: 'What the shop owes this supplier now, Rs. A minus amount means the supplier owes the shop.', sample: 450000 },
    ],
    previewHeaders: ['Name', 'Company', 'Phone', 'Address', 'NTN', 'We owe'],
    check: (rows) => {
      const out: Checked<Pick<Supplier, 'name' | 'phone' | 'company' | 'address' | 'ntn' | 'openingBalance'>> = { values: [], previews: [], errors: [] };
      const existing = new Set(data.suppliers.filter((s) => !s.isDeleted).map((s) => s.name.toLowerCase()));
      const seen = new Map<string, number>();
      for (const row of rows) {
        const r = rowReader(row, out.errors, supplierSpec.columns);
        const name = r.text('name', true);
        const key = name.toLowerCase();
        if (name) {
          if (existing.has(key)) r.err('name', `${name} is already in the system`);
          else if (seen.has(key)) r.err('name', `Repeated (row ${seen.get(key)})`);
          seen.set(key, row.rowNumber);
        }
        const bal = r.num('openingBalance') ?? 0;
        const phone = fixPhone(r.text('phone'));
        out.values.push({ name, company: r.text('company') || undefined, phone, address: r.text('address') || undefined, ntn: r.text('ntn') || undefined, openingBalance: bal });
        out.previews.push([name, r.text('company'), phone, r.text('address'), r.text('ntn'), rs(bal)]);
      }
      return out;
    },
    run: (values) => importSuppliers(values),
  };

  type PartRow = Pick<Part, 'name' | 'sku' | 'barcode' | 'category' | 'unitCost' | 'salePrice' | 'minQty' | 'openingQty'>;
  const partSpec: ImportSpec<PartRow> = {
    id: 'parts',
    title: 'Parts and accessories (opening stock)',
    description: 'Chargers, batteries, tyres, helmets and other quantity stock with what is on the shelf now.',
    icon: <Wrench className="h-5 w-5" />,
    fileName: 'template-parts',
    columns: [
      { field: 'name', header: 'Part name', aliases: ['name', 'item', 'item name'], required: true, note: 'e.g. 48V 3A charger', sample: '48V 3A charger' },
      { field: 'sku', header: 'SKU', aliases: ['code', 'item code'], required: true, note: 'Your own short code, unique', sample: 'CHG-48V' },
      { field: 'barcode', header: 'Barcode', aliases: ['ean'], note: 'Optional, unique (for scanning at the counter)', sample: '8960000000011' },
      { field: 'category', header: 'Category', note: settings.partCategories.join(', '), sample: 'Charger' },
      { field: 'unitCost', header: 'Cost', aliases: ['cost price', 'unit cost'], note: 'Cost per piece, Rs', sample: 3500 },
      { field: 'salePrice', header: 'Sale price', aliases: ['price'], note: 'Sale price per piece, Rs', sample: 5500 },
      { field: 'openingQty', header: 'Quantity', aliases: ['qty', 'stock', 'opening qty', 'opening stock'], note: 'Pieces on hand now', sample: 10 },
      { field: 'minQty', header: 'Low-stock level', aliases: ['min qty', 'minimum', 'reorder level', 'min'], note: 'Warn when stock falls to this', sample: 3 },
    ],
    previewHeaders: ['Name', 'SKU', 'Barcode', 'Category', 'Cost', 'Sale price', 'Qty', 'Low-stock'],
    check: (rows) => {
      const out: Checked<PartRow> = { values: [], previews: [], errors: [] };
      const parts = data.parts.filter((p) => !p.isDeleted);
      const skus = new Set(parts.map((p) => p.sku.toUpperCase()));
      const barcodes = new Set(parts.map((p) => p.barcode).filter(Boolean) as string[]);
      const seenSku = new Map<string, number>();
      const seenBarcode = new Map<string, number>();
      for (const row of rows) {
        const r = rowReader(row, out.errors, partSpec.columns);
        const name = r.text('name', true);
        const sku = r.text('sku', true).toUpperCase();
        if (sku) {
          if (skus.has(sku)) r.err('sku', `SKU ${sku} is already used`);
          else if (seenSku.has(sku)) r.err('sku', `Repeated (row ${seenSku.get(sku)})`);
          seenSku.set(sku, row.rowNumber);
        }
        const barcode = r.text('barcode') || undefined;
        if (barcode) {
          if (barcodes.has(barcode)) r.err('barcode', `Barcode ${barcode} is already used`);
          else if (seenBarcode.has(barcode)) r.err('barcode', `Repeated (row ${seenBarcode.get(barcode)})`);
          seenBarcode.set(barcode, row.rowNumber);
        }
        const v: PartRow = {
          name,
          sku,
          barcode,
          category: r.text('category') || 'Accessory',
          unitCost: r.num('unitCost', { min: 0 }) ?? 0,
          salePrice: r.num('salePrice', { min: 0 }) ?? 0,
          openingQty: r.num('openingQty', { min: 0 }) ?? 0,
          minQty: r.num('minQty', { min: 0 }) ?? 0,
        };
        out.values.push(v);
        out.previews.push([name, sku, barcode || '', v.category, rs(v.unitCost), rs(v.salePrice), String(v.openingQty), String(v.minQty)]);
      }
      return out;
    },
    run: (values) => importParts(values),
  };

  return (
    <Page>
      <PageHeader
        title="Excel import"
        icon={<FileSpreadsheet className="h-5 w-5" />}
      />
      <div className="mb-4 rounded-lg border bg-muted/40 px-4 py-3 text-sm">
        <p>
          <b>Order:</b> import scooter models first, then opening stock (it needs the models), then customers and suppliers. Download a template,
          fill it in Excel (keep the header row), and choose the file.
        </p>
        <p className="mt-1 text-muted-foreground">
          New scooters arriving from a supplier are not imported here: use{' '}
          {can.purchase ? (
            <Link to="/purchases/new" className="text-primary underline">
              Purchases &gt; New stock-in
            </Link>
          ) : (
            'Purchases > New stock-in'
          )}
          , which can fill its scooter grid from an Excel file and records the supplier invoice.
        </p>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <ImportCard spec={modelSpec} />
        <ImportCard spec={unitSpec} disabled={models.length === 0} />
        <ImportCard spec={customerSpec} />
        <ImportCard spec={supplierSpec} />
        <ImportCard spec={partSpec} />
      </div>
    </Page>
  );
}
