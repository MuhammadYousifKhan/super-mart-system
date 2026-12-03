import type { NewSaleInput } from '@/data/actions';
import { addPeriods, previewPlan, type PlanPreview } from '@/lib/showroom/installments';
import { round0, todayStr } from '@/lib/showroom/format';
import type { InstallmentFrequency, LateFeeType, ShowroomSettings } from '@/types/showroom';

export type PlanInputValue = NonNullable<NewSaleInput['plan']>;

/** What the installment form holds while it is being filled in. */
export interface PlanState {
  downMode: 'amount' | 'percent';
  downValue: number;
  count: number;
  frequency: InstallmentFrequency;
  markupPct: number;
  firstDueDate: string;
  /** True once the user picked a date: then the frequency no longer moves it. */
  firstDueTouched: boolean;
  lateFeeEnabled: boolean;
  lateFeeType: LateFeeType;
  lateFeeValue: number;
  graceDays: number;
  guarantorName: string;
  guarantorCnic: string;
  guarantorPhone: string;
  guarantorAddress: string;
  guarantorRelation: string;
  cheques: string;
}

export function defaultPlanState(settings: ShowroomSettings): PlanState {
  const d = settings.installment;
  return {
    downMode: 'percent',
    downValue: d.downPaymentPct,
    count: d.count,
    frequency: d.frequency,
    markupPct: d.markupPct,
    firstDueDate: addPeriods(todayStr(), 1, d.frequency),
    firstDueTouched: false,
    lateFeeEnabled: d.lateFeeEnabled,
    lateFeeType: d.lateFeeType,
    lateFeeValue: d.lateFeeValue,
    graceDays: d.graceDays,
    guarantorName: '',
    guarantorCnic: '',
    guarantorPhone: '',
    guarantorAddress: '',
    guarantorRelation: '',
    cheques: '',
  };
}

export function downPaymentOf(state: PlanState, price: number): number {
  if (state.downMode === 'percent') return Math.max(0, round0((Math.max(0, price) * (state.downValue || 0)) / 100));
  return Math.max(0, round0(state.downValue || 0));
}

/** The plan in the shape createSale / deliverBooking expect. */
export function toPlanInput(state: PlanState, price: number): PlanInputValue {
  const name = state.guarantorName.trim();
  return {
    downPayment: downPaymentOf(state, price),
    count: Math.max(1, Math.floor(state.count || 1)),
    frequency: state.frequency,
    markupPct: state.markupPct || 0,
    firstDueDate: state.firstDueDate,
    lateFeeEnabled: state.lateFeeEnabled,
    lateFeeType: state.lateFeeType,
    lateFeeValue: state.lateFeeValue || 0,
    graceDays: state.graceDays || 0,
    guarantor: name
      ? {
          name,
          cnic: state.guarantorCnic.trim() || undefined,
          phone: state.guarantorPhone.trim() || undefined,
          address: state.guarantorAddress.trim() || undefined,
          relation: state.guarantorRelation.trim() || undefined,
        }
      : undefined,
    chequeNumbers: state.cheques
      .split(/[,\n]+/)
      .map((c) => c.trim())
      .filter(Boolean),
  };
}

export function planPreviewOf(state: PlanState, price: number): PlanPreview {
  return previewPlan({
    price: Math.max(0, price),
    downPayment: downPaymentOf(state, price),
    count: Math.max(1, Math.floor(state.count || 1)),
    frequency: state.frequency,
    markupPct: state.markupPct || 0,
    firstDueDate: state.firstDueDate || todayStr(),
  });
}
