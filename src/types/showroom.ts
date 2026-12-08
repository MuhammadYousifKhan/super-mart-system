/**
 * Data model of the electric scooter showroom POS.
 *
 * Core rule (from the feature spec): every scooter is a unique unit with its own motor and chassis
 * numbers (serialised stock). Spare parts, chargers and accessories are ordinary quantity stock.
 *
 * Every row has an id, createdAt/updatedAt and an optional isDeleted flag. Rows are never removed:
 * deleting master data sets isDeleted, and money documents (payments) are never edited at all.
 * A mistake in a receipt is fixed with a reversal entry, so the cash book always matches.
 *
 * Balances (customer, supplier, cash/bank accounts), parts quantities, sale balances and
 * installment remainders are NOT stored: they are worked out from the documents
 * (see src/lib/showroom/derive.ts), so two PCs working at the same time can never get them wrong.
 */

export type Role = 'admin' | 'manager' | 'salesperson';

export interface BaseRow {
  id: string;
  createdAt: string; // ISO date-time
  updatedAt: string; // ISO date-time
  isDeleted?: boolean;
}

// ------------------------------------------------------------------
// Branches and money accounts
// ------------------------------------------------------------------

export interface Branch extends BaseRow {
  name: string;
  address?: string;
  phone?: string;
  isActive: boolean;
}

export type AccountType = 'cash' | 'bank' | 'wallet';

/** Where money is kept: cash in hand, a bank account, or a mobile wallet (JazzCash, Easypaisa). */
export interface Account extends BaseRow {
  name: string;
  type: AccountType;
  /** Account number / IBAN / wallet number, shown on screen only. */
  details?: string;
  branchId?: string;
  openingBalance: number;
  isActive: boolean;
}

export type PaymentMethod = 'cash' | 'bank' | 'jazzcash' | 'easypaisa' | 'cheque';

// ------------------------------------------------------------------
// Products: scooter models, scooter units, spare parts
// ------------------------------------------------------------------

/** Warranty for one part of the scooter, e.g. battery 12 + 3 months or 15,000 km. */
export interface WarrantyTerm {
  part: string; // Motor, Battery, Controller, Frame, Charger ...
  months: number;
  /** Extra months on top, as brands write "12 + 3 months". */
  extraMonths?: number;
  /** Kilometre limit, if the brand gives one ("or 15,000 km"). */
  km?: number;
}

/** Specs shared by every scooter of one type. Entered once. */
export interface ScooterModel extends BaseRow {
  brand: string;
  name: string;
  category: string; // Scooter, Electric bike, Loader
  motorPowerW?: number;
  motorType?: string; // BLDC hub, mid-drive
  batteryChemistry?: string; // Graphene, LFP, Lithium-ion NCM, Dry gel
  batteryVoltageV?: number;
  batteryCapacityAh?: number;
  batteriesPerScooter: number;
  rangeKm?: number;
  topSpeedKmh?: number;
  chargingHours?: number;
  brakes?: string;
  wheelSize?: string;
  maxLoadKg?: number;
  warranty: WarrantyTerm[];
  defaultPurchasePrice?: number;
  salePrice: number;
  /** The colours this model comes in. A unit's colour is picked from this list. */
  colors: string[];
  notes?: string;
  isActive: boolean;
}

export type UnitStatus = 'in_stock' | 'booked' | 'sold_due' | 'sold_paid' | 'returned';
export type UnitCondition = 'new' | 'used';

/** One physical scooter with its own numbers. */
export interface ScooterUnit extends BaseRow {
  modelId: string;
  motorNo: string;
  chassisNo: string;
  batterySerials: string[];
  controllerSerial?: string;
  chargerSerial?: string;
  keyNo?: string;
  color: string;
  year: number;
  condition: UnitCondition;
  /** Cost on the supplier invoice (or the agreed value of a trade-in). */
  purchaseCost: number;
  /** This scooter's share of the invoice's extra costs (freight, loading). */
  extraCost: number;
  salePrice: number;
  supplierId?: string;
  purchaseInvoiceId?: string;
  tradeInId?: string;
  /** Branch that received it. All branches sell from one shared stock. */
  branchId: string;
  status: UnitStatus;
  /** The sale or booking holding this unit, while it is booked or sold. */
  saleId?: string;
  stockInDate: string; // YYYY-MM-DD
  notes?: string;
}

export interface Part extends BaseRow {
  name: string;
  sku: string;
  barcode?: string;
  category: string; // Charger, Battery, Tyre, Helmet, Accessory ...
  unitCost: number;
  salePrice: number;
  /** Low-stock alert level. */
  minQty: number;
  /** Warranty on this part in months, counted from the sale. 0 or empty: no warranty. */
  warrantyMonths?: number;
  /** Quantity on hand when the part was added (or at go-live). */
  openingQty: number;
  notes?: string;
  isActive: boolean;
}

/** A manual stock correction for a part (count found, damaged, ...). */
export interface PartAdjustment extends BaseRow {
  partId: string;
  qtyChange: number;
  reason: string;
  date: string; // YYYY-MM-DD
  branchId: string;
  userId: string;
  userName: string;
}

// ------------------------------------------------------------------
// Parties
// ------------------------------------------------------------------

export interface Supplier extends BaseRow {
  name: string;
  company?: string;
  phone: string;
  address?: string;
  ntn?: string;
  /** What we owed this supplier at go-live (positive = we owe them). */
  openingBalance: number;
  notes?: string;
  isActive: boolean;
}

export interface Customer extends BaseRow {
  name: string;
  fatherName?: string;
  phone: string;
  cnic?: string;
  address?: string;
  /** What this customer owed at go-live (positive = they owe us). */
  openingBalance: number;
  notes?: string;
  branchId?: string;
  isActive: boolean;
}

// ------------------------------------------------------------------
// Purchases (stock-in)
// ------------------------------------------------------------------

export interface PurchaseLine {
  id: string;
  kind: 'model' | 'part';
  modelId?: string;
  partId?: string;
  description: string;
  qty: number;
  unitCost: number;
  /** The scooter units this line brought in (kind = model). */
  unitIds?: string[];
}

export interface ExtraCost {
  label: string;
  amount: number;
}

export interface PurchaseInvoice extends BaseRow {
  number: string; // PI-00001
  supplierId: string;
  supplierInvoiceNo?: string;
  date: string; // YYYY-MM-DD
  paymentTerms?: string;
  dueDate?: string;
  branchId: string;
  lines: PurchaseLine[];
  extraCosts: ExtraCost[];
  /** 'supplier': extra costs are on the supplier's bill. 'separately': paid now from an account. */
  extraCostsPaidTo: 'supplier' | 'separately';
  extraCostsAccountId?: string;
  subtotal: number;
  extraCostTotal: number;
  /** What this invoice adds to the supplier's balance. */
  total: number;
  notes?: string;
  status: 'posted' | 'cancelled';
  cancelReason?: string;
  userId: string;
  userName: string;
}

export interface PurchaseReturnPartLine {
  partId: string;
  qty: number;
  unitCost: number;
}

/** Scooters (by chassis number) or parts sent back to the supplier. */
export interface PurchaseReturn extends BaseRow {
  number: string; // PR-00001
  supplierId: string;
  date: string;
  branchId: string;
  unitIds: string[];
  partLines: PurchaseReturnPartLine[];
  /** Amount taken off the supplier's balance. */
  amount: number;
  reason?: string;
  userId: string;
  userName: string;
}

// ------------------------------------------------------------------
// Sales, bookings, installments, trade-in, registration
// ------------------------------------------------------------------

export type SaleLineKind = 'unit' | 'part' | 'free' | 'charge';
export type ChargeType = 'registration' | 'plate' | 'other';

export interface SaleLine {
  id: string;
  kind: SaleLineKind;
  /** kind = unit: the scooter sold. Missing on a booking for a model not yet in stock. */
  unitId?: string;
  modelId?: string;
  /** kind = part or free. */
  partId?: string;
  chargeType?: ChargeType;
  description: string;
  qty: number;
  price: number;
  /** Discount on this line (amount, for the whole line). */
  discount: number;
  /** Cost of the goods at sale time (scooter purchase + extra cost, or part cost x qty). */
  cost: number;
}

export type PaymentMode = 'full' | 'partial' | 'installment' | 'booking';
export type SaleStatus = 'booked' | 'open' | 'paid' | 'returned' | 'cancelled';
export type InstallmentFrequency = 'weekly' | 'monthly';
export type LateFeeType = 'fixed' | 'percent';

export interface Guarantor {
  name: string;
  cnic?: string;
  phone?: string;
  address?: string;
  relation?: string;
}

export interface InstallmentPlan {
  /** Price the plan is for (sale total before markup). */
  price: number;
  downPayment: number;
  count: number;
  frequency: InstallmentFrequency;
  markupPct: number;
  markupAmount: number;
  installmentAmount: number;
  firstDueDate: string; // YYYY-MM-DD
  lateFeeEnabled: boolean;
  lateFeeType: LateFeeType;
  lateFeeValue: number;
  graceDays: number;
  guarantor?: Guarantor;
  chequeNumbers?: string[];
}

export interface SaleReturnInfo {
  date: string; // ISO date-time
  reason?: string;
  /** Kept by the shop (wear, paperwork ...). Shows as other income. */
  deduction: number;
  userId: string;
  userName: string;
}

export interface BookingCancelInfo {
  date: string; // ISO date-time
  reason?: string;
  /** Part of the advance the shop keeps. Shows as other income. */
  forfeit: number;
  userId: string;
  userName: string;
}

export interface Sale extends BaseRow {
  number: string; // S-00001
  /** When the sale (or booking) was made. ISO date-time. */
  date: string;
  branchId: string;
  customerId: string;
  salespersonId: string;
  salespersonName: string;
  paymentMode: PaymentMode;
  status: SaleStatus;
  lines: SaleLine[];
  /** Sum of goods lines (unit, part) price x qty. Free items are 0 and charges are separate. */
  subtotal: number;
  /** Line discounts plus the overall discount. */
  discount: number;
  chargesTotal: number;
  markupAmount: number;
  /** What the customer owes for this sale: subtotal - discount + charges + markup. */
  total: number;
  tradeInId?: string;
  tradeInValue: number;
  /** Booking for a model that was not in stock yet. */
  bookingModelId?: string;
  bookingColor?: string;
  /** When a booking was handed over (it becomes a sale on delivery). ISO date-time. */
  deliveredAt?: string;
  /** Partial payment: the date the customer promised to pay the rest. */
  promisedDate?: string;
  plan?: InstallmentPlan;
  registrationId?: string;
  notes?: string;
  returnInfo?: SaleReturnInfo;
  cancelInfo?: BookingCancelInfo;
}

export type InstallmentStatus = 'pending' | 'partial' | 'paid';

/** One due date of an installment plan. */
export interface Installment extends BaseRow {
  saleId: string;
  customerId: string;
  seq: number;
  dueDate: string; // YYYY-MM-DD
  amount: number;
  /** Late fee charged on this installment (0 until it is charged). */
  lateFee: number;
  lateFeeAssessedAt?: string;
}

export interface TradeIn extends BaseRow {
  saleId: string;
  customerId: string;
  modelId: string;
  motorNo: string;
  chassisNo: string;
  color: string;
  year?: number;
  conditionNotes?: string;
  agreedValue: number;
  /** The Used unit this trade-in created. */
  unitId: string;
  date: string;
}

export type RegistrationStatus = 'pending' | 'applied' | 'received' | 'handed';

export interface Registration extends BaseRow {
  saleId: string;
  customerId: string;
  unitId?: string;
  registrationFee: number;
  plateCharge: number;
  status: RegistrationStatus;
  registrationNo?: string;
  plateNo?: string;
  appliedDate?: string;
  receivedDate?: string;
  handedDate?: string;
  notes?: string;
}

// ------------------------------------------------------------------
// Warranty claims
// ------------------------------------------------------------------

/** received -> (with_supplier) -> resolved or rejected -> closed (handed back to the customer). */
export type WarrantyClaimStatus = 'received' | 'with_supplier' | 'resolved' | 'rejected' | 'closed';
export type WarrantyResolution = 'repaired' | 'replaced';

/** A customer brings a scooter back because a part failed inside its warranty. */
export interface WarrantyClaim extends BaseRow {
  number: string; // WC-00001
  date: string; // YYYY-MM-DD the scooter was received
  branchId: string;
  userId?: string;
  userName?: string;
  /** The scooter (scooter claims only). */
  unitId?: string;
  saleId: string;
  customerId: string;
  /** 'unit' (default, also for rows saved before this field): a part of a scooter. 'part': a spare part sold over the counter. */
  kind?: 'unit' | 'part';
  /** Spare part claims: which part and how many. */
  partId?: string;
  qty?: number;
  /** Part from the model's warranty terms (Motor, Battery ...) or free text. */
  part: string;
  issue: string;
  /** Odometer reading when it came in, if known. */
  odometerKm?: number;
  /** Worked out when the claim was made: was the part inside its months and km limit? */
  inWarranty: boolean;
  coverageNote?: string;
  /** The shop's decision. Defaults to inWarranty; staff can accept an expired claim as goodwill. */
  accepted: boolean;
  status: WarrantyClaimStatus;
  supplierId?: string;
  supplierRef?: string;
  sentToSupplierDate?: string;
  resolution?: WarrantyResolution;
  resolutionNotes?: string;
  /** Serial of the part that was replaced, and of its replacement. */
  oldSerial?: string;
  newSerial?: string;
  resolvedDate?: string;
  closedDate?: string;
  notes?: string;
}

// ------------------------------------------------------------------
// Money: payments, expenses
// ------------------------------------------------------------------

export interface PaymentSplit {
  method: PaymentMethod;
  accountId: string;
  amount: number;
  /** Cheque number, bank or wallet transaction id. */
  reference?: string;
}

export interface PaymentAllocation {
  saleId: string;
  installmentId?: string;
  amount: number;
}

export type PaymentKind =
  | 'down_payment' // first payment taken with a sale
  | 'booking_token' // advance taken on a booking
  | 'sale_payment' // later payment against a sale
  | 'installment'
  | 'customer_payment' // general payment from a customer (opening dues, several sales)
  | 'refund' // money paid back to a customer
  | 'trade_in' // old scooter taken as part payment (no cash)
  | 'credit_applied' // customer credit used on a sale (no cash, no ledger effect)
  | 'supplier_payment'
  | 'supplier_refund'; // money the supplier paid back to us

/**
 * A numbered receipt (money in) or payment voucher (money out). Never edited or deleted.
 * A mistake is fixed by a reversal: a new Payment with reversalOfId set, which undoes it.
 */
export interface Payment extends BaseRow {
  receiptNo: string;
  date: string; // ISO date-time
  branchId: string;
  userId: string;
  userName: string;
  direction: 'in' | 'out';
  partyType: 'customer' | 'supplier';
  partyId: string;
  kind: PaymentKind;
  saleId?: string;
  purchaseInvoiceId?: string;
  amount: number;
  /** How the money moved. Empty for trade-in and credit applied. */
  splits: PaymentSplit[];
  /** How a customer receipt is applied to sales and installments. The rest is customer credit. */
  allocations: PaymentAllocation[];
  note?: string;
  reversalOfId?: string;
  reversalReason?: string;
}

export interface Expense extends BaseRow {
  number: string; // EX-00001
  date: string; // YYYY-MM-DD
  category: string;
  amount: number;
  accountId: string;
  method: PaymentMethod;
  /** A repair or transport cost for one scooter: added to that unit's cost. */
  unitId?: string;
  note?: string;
  branchId: string;
  userId: string;
  userName: string;
}

/** Monthly reminder for a recurring expense (rent, salaries). Never posted automatically. */
export interface RecurringExpense extends BaseRow {
  category: string;
  amount: number;
  note?: string;
  dayOfMonth: number;
  accountId?: string;
  branchId?: string;
  isActive: boolean;
  /** YYYY-MM of the last month it was posted. */
  lastPostedMonth?: string;
}

// ------------------------------------------------------------------
// Activity log, attachments, messages, settings
// ------------------------------------------------------------------

export interface AuditEntry extends BaseRow {
  at: string;
  userId: string;
  userName: string;
  action: string; // create, update, delete, reverse, return, cancel, import ...
  entity: string; // table name
  recordId: string;
  summary: string;
  before?: unknown;
  after?: unknown;
}

export type AttachmentOwner = 'model' | 'unit' | 'customer' | 'guarantor' | 'expense' | 'trade_in' | 'sale';
export type AttachmentKind = 'photo' | 'cnic_front' | 'cnic_back' | 'document' | 'receipt';

/** A photo or scanned document. Kept out of the main data and loaded when needed. */
export interface Attachment extends BaseRow {
  ownerType: AttachmentOwner;
  ownerId: string;
  kind: AttachmentKind;
  name: string;
  mimeType: string;
  dataUrl: string;
}

export type MessageChannel = 'whatsapp' | 'sms';
export type MessageStatus = 'queued' | 'opened' | 'sent' | 'failed';

/** WhatsApp/SMS log. Automatic sending is switched on later; for now messages are queued or opened in WhatsApp. */
export interface MessageLog extends BaseRow {
  channel: MessageChannel;
  recipient: string;
  customerId?: string;
  text: string;
  status: MessageStatus;
  relatedType?: string;
  relatedId?: string;
  userName: string;
}

export interface InstallmentDefaults {
  downPaymentPct: number;
  count: number;
  frequency: InstallmentFrequency;
  markupPct: number;
  lateFeeEnabled: boolean;
  lateFeeType: LateFeeType;
  lateFeeValue: number;
  graceDays: number;
}

export interface MessagingSettings {
  whatsappEnabled: boolean;
  smsEnabled: boolean;
  provider: string;
  senderId: string;
  apiKey: string;
  daysBefore: number;
  reminderTemplate: string;
  overdueTemplate: string;
  receiptTemplate: string;
}

export type PrintPaper = 'a4' | 'a5' | 'thermal80';
export type PrintLanguage = 'en' | 'ur';

export interface ShowroomSettings extends BaseRow {
  storeName: string;
  tagline?: string;
  address: string;
  phone: string;
  email?: string;
  ntn?: string;
  logo?: string;
  invoiceFooter: string;
  invoiceTerms: string;
  printPaper: PrintPaper;
  printLanguage: PrintLanguage;
  brands: string[];
  categories: string[];
  motorTypes: string[];
  batteryChemistries: string[];
  colors: string[];
  partCategories: string[];
  expenseCategories: string[];
  registrationFee: number;
  plateCharge: number;
  installment: InstallmentDefaults;
  messaging: MessagingSettings;
  /** Stock older than this many days is flagged in the stock report. */
  agingDays: number;
}

/** A signed-in staff member. */
export interface StaffUser {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  branchId?: string;
}

/**
 * Every table the app keeps in memory, by name. Same names as the Supabase tables.
 * The activity log is not here: it only grows, so it stays on disk and is read when a screen
 * shows it (see src/data/auditLog.ts).
 */
export interface ShowroomData {
  branches: Branch[];
  accounts: Account[];
  models: ScooterModel[];
  units: ScooterUnit[];
  parts: Part[];
  part_adjustments: PartAdjustment[];
  suppliers: Supplier[];
  customers: Customer[];
  purchase_invoices: PurchaseInvoice[];
  purchase_returns: PurchaseReturn[];
  sales: Sale[];
  installments: Installment[];
  trade_ins: TradeIn[];
  registrations: Registration[];
  warranty_claims: WarrantyClaim[];
  payments: Payment[];
  expenses: Expense[];
  recurring_expenses: RecurringExpense[];
  messages: MessageLog[];
  settings: ShowroomSettings[];
}

export type TableName = keyof ShowroomData | 'audit_log';
export type RowOf<T extends TableName> = T extends keyof ShowroomData ? ShowroomData[T][number] : AuditEntry;
