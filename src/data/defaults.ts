import type { Account, Branch, Customer, ShowroomData, ShowroomSettings } from '@/types/showroom';

const EPOCH = '2026-01-01T00:00:00.000Z';

/** Fixed ids, so two PCs creating the defaults at the same time end up with the same rows. */
export const MAIN_BRANCH_ID = 'branch-main';
export const WALK_IN_CUSTOMER_ID = 'customer-walk-in';

export const DEFAULT_SETTINGS: ShowroomSettings = {
  id: 'store',
  createdAt: EPOCH,
  updatedAt: EPOCH,
  storeName: 'E-Scooter Showroom',
  tagline: 'Electric scooters, bikes and loaders',
  address: '',
  phone: '',
  email: '',
  ntn: '',
  invoiceFooter: 'Thank you for choosing us. Ride safe!',
  invoiceTerms:
    'Warranty as per the warranty card; physical damage, water damage and battery misuse are not covered.\n' +
    'The scooter stays the property of the showroom until the full price is paid.\n' +
    'Registration documents are handed over after the registration charges are paid.',
  printPaper: 'a4',
  printLanguage: 'en',
  brands: ['Evee', 'Yadea', 'REVOO', 'Inverex GO', 'EMOTO', 'MS Jaguar'],
  categories: ['Scooter', 'Electric bike', 'Loader'],
  motorTypes: ['BLDC hub', 'Mid-drive'],
  batteryChemistries: ['Graphene', 'LFP', 'Lithium-ion NCM', 'Dry gel'],
  colors: ['Black', 'White', 'Red', 'Blue', 'Grey', 'Silver', 'Green', 'Yellow', 'Matte Black'],
  partCategories: ['Charger', 'Battery', 'Tyre', 'Helmet', 'Accessory', 'Spare part'],
  expenseCategories: ['Rent', 'Salaries', 'Electricity', 'Freight', 'Marketing', 'Repairs', 'Registration', 'Misc'],
  registrationFee: 0,
  plateCharge: 0,
  installment: {
    downPaymentPct: 25,
    count: 12,
    frequency: 'monthly',
    markupPct: 0,
    lateFeeEnabled: false,
    lateFeeType: 'fixed',
    lateFeeValue: 500,
    graceDays: 3,
  },
  messaging: {
    whatsappEnabled: false,
    smsEnabled: false,
    provider: '',
    senderId: '',
    apiKey: '',
    daysBefore: 2,
    reminderTemplate:
      'Dear {name}, your installment no. {seq} of {amount} for {model} is due on {date}. Please pay on time. - {store}',
    overdueTemplate:
      'Dear {name}, your installment no. {seq} of {amount} was due on {date} and is still unpaid. Please clear it today. - {store}',
    receiptTemplate: 'Dear {name}, we received {amount} (receipt {receipt}). Remaining balance: {balance}. Thank you! - {store}',
  },
  agingDays: 90,
};

export function defaultBranch(): Branch {
  return { id: MAIN_BRANCH_ID, createdAt: EPOCH, updatedAt: EPOCH, name: 'Main Showroom', address: '', phone: '', isActive: true };
}

export function defaultAccounts(): Account[] {
  const a = (id: string, name: string, type: Account['type']): Account => ({
    id,
    createdAt: EPOCH,
    updatedAt: EPOCH,
    name,
    type,
    openingBalance: 0,
    isActive: true,
  });
  return [
    a('account-cash', 'Cash in hand', 'cash'),
    a('account-bank', 'Bank account', 'bank'),
    a('account-jazzcash', 'JazzCash', 'wallet'),
    a('account-easypaisa', 'Easypaisa', 'wallet'),
  ];
}

export function walkInCustomer(): Customer {
  return {
    id: WALK_IN_CUSTOMER_ID,
    createdAt: EPOCH,
    updatedAt: EPOCH,
    name: 'Walk-in customer',
    phone: '',
    openingBalance: 0,
    isActive: true,
  };
}

export function emptyData(): ShowroomData {
  return {
    branches: [],
    accounts: [],
    models: [],
    units: [],
    parts: [],
    part_adjustments: [],
    suppliers: [],
    customers: [],
    purchase_invoices: [],
    purchase_returns: [],
    sales: [],
    installments: [],
    trade_ins: [],
    registrations: [],
    warranty_claims: [],
    payments: [],
    expenses: [],
    recurring_expenses: [],
    audit_log: [],
    messages: [],
    settings: [],
  };
}

/** Settings with any missing field filled from the defaults (older rows, partial saves). */
export function withDefaults(s: Partial<ShowroomSettings> | undefined): ShowroomSettings {
  const base = DEFAULT_SETTINGS;
  if (!s) return base;
  return {
    ...base,
    ...s,
    installment: { ...base.installment, ...(s.installment || {}) },
    messaging: { ...base.messaging, ...(s.messaging || {}) },
  } as ShowroomSettings;
}
