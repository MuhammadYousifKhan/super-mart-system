/**
 * The one list of tables and columns, shared by the app and the database script.
 *
 * - The cloud sync sends exactly these fields (camelCase here, snake_case in Postgres).
 * - scripts/gen-showroom-sql.ts writes SHOWROOM_SETUP.sql from this file, so the database and
 *   the app can never disagree about a column.
 *
 * Keep this file free of imports: it is also run by Node directly.
 */

export type PgType = 'text' | 'numeric' | 'integer' | 'boolean' | 'date' | 'timestamptz' | 'jsonb';

export interface ColumnDef {
  field: string;
  type: PgType;
  /** NOT NULL in the database. */
  required?: boolean;
}

export interface TableDef {
  name: string;
  columns: ColumnDef[];
  /** Rows are only ever inserted (receipts, activity log): no update or delete in the database. */
  insertOnly?: boolean;
  /** Unique among rows that are not deleted. */
  unique?: string[][];
  /** Extra indexes. */
  indexes?: string[][];
  /** Not downloaded in bulk: fetched when a screen needs it (photos and documents). */
  onDemand?: boolean;
  /**
   * Downloaded and kept on this device's disk, but not loaded into memory: read from disk when a
   * screen shows it. For tables that only grow and that no balance depends on (the activity log).
   */
  diskOnly?: boolean;
  /** Indexes of the copy on this device (for disk-only tables, which are searched on disk). */
  localIndexes?: string[];
}

const c = (field: string, type: PgType, required = false): ColumnDef => ({ field, type, required });

/** Columns every table has. */
const base: ColumnDef[] = [
  c('id', 'text', true),
  c('createdAt', 'timestamptz', true),
  c('updatedAt', 'timestamptz', true),
  c('isDeleted', 'boolean'),
];

export const TABLES: TableDef[] = [
  {
    name: 'settings',
    columns: [
      ...base,
      c('storeName', 'text'),
      c('tagline', 'text'),
      c('address', 'text'),
      c('phone', 'text'),
      c('email', 'text'),
      c('ntn', 'text'),
      c('logo', 'text'),
      c('invoiceFooter', 'text'),
      c('invoiceTerms', 'text'),
      c('printPaper', 'text'),
      c('printLanguage', 'text'),
      c('brands', 'jsonb'),
      c('categories', 'jsonb'),
      c('motorTypes', 'jsonb'),
      c('batteryChemistries', 'jsonb'),
      c('colors', 'jsonb'),
      c('partCategories', 'jsonb'),
      c('expenseCategories', 'jsonb'),
      c('registrationFee', 'numeric'),
      c('plateCharge', 'numeric'),
      c('installment', 'jsonb'),
      c('messaging', 'jsonb'),
      c('agingDays', 'integer'),
    ],
  },
  {
    name: 'branches',
    columns: [...base, c('name', 'text', true), c('address', 'text'), c('phone', 'text'), c('isActive', 'boolean')],
  },
  {
    name: 'accounts',
    columns: [
      ...base,
      c('name', 'text', true),
      c('type', 'text', true),
      c('details', 'text'),
      c('branchId', 'text'),
      c('openingBalance', 'numeric'),
      c('isActive', 'boolean'),
    ],
  },
  {
    name: 'models',
    columns: [
      ...base,
      c('brand', 'text', true),
      c('name', 'text', true),
      c('category', 'text'),
      c('motorPowerW', 'numeric'),
      c('motorType', 'text'),
      c('batteryChemistry', 'text'),
      c('batteryVoltageV', 'numeric'),
      c('batteryCapacityAh', 'numeric'),
      c('batteriesPerScooter', 'integer'),
      c('rangeKm', 'numeric'),
      c('topSpeedKmh', 'numeric'),
      c('chargingHours', 'numeric'),
      c('brakes', 'text'),
      c('wheelSize', 'text'),
      c('maxLoadKg', 'numeric'),
      c('warranty', 'jsonb'),
      c('defaultPurchasePrice', 'numeric'),
      c('salePrice', 'numeric'),
      c('colors', 'jsonb'),
      c('notes', 'text'),
      c('isActive', 'boolean'),
    ],
  },
  {
    name: 'units',
    columns: [
      ...base,
      c('modelId', 'text', true),
      c('motorNo', 'text', true),
      c('chassisNo', 'text', true),
      c('batterySerials', 'jsonb'),
      c('controllerSerial', 'text'),
      c('chargerSerial', 'text'),
      c('keyNo', 'text'),
      c('color', 'text'),
      c('year', 'integer'),
      c('condition', 'text'),
      c('purchaseCost', 'numeric'),
      c('extraCost', 'numeric'),
      c('salePrice', 'numeric'),
      c('supplierId', 'text'),
      c('purchaseInvoiceId', 'text'),
      c('tradeInId', 'text'),
      c('branchId', 'text'),
      c('status', 'text', true),
      c('saleId', 'text'),
      c('stockInDate', 'date'),
      c('notes', 'text'),
    ],
    unique: [['motorNo'], ['chassisNo']],
    indexes: [['modelId'], ['status'], ['saleId']],
  },
  {
    name: 'parts',
    columns: [
      ...base,
      c('name', 'text', true),
      c('sku', 'text', true),
      c('barcode', 'text'),
      c('category', 'text'),
      c('unitCost', 'numeric'),
      c('salePrice', 'numeric'),
      c('minQty', 'numeric'),
      c('warrantyMonths', 'numeric'),
      c('openingQty', 'numeric'),
      c('notes', 'text'),
      c('isActive', 'boolean'),
    ],
    unique: [['sku']],
  },
  {
    name: 'part_adjustments',
    columns: [
      ...base,
      c('partId', 'text', true),
      c('qtyChange', 'numeric', true),
      c('reason', 'text'),
      c('date', 'date'),
      c('branchId', 'text'),
      c('userId', 'text'),
      c('userName', 'text'),
    ],
    indexes: [['partId']],
  },
  {
    name: 'suppliers',
    columns: [
      ...base,
      c('name', 'text', true),
      c('company', 'text'),
      c('phone', 'text'),
      c('address', 'text'),
      c('ntn', 'text'),
      c('openingBalance', 'numeric'),
      c('notes', 'text'),
      c('isActive', 'boolean'),
    ],
  },
  {
    name: 'customers',
    columns: [
      ...base,
      c('name', 'text', true),
      c('fatherName', 'text'),
      c('phone', 'text'),
      c('cnic', 'text'),
      c('address', 'text'),
      c('openingBalance', 'numeric'),
      c('notes', 'text'),
      c('branchId', 'text'),
      c('isActive', 'boolean'),
    ],
    indexes: [['phone'], ['cnic']],
  },
  {
    name: 'purchase_invoices',
    columns: [
      ...base,
      c('number', 'text', true),
      c('supplierId', 'text', true),
      c('supplierInvoiceNo', 'text'),
      c('date', 'date'),
      c('paymentTerms', 'text'),
      c('dueDate', 'date'),
      c('branchId', 'text'),
      c('lines', 'jsonb'),
      c('extraCosts', 'jsonb'),
      c('extraCostsPaidTo', 'text'),
      c('extraCostsAccountId', 'text'),
      c('subtotal', 'numeric'),
      c('extraCostTotal', 'numeric'),
      c('total', 'numeric'),
      c('notes', 'text'),
      c('status', 'text'),
      c('cancelReason', 'text'),
      c('userId', 'text'),
      c('userName', 'text'),
    ],
    indexes: [['supplierId'], ['date']],
  },
  {
    name: 'purchase_returns',
    columns: [
      ...base,
      c('number', 'text', true),
      c('supplierId', 'text', true),
      c('date', 'date'),
      c('branchId', 'text'),
      c('unitIds', 'jsonb'),
      c('partLines', 'jsonb'),
      c('amount', 'numeric'),
      c('reason', 'text'),
      c('userId', 'text'),
      c('userName', 'text'),
    ],
    indexes: [['supplierId']],
  },
  {
    name: 'sales',
    columns: [
      ...base,
      c('number', 'text', true),
      c('date', 'timestamptz'),
      c('branchId', 'text'),
      c('customerId', 'text', true),
      c('salespersonId', 'text'),
      c('salespersonName', 'text'),
      c('paymentMode', 'text'),
      c('status', 'text'),
      c('lines', 'jsonb'),
      c('subtotal', 'numeric'),
      c('discount', 'numeric'),
      c('chargesTotal', 'numeric'),
      c('markupAmount', 'numeric'),
      c('total', 'numeric'),
      c('tradeInId', 'text'),
      c('tradeInValue', 'numeric'),
      c('bookingModelId', 'text'),
      c('bookingColor', 'text'),
      c('deliveredAt', 'timestamptz'),
      c('promisedDate', 'date'),
      c('plan', 'jsonb'),
      c('registrationId', 'text'),
      c('notes', 'text'),
      c('returnInfo', 'jsonb'),
      c('cancelInfo', 'jsonb'),
    ],
    indexes: [['customerId'], ['date'], ['status']],
  },
  {
    name: 'installments',
    columns: [
      ...base,
      c('saleId', 'text', true),
      c('customerId', 'text'),
      c('seq', 'integer'),
      c('dueDate', 'date'),
      c('amount', 'numeric'),
      c('lateFee', 'numeric'),
      c('lateFeeAssessedAt', 'timestamptz'),
    ],
    indexes: [['saleId'], ['dueDate']],
  },
  {
    name: 'trade_ins',
    columns: [
      ...base,
      c('saleId', 'text'),
      c('customerId', 'text'),
      c('modelId', 'text'),
      c('motorNo', 'text'),
      c('chassisNo', 'text'),
      c('color', 'text'),
      c('year', 'integer'),
      c('conditionNotes', 'text'),
      c('agreedValue', 'numeric'),
      c('unitId', 'text'),
      c('date', 'timestamptz'),
    ],
  },
  {
    name: 'registrations',
    columns: [
      ...base,
      c('saleId', 'text', true),
      c('customerId', 'text'),
      c('unitId', 'text'),
      c('registrationFee', 'numeric'),
      c('plateCharge', 'numeric'),
      c('status', 'text'),
      c('registrationNo', 'text'),
      c('plateNo', 'text'),
      c('appliedDate', 'date'),
      c('receivedDate', 'date'),
      c('handedDate', 'date'),
      c('notes', 'text'),
    ],
    indexes: [['status']],
  },
  {
    name: 'warranty_claims',
    columns: [
      ...base,
      c('number', 'text', true),
      c('date', 'date', true),
      c('branchId', 'text'),
      c('userId', 'text'),
      c('userName', 'text'),
      c('unitId', 'text'),
      c('saleId', 'text'),
      c('customerId', 'text'),
      c('kind', 'text'),
      c('partId', 'text'),
      c('qty', 'numeric'),
      c('part', 'text'),
      c('issue', 'text'),
      c('odometerKm', 'numeric'),
      c('inWarranty', 'boolean'),
      c('coverageNote', 'text'),
      c('accepted', 'boolean'),
      c('status', 'text'),
      c('supplierId', 'text'),
      c('supplierRef', 'text'),
      c('sentToSupplierDate', 'date'),
      c('resolution', 'text'),
      c('resolutionNotes', 'text'),
      c('oldSerial', 'text'),
      c('newSerial', 'text'),
      c('resolvedDate', 'date'),
      c('closedDate', 'date'),
      c('notes', 'text'),
    ],
    indexes: [['status'], ['unitId']],
  },
  {
    name: 'payments',
    insertOnly: true,
    columns: [
      ...base,
      c('receiptNo', 'text', true),
      c('date', 'timestamptz', true),
      c('branchId', 'text'),
      c('userId', 'text'),
      c('userName', 'text'),
      c('direction', 'text', true),
      c('partyType', 'text', true),
      c('partyId', 'text', true),
      c('kind', 'text', true),
      c('saleId', 'text'),
      c('purchaseInvoiceId', 'text'),
      c('amount', 'numeric', true),
      c('splits', 'jsonb'),
      c('allocations', 'jsonb'),
      c('note', 'text'),
      c('reversalOfId', 'text'),
      c('reversalReason', 'text'),
    ],
    indexes: [['partyId'], ['saleId'], ['date']],
  },
  {
    name: 'expenses',
    columns: [
      ...base,
      c('number', 'text', true),
      c('date', 'date', true),
      c('category', 'text'),
      c('amount', 'numeric', true),
      c('accountId', 'text'),
      c('method', 'text'),
      c('unitId', 'text'),
      c('note', 'text'),
      c('branchId', 'text'),
      c('userId', 'text'),
      c('userName', 'text'),
    ],
    indexes: [['date']],
  },
  {
    name: 'recurring_expenses',
    columns: [
      ...base,
      c('category', 'text'),
      c('amount', 'numeric'),
      c('note', 'text'),
      c('dayOfMonth', 'integer'),
      c('accountId', 'text'),
      c('branchId', 'text'),
      c('isActive', 'boolean'),
      c('lastPostedMonth', 'text'),
    ],
  },
  {
    name: 'audit_log',
    insertOnly: true,
    diskOnly: true,
    localIndexes: ['at', 'recordId', 'userName', 'entity', 'action', '[userName+at]', '[entity+at]', '[action+at]'],
    columns: [
      ...base,
      c('at', 'timestamptz', true),
      c('userId', 'text'),
      c('userName', 'text'),
      c('action', 'text'),
      c('entity', 'text'),
      c('recordId', 'text'),
      c('summary', 'text'),
      c('before', 'jsonb'),
      c('after', 'jsonb'),
    ],
    indexes: [['at']],
  },
  {
    name: 'messages',
    columns: [
      ...base,
      c('channel', 'text'),
      c('recipient', 'text'),
      c('customerId', 'text'),
      c('text', 'text'),
      c('status', 'text'),
      c('relatedType', 'text'),
      c('relatedId', 'text'),
      c('userName', 'text'),
    ],
  },
  {
    name: 'attachments',
    onDemand: true,
    columns: [
      ...base,
      c('ownerType', 'text', true),
      c('ownerId', 'text', true),
      c('kind', 'text'),
      c('name', 'text'),
      c('mimeType', 'text'),
      c('dataUrl', 'text'),
    ],
    indexes: [['ownerType', 'ownerId']],
  },
];

export const TABLE_BY_NAME: Record<string, TableDef> = Object.fromEntries(TABLES.map((t) => [t.name, t]));

/** Tables downloaded in bulk to this device. */
export const SYNCED_TABLES = TABLES.filter((t) => !t.onDemand).map((t) => t.name);

/** Of those, the tables held in memory (everything the balances are worked out from). */
export const MEMORY_TABLES = TABLES.filter((t) => !t.onDemand && !t.diskOnly).map((t) => t.name);

/** camelCase field -> snake_case column. */
export function toColumn(field: string): string {
  return field.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`);
}

/** Bump when SHOWROOM_SETUP.sql changes in a way the app depends on. */
export const SHOWROOM_SCHEMA_VERSION = 2;
