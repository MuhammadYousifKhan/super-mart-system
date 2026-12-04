import type { Role } from '@/types/showroom';

/**
 * Who may do what. From the spec: Admin sees everything. Manager and Salesperson see cost prices
 * but never profit. Staff can enter expenses; only the Admin can edit or delete them.
 */
export const ROLE_LABEL: Record<Role, string> = {
  admin: 'Admin',
  manager: 'Manager',
  salesperson: 'Salesperson',
};

const is = (role: Role | undefined, ...roles: Role[]) => !!role && roles.includes(role);

export function permissionsFor(role: Role | undefined) {
  return {
    /** Profit per scooter, profit and loss, the profit tile. */
    seeProfit: is(role, 'admin'),
    seeCost: is(role, 'admin', 'manager', 'salesperson'),
    sell: is(role, 'admin', 'manager', 'salesperson'),
    receivePayments: is(role, 'admin', 'manager', 'salesperson'),
    /** Stock-in, suppliers and supplier payments. */
    purchase: is(role, 'admin', 'manager'),
    editMasterData: is(role, 'admin', 'manager'),
    deleteMasterData: is(role, 'admin'),
    editUnit: is(role, 'admin', 'manager'),
    adjustStock: is(role, 'admin', 'manager'),
    reversePayment: is(role, 'admin', 'manager'),
    returnSale: is(role, 'admin', 'manager'),
    cancelBooking: is(role, 'admin', 'manager'),
    cancelPurchase: is(role, 'admin'),
    refund: is(role, 'admin', 'manager'),
    addExpense: is(role, 'admin', 'manager', 'salesperson'),
    editExpense: is(role, 'admin'),
    importData: is(role, 'admin', 'manager'),
    viewReports: is(role, 'admin', 'manager', 'salesperson'),
    viewActivityLog: is(role, 'admin'),
    /** Receive a scooter for a warranty claim and move it along. */
    warrantyClaims: is(role, 'admin', 'manager', 'salesperson'),
    manageSettings: is(role, 'admin'),
    manageUsers: is(role, 'admin'),
    manageBranches: is(role, 'admin'),
  };
}

export type Permissions = ReturnType<typeof permissionsFor>;
