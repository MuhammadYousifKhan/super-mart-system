/**
 * Sample data so the owner can try every screen before entering real stock. Made through the
 * normal actions, so it follows the same rules as real data. The brand is "DemoRide" so it is
 * never mistaken for real stock.
 */
import type { ShowroomData } from '@/types/showroom';
import type { Derived } from '@/lib/showroom/derive';
import type { ShowroomActions } from './actions';
import { addPeriods } from '@/lib/showroom/installments';
import { todayStr } from '@/lib/showroom/format';

function daysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return todayStr(d);
}

export async function loadDemoData(a: ShowroomActions, data: () => ShowroomData, derived: () => Derived) {
  if (data().models.some((m) => m.brand === 'DemoRide' && !m.isDeleted)) {
    throw new Error('Sample data is already loaded.');
  }
  // Money the showroom started with, so the sample cash and bank balances make sense.
  for (const [id, openingBalance] of [
    ['account-cash', 250000],
    ['account-bank', 1500000],
  ] as const) {
    const acc = data().accounts.find((x) => x.id === id && !x.isDeleted);
    if (acc && !acc.openingBalance) await a.saveAccount({ ...acc, openingBalance });
  }
  const city = await a.saveModel({
    brand: 'DemoRide',
    name: 'City 500',
    category: 'Scooter',
    motorPowerW: 500,
    motorType: 'BLDC hub',
    batteryChemistry: 'Graphene',
    batteryVoltageV: 48,
    batteryCapacityAh: 26,
    batteriesPerScooter: 1,
    rangeKm: 60,
    topSpeedKmh: 45,
    chargingHours: 6,
    brakes: 'Front disc / rear drum',
    wheelSize: '10 in',
    maxLoadKg: 150,
    warranty: [
      { part: 'Motor', months: 24, km: 20000 },
      { part: 'Battery', months: 12, extraMonths: 3 },
      { part: 'Controller', months: 12, extraMonths: 3 },
      { part: 'Charger', months: 3 },
    ],
    defaultPurchasePrice: 118000,
    salePrice: 145000,
    colors: ['Black', 'White', 'Red'],
    notes: 'Sample model',
  });
  const cruiser = await a.saveModel({
    brand: 'DemoRide',
    name: 'Cruiser 2200',
    category: 'Scooter',
    motorPowerW: 2200,
    motorType: 'BLDC hub',
    batteryChemistry: 'LFP',
    batteryVoltageV: 72,
    batteryCapacityAh: 38,
    batteriesPerScooter: 2,
    rangeKm: 100,
    topSpeedKmh: 75,
    chargingHours: 6,
    brakes: 'Front and rear disc',
    wheelSize: '12 in',
    maxLoadKg: 200,
    warranty: [
      { part: 'Motor', months: 24, km: 20000 },
      { part: 'Battery', months: 18, km: 15000 },
      { part: 'Frame', months: 24 },
      { part: 'Charger', months: 3 },
    ],
    defaultPurchasePrice: 228000,
    salePrice: 275000,
    colors: ['Matte Black', 'Grey', 'Blue'],
    notes: 'Sample model',
  });
  const loader = await a.saveModel({
    brand: 'DemoRide',
    name: 'Loader 1500',
    category: 'Loader',
    motorPowerW: 1500,
    motorType: 'Mid-drive',
    batteryChemistry: 'Dry gel',
    batteryVoltageV: 60,
    batteryCapacityAh: 45,
    batteriesPerScooter: 1,
    rangeKm: 70,
    topSpeedKmh: 40,
    chargingHours: 8,
    maxLoadKg: 500,
    warranty: [
      { part: 'Motor', months: 12 },
      { part: 'Battery', months: 6 },
    ],
    defaultPurchasePrice: 250000,
    salePrice: 310000,
    colors: ['Blue'],
    notes: 'Sample model',
  });

  const charger = await a.savePart({ name: '48V 3A charger', sku: 'CHG-48V', barcode: '8960000000011', category: 'Charger', unitCost: 3500, salePrice: 5500, minQty: 3, openingQty: 0 });
  const helmet = await a.savePart({ name: 'Half-face helmet', sku: 'HLM-HALF', barcode: '8960000000028', category: 'Helmet', unitCost: 1800, salePrice: 3200, minQty: 5, openingQty: 0 });
  const tyre = await a.savePart({ name: 'Tubeless tyre 10 in', sku: 'TYR-10', barcode: '8960000000035', category: 'Tyre', unitCost: 2600, salePrice: 4000, minQty: 4, openingQty: 0 });
  await a.savePart({ name: 'Phone holder', sku: 'ACC-PHONE', category: 'Accessory', unitCost: 450, salePrice: 900, minQty: 5, openingQty: 8 });

  const supplier = await a.saveSupplier({ name: 'DemoRide Distributors', company: 'DemoRide Pvt Ltd', phone: '0300-0000001', address: 'Lahore', openingBalance: 0 });

  const serial = (prefix: string, n: number) => `${prefix}${String(n).padStart(6, '0')}`;
  const cityUnits = Array.from({ length: 4 }, (_, i) => ({
    motorNo: serial('DM5M', i + 1),
    chassisNo: serial('DM5C', i + 1),
    batterySerials: [serial('DM5B', i + 1)],
    chargerSerial: serial('DM5G', i + 1),
    color: city.colors[i % city.colors.length],
    year: new Date().getFullYear(),
  }));
  const cruiserUnits = Array.from({ length: 3 }, (_, i) => ({
    motorNo: serial('DM22M', i + 1),
    chassisNo: serial('DM22C', i + 1),
    batterySerials: [serial('DM22B', i * 2 + 1), serial('DM22B', i * 2 + 2)],
    color: cruiser.colors[i % cruiser.colors.length],
    year: new Date().getFullYear(),
  }));
  await a.createPurchase({
    supplierId: supplier.id,
    supplierInvoiceNo: 'DR-1001',
    date: daysAgo(80),
    paymentTerms: '30 days',
    lines: [
      { kind: 'model', modelId: city.id, qty: 4, unitCost: 118000, units: cityUnits },
      { kind: 'model', modelId: cruiser.id, qty: 3, unitCost: 228000, units: cruiserUnits },
      { kind: 'part', partId: charger.id, qty: 10, unitCost: 3500 },
      { kind: 'part', partId: helmet.id, qty: 12, unitCost: 1800 },
      { kind: 'part', partId: tyre.id, qty: 6, unitCost: 2600 },
    ],
    extraCosts: [{ label: 'Freight', amount: 14000 }],
    extraCostsPaidTo: 'separately',
    extraCostsAccountId: 'account-cash',
    payNow: { splits: [{ method: 'bank', accountId: 'account-bank', amount: 600000 }], note: 'Advance on invoice' },
  });
  await a.createPurchase({
    supplierId: supplier.id,
    supplierInvoiceNo: 'DR-1002',
    date: daysAgo(20),
    lines: [{ kind: 'model', modelId: loader.id, qty: 1, unitCost: 250000, units: [{ motorNo: 'DL15M000001', chassisNo: 'DL15C000001', batterySerials: ['DL15B000001'], color: 'Blue', year: new Date().getFullYear() }] }],
    extraCosts: [],
    extraCostsPaidTo: 'supplier',
  });

  const ali = await a.saveCustomer({ name: 'Ali Raza', fatherName: 'Muhammad Raza', phone: '0301-1234567', cnic: '35202-1234567-1', address: 'Model Town, Lahore' });
  const sana = await a.saveCustomer({ name: 'Sana Khan', phone: '0333-7654321', cnic: '35201-7654321-2', address: 'Johar Town, Lahore' });
  const usman = await a.saveCustomer({ name: 'Usman Tariq', phone: '0321-5558899', address: 'Gulberg, Lahore', openingBalance: 15000 });

  const unitOf = (chassis: string) => derived().unitByNumber.get(chassis)!;

  // Full payment with a free helmet.
  await a.createSale({
    customerId: ali.id,
    date: daysAgo(60),
    paymentMode: 'full',
    unitId: unitOf('DM5C000001').id,
    parts: [],
    freeItems: [{ partId: helmet.id, qty: 1 }],
    charges: [],
    discount: 5000,
    payment: { splits: [{ method: 'cash', accountId: 'account-cash', amount: 140000 }] },
  });

  // Installment plan, started 75 days ago: shows paid, overdue and upcoming installments.
  const start = daysAgo(75);
  await a.createSale({
    customerId: sana.id,
    date: start,
    paymentMode: 'installment',
    unitId: unitOf('DM22C000001').id,
    parts: [{ partId: charger.id, qty: 1, price: 5500 }],
    freeItems: [],
    charges: [],
    discount: 0,
    plan: {
      downPayment: 70000,
      count: 10,
      frequency: 'monthly',
      markupPct: 5,
      firstDueDate: addPeriods(start, 1, 'monthly'),
      lateFeeEnabled: true,
      lateFeeType: 'fixed',
      lateFeeValue: 500,
      graceDays: 3,
      guarantor: { name: 'Bilal Khan', cnic: '35201-1111111-1', phone: '0300-1111111', relation: 'Brother' },
    },
    payment: { splits: [{ method: 'cash', accountId: 'account-cash', amount: 70000 }] },
  });
  const sanaSale = data().sales.find((s) => s.customerId === sana.id)!;
  await a.receiveCustomerPayment({
    customerId: sana.id,
    saleId: sanaSale.id,
    splits: [{ method: 'jazzcash', accountId: 'account-jazzcash', amount: 21000, reference: 'JC-778812' }],
    date: daysAgo(44),
  });

  // Partial payment with registration.
  await a.createSale({
    customerId: usman.id,
    date: daysAgo(10),
    paymentMode: 'partial',
    unitId: unitOf('DM5C000002').id,
    parts: [],
    freeItems: [],
    charges: [],
    discount: 0,
    registration: { registrationFee: 4500, plateCharge: 1500 },
    promisedDate: daysAgo(-7),
    payment: { splits: [{ method: 'cash', accountId: 'account-cash', amount: 100000 }] },
  });

  // Booking with a token for a scooter in stock.
  await a.createSale({
    customerId: ali.id,
    paymentMode: 'booking',
    unitId: unitOf('DM22C000002').id,
    parts: [],
    freeItems: [],
    charges: [],
    discount: 0,
    payment: { splits: [{ method: 'cash', accountId: 'account-cash', amount: 25000 }] },
    notes: 'Delivery after Eid',
  });

  await a.saveExpense({ date: daysAgo(30), category: 'Rent', amount: 80000, accountId: 'account-bank', method: 'bank', note: 'Showroom rent' });
  await a.saveExpense({ date: daysAgo(12), category: 'Electricity', amount: 18500, accountId: 'account-cash', method: 'cash' });
  await a.saveExpense({ date: daysAgo(5), category: 'Repairs', amount: 2500, accountId: 'account-cash', method: 'cash', unitId: unitOf('DM5C000003').id, note: 'Mirror replaced before sale' });
  await a.saveRecurringExpense({ category: 'Salaries', amount: 120000, dayOfMonth: 1, accountId: 'account-cash', note: 'Staff salaries' });
}
