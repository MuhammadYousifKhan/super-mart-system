/**
 * Stock-in grid helpers: blank rows, the Excel template and the Excel import check.
 * The import reports every problem and adds nothing until the file is clean (spec: "Excel import").
 */
import { cellList, cellNum, cellText, downloadXlsx, readTable } from '@/lib/showroom/excel';
import { normSerial, todayStr } from '@/lib/showroom/format';
import type { ScooterModel, ScooterUnit } from '@/types/showroom';

export interface UnitRowInput {
  key: string;
  motorNo: string;
  chassisNo: string;
  batterySerials: string[];
  controllerSerial: string;
  chargerSerial: string;
  keyNo: string;
  color: string;
  year: number;
  salePrice?: number;
}

let counter = 0;
export const rowKey = () => `r${Date.now().toString(36)}${(counter++).toString(36)}`;

export function blankRow(model?: ScooterModel): UnitRowInput {
  return {
    key: rowKey(),
    motorNo: '',
    chassisNo: '',
    batterySerials: Array.from({ length: Math.max(1, model?.batteriesPerScooter || 1) }, () => ''),
    controllerSerial: '',
    chargerSerial: '',
    keyNo: '',
    color: model?.colors.length === 1 ? model.colors[0] : '',
    year: new Date().getFullYear(),
  };
}

export const isBlankRow = (r: UnitRowInput) =>
  !r.motorNo.trim() && !r.chassisNo.trim() && r.batterySerials.every((b) => !b.trim()) && !r.controllerSerial.trim() && !r.chargerSerial.trim() && !r.keyNo.trim();

/** Grid columns in order (also the order pasted Excel cells fill). */
export function gridColumns(batteries: number): string[] {
  return [
    'motorNo',
    'chassisNo',
    ...Array.from({ length: batteries }, (_, i) => `battery${i}`),
    'controllerSerial',
    'chargerSerial',
    'keyNo',
    'color',
    'year',
    'salePrice',
  ];
}

/** Writes one pasted/typed cell into a row by column name. */
export function setCell(row: UnitRowInput, col: string, value: string): UnitRowInput {
  const v = value.trim();
  if (col.startsWith('battery')) {
    const i = Number(col.slice(7));
    const serials = [...row.batterySerials];
    serials[i] = v;
    return { ...row, batterySerials: serials };
  }
  if (col === 'year') return { ...row, year: Number(v) || row.year };
  if (col === 'salePrice') {
    const n = Number(v.replace(/[^\d.]/g, ''));
    return { ...row, salePrice: v && Number.isFinite(n) ? n : undefined };
  }
  return { ...row, [col]: v };
}

const COLUMNS = {
  model: ['model', 'brand model', 'scooter', 'scooter model'],
  motorNo: ['motor number', 'motor no', 'motor'],
  chassisNo: ['chassis number', 'chassis no', 'chassis', 'frame number', 'frame no'],
  batterySerials: ['battery serial', 'battery serials', 'battery serial(s)', 'battery', 'battery no', 'battery number'],
  controllerSerial: ['controller serial', 'controller'],
  chargerSerial: ['charger serial', 'charger'],
  keyNo: ['key number', 'key no', 'key'],
  color: ['colour', 'color'],
  year: ['year', 'manufacturing year', 'model year'],
  cost: ['cost', 'unit cost', 'purchase cost', 'price'],
  salePrice: ['sale price', 'selling price'],
};

const HEADERS = ['Model', 'Motor number', 'Chassis number', 'Battery serial(s)', 'Controller serial', 'Charger serial', 'Key number', 'Colour', 'Year', 'Cost', 'Sale price'];

export async function downloadStockInTemplate(models: ScooterModel[]) {
  const m = models[0];
  const sample = m
    ? [
        `${m.brand} ${m.name}`,
        'MTR0001',
        'CHS0001',
        Array.from({ length: m.batteriesPerScooter || 1 }, (_, i) => `BAT000${i + 1}`).join(', '),
        '',
        '',
        '',
        m.colors[0] || 'Black',
        new Date().getFullYear(),
        m.defaultPurchasePrice || 0,
        m.salePrice || '',
      ]
    : ['Brand Model', 'MTR0001', 'CHS0001', 'BAT0001', '', '', '', 'Black', new Date().getFullYear(), 0, ''];
  const modelSheet = [['Model (copy into the Model column)', 'Batteries per scooter', 'Colours', 'Usual cost', 'Sale price'], ...models.map((x) => [`${x.brand} ${x.name}`, x.batteriesPerScooter, x.colors.join(', '), x.defaultPurchasePrice || '', x.salePrice])];
  await downloadXlsx(`stock-in-template-${todayStr()}`, [
    { name: 'Stock-in', rows: [HEADERS, sample], widths: [24, 18, 20, 26, 18, 18, 12, 12, 8, 12, 12] },
    { name: 'Models', rows: modelSheet, widths: [32, 20, 36, 14, 14] },
  ]);
}

export interface ImportedGroup {
  modelId: string;
  unitCost: number;
  rows: UnitRowInput[];
}

/**
 * Reads a stock-in Excel file. Every problem is returned; groups are empty unless the file is clean.
 * `taken` holds motor/chassis numbers already typed in the grid.
 */
export async function importStockInFile(
  file: File,
  models: ScooterModel[],
  existing: ScooterUnit[],
  taken: { motors: Set<string>; chassis: Set<string> }
): Promise<{ groups: ImportedGroup[]; errors: string[]; count: number }> {
  const { rows, missing } = await readTable(file, COLUMNS);
  const errors: string[] = [];
  const required = ['model', 'motorNo', 'chassisNo', 'color'] as const;
  const missingRequired = missing.filter((m) => (required as readonly string[]).includes(m));
  if (missingRequired.length) {
    return { groups: [], errors: [`Missing column(s): ${missingRequired.join(', ')}. Use the template.`], count: 0 };
  }
  if (!rows.length) return { groups: [], errors: ['The file has no rows.'], count: 0 };

  const byFull = new Map<string, ScooterModel>();
  const byName = new Map<string, ScooterModel[]>();
  for (const m of models) {
    byFull.set(`${m.brand} ${m.name}`.toLowerCase().replace(/\s+/g, ' '), m);
    const list = byName.get(m.name.toLowerCase()) || [];
    list.push(m);
    byName.set(m.name.toLowerCase(), list);
  }
  const existingMotor = new Set(existing.map((u) => normSerial(u.motorNo)));
  const existingChassis = new Set(existing.map((u) => normSerial(u.chassisNo)));
  const seenMotor = new Map<string, number>();
  const seenChassis = new Map<string, number>();
  const groups = new Map<string, ImportedGroup>();
  const thisYear = new Date().getFullYear();

  for (const r of rows) {
    const at = `Row ${r.rowNumber}`;
    const name = cellText(r.model).toLowerCase().replace(/\s+/g, ' ');
    let model = byFull.get(name);
    if (!model) {
      const list = byName.get(name) || [];
      if (list.length === 1) model = list[0];
      else if (list.length > 1) errors.push(`${at}: "${cellText(r.model)}" matches more than one brand; write "Brand Model".`);
    }
    if (!model && name && !(byName.get(name)?.length)) errors.push(`${at}: unknown model "${cellText(r.model)}". Add it under Stock > Models first.`);
    if (!name) errors.push(`${at}: model missing.`);

    const motor = normSerial(cellText(r.motorNo));
    const chassis = normSerial(cellText(r.chassisNo));
    if (!motor) errors.push(`${at}: motor number missing.`);
    if (!chassis) errors.push(`${at}: chassis number missing.`);
    if (motor && existingMotor.has(motor)) errors.push(`${at}: motor number ${motor} already exists in stock records.`);
    if (chassis && existingChassis.has(chassis)) errors.push(`${at}: chassis number ${chassis} already exists in stock records.`);
    if (motor && taken.motors.has(motor)) errors.push(`${at}: motor number ${motor} is already in the grid.`);
    if (chassis && taken.chassis.has(chassis)) errors.push(`${at}: chassis number ${chassis} is already in the grid.`);
    if (motor && seenMotor.has(motor)) errors.push(`${at}: motor number ${motor} repeats row ${seenMotor.get(motor)}.`);
    if (chassis && seenChassis.has(chassis)) errors.push(`${at}: chassis number ${chassis} repeats row ${seenChassis.get(chassis)}.`);
    if (motor) seenMotor.set(motor, r.rowNumber);
    if (chassis) seenChassis.set(chassis, r.rowNumber);

    const batteries = cellList(r.batterySerials).map(normSerial).filter(Boolean);
    const needed = model?.batteriesPerScooter || 1;
    if (batteries.length < needed) errors.push(`${at}: ${needed} battery serial number(s) needed, found ${batteries.length}.`);

    let colour = cellText(r.color);
    if (!colour) errors.push(`${at}: colour missing.`);
    else if (model?.colors.length) {
      const match = model.colors.find((c) => c.toLowerCase() === colour.toLowerCase());
      if (!match) errors.push(`${at}: colour "${colour}" is not one of ${model.brand} ${model.name}'s colours (${model.colors.join(', ')}).`);
      else colour = match;
    }

    const yearText = cellText(r.year);
    const year = yearText ? cellNum(r.year) : NaN;
    if (!yearText) errors.push(`${at}: year missing.`);
    else if (!Number.isInteger(year) || year < 2000 || year > thisYear + 1) errors.push(`${at}: year "${yearText}" is not valid.`);

    const costText = cellText(r.cost);
    let cost = costText ? cellNum(r.cost) : model?.defaultPurchasePrice ?? NaN;
    if (costText && (!Number.isFinite(cost) || cost < 0)) errors.push(`${at}: cost "${costText}" is not a number.`);
    else if (!Number.isFinite(cost)) errors.push(`${at}: cost missing (and the model has no usual cost).`);
    cost = Number.isFinite(cost) ? cost : 0;

    const saleText = cellText(r.salePrice);
    const salePrice = saleText ? cellNum(r.salePrice) : undefined;
    if (saleText && !Number.isFinite(salePrice)) errors.push(`${at}: sale price "${saleText}" is not a number.`);

    if (!model) continue;
    const key = `${model.id}|${cost}`;
    if (!groups.has(key)) groups.set(key, { modelId: model.id, unitCost: cost, rows: [] });
    const serials = [...batteries];
    while (serials.length < needed) serials.push('');
    groups.get(key)!.rows.push({
      key: rowKey(),
      motorNo: motor,
      chassisNo: chassis,
      batterySerials: serials,
      controllerSerial: normSerial(cellText(r.controllerSerial)),
      chargerSerial: normSerial(cellText(r.chargerSerial)),
      keyNo: cellText(r.keyNo),
      color: colour,
      year: Number.isFinite(year) ? year : thisYear,
      salePrice: salePrice !== undefined && Number.isFinite(salePrice) ? salePrice : undefined,
    });
  }
  return { groups: errors.length ? [] : [...groups.values()], errors, count: rows.length };
}
