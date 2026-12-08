export type UserRole = 'admin' | 'cashier' | 'frontdesk';

export interface User {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
}

export interface Category {
  id: string;
  name: string;
  description: string;
}

export interface Unit {
  id: string;
  name: string;
  description?: string;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  description: string;
  categoryId: string;
  unitId: string;
  costPrice: number;
  sellingPrice: number;
  stockQuantity: number;
  lowStockThreshold: number;
  expiryDate?: string; // ISO date string (YYYY-MM-DD)
  barcode?: string; // Optional barcode/EAN
  barcodeEnabled: boolean; // Whether barcode scanning is enabled for this product
  /**
   * Sold loose: the customer can buy any amount, by weight (half a kilo, 250 g) or by rupees
   * ("Rs 100 of sugar"). Stock and sale quantities of such a product can have decimals.
   */
  soldLoose?: boolean;
}

// Customer / Digi Khata
export interface Customer {
  id: string;
  name: string;
  phone: string;
  address: string;
  nic?: string; // National Identity Card - optional
  createdAt: string;
  totalCredit: number; // Total credit given
  totalPaid: number; // Total amount paid back
  balance: number; // Outstanding balance (credit - paid)
}

export interface CustomerTransaction {
  id: string;
  customerId: string;
  orderId?: string; // Link to order if it's a credit sale
  type: 'credit' | 'payment'; // credit = sale on credit, payment = customer paid back
  amount: number;
  paymentMethod?: 'cash' | 'card';
  cardFeeRate?: number;
  cardFeeAmount?: number;
  totalCharged?: number;
  description: string;
  createdAt: string;
  /**
   * Typed in by hand on the customer's khata rather than coming from a bill or a payment: a
   * credit (type 'credit', the customer owes more) or a debit (type 'payment', owes less).
   */
  isAdjustment?: boolean;
}

export type ReminderFrequency = 'daily' | 'weekly' | 'monthly';

export type ScheduleFrequency = 'daily' | 'weekly' | 'monthly';

export interface CustomerReminder {
  id: string;
  customerId: string;
  frequency: ReminderFrequency;
  nextReminderDate: string; // ISO date string (YYYY-MM-DD)
  isActive: boolean;
  note?: string;
  createdAt: string;
  lastTriggeredAt?: string;
}

export interface Supplier {
  id: string;
  name: string;
  phone: string;
  address: string;
  contactPerson?: string;
  notes?: string;
  createdAt: string;
  totalPurchased: number;
  totalPaid: number;
  balance: number;
}

export interface SupplierPurchase {
  id: string;
  supplierId: string;
  description: string;
  amount: number;
  purchaseDate: string;
  invoiceNumber?: string;
  createdAt: string;
}

export interface SupplierPaymentSchedule {
  id: string;
  supplierId: string;
  frequency: ScheduleFrequency;
  nextPaymentDate: string;
  amount: number;
  isActive: boolean;
  note?: string;
  createdAt: string;
  lastPaidAt?: string;
}

export type PaymentMethod = 'cash' | 'card' | 'transfer' | 'credit';
export type TransferType = 'bank' | 'jazzcash' | 'easypaisa';
export type OrderStatus = 'completed' | 'refunded' | 'credit';

export interface Order {
  id: string;
  createdAt: string;
  cashierId: string;
  cashierName: string;
  subtotal: number;
  taxAmount: number;
  discountAmount: number;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  status: OrderStatus;
  amountTendered?: number;
  changeGiven?: number;
  // Client and transfer fields
  clientName?: string;
  clientPhone?: string;
  transferType?: TransferType;
  transactionId?: string;
  customerId?: string; // Link to customer for credit sales
  // Card fee (if payment by card)
  cardFeeAmount?: number;
  cardFeeRate?: number;
  /**
   * Set on an exchange/return: the bill the goods came back from. Such an order is dated when
   * the exchange happened; returned goods are lines with a negative quantity, replacement goods
   * are normal lines, and the total is the difference (negative = money refunded).
   */
  originalOrderId?: string;
}

export interface OrderItem {
  id: string;
  orderId: string;
  productId: string;
  productName: string;
  productSku: string;
  quantity: number;
  unitPriceAtSale: number;
  /** Product cost price when the sale was made. Missing on sales recorded before this was tracked. */
  unitCostAtSale?: number;
  discountAmount: number;
  /** Unit of a loose product's line (e.g. "Kilograms"), so the bill reads "500 g" later. */
  unitName?: string;
  /** Something not in the product list, typed in at the till. No product, no stock. */
  isCustom?: boolean;
}

export interface StoreSettings {
  storeName: string;
  address: string;
  phone: string;
  taxRate: number;
  cardFeePercent?: number;
  receiptFooterMessage: string;
  allowNegativeStock: boolean;
  logo?: string; // Base64 encoded logo image
}

export interface UserCredentials {
  email: string;
  password: string;
  fullName: string;
  role: UserRole;
}

export interface CartItem {
  /** For an item not in the system (isCustom) a stand-in product that exists only in the cart. */
  product: Product;
  quantity: number;
  discountAmount: number;
  discountType: 'fixed' | 'percentage';
  /** An item not in the product list: its description is product.name, its price product.sellingPrice. */
  isCustom?: boolean;
}

export interface HeldCart {
  id: string;
  items: CartItem[];
  globalDiscount: number;
  globalDiscountType: 'fixed' | 'percentage';
  heldAt: string;
  note?: string;
}

export interface OrderEditLog {
  id: string;
  orderId: string;
  editedBy: string;       // user email or fullName
  editedAt: string;       // ISO date string
  changesSummary: string;  // human-readable summary of changes
  previousOrder: Partial<Order>;
  previousItems: OrderItem[];
}

// ------------------------------------------------------------------
// Expenses, staff and salaries
// ------------------------------------------------------------------

export interface ExpenseCategory {
  id: string;
  name: string;
  description?: string;
  /** Salaries & Wages and Other: can be renamed, never deleted. */
  isSystem?: boolean;
  createdAt: string;
}

export type StaffPayType = 'monthly' | 'daily';

export interface Staff {
  id: string;
  name: string;
  phone?: string;
  cnic?: string;
  designation?: string;
  payType: StaffPayType;
  /** Monthly salary, or the wage for one day. */
  payRate: number;
  /** YYYY-MM-DD */
  joiningDate?: string;
  isActive: boolean;
  notes?: string;
  createdAt: string;
}

export type ExpensePaymentMethod = 'cash' | 'bank' | 'jazzcash' | 'easypaisa';

/** salary/advance/bonus for monthly staff; wage for daily-wage staff. */
export type StaffPayKind = 'salary' | 'advance' | 'bonus' | 'wage';

export interface Expense {
  id: string;
  categoryId: string;
  amount: number;
  /** YYYY-MM-DD */
  date: string;
  description: string;
  paymentMethod?: ExpensePaymentMethod;
  /** Set on staff payments. */
  staffId?: string;
  /** The staff member's name when paid (kept if they are deleted later). */
  staffName?: string;
  payKind?: StaffPayKind;
  /** The month a salary/advance/bonus is for, YYYY-MM. */
  salaryMonth?: string;
  /** Days paid for, on a daily wage. */
  daysWorked?: number;
  createdById?: string;
  createdByName?: string;
  createdAt: string;
}
