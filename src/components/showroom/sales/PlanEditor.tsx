import { useMemo } from 'react';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Field, NumberInput } from '@/components/showroom/common';
import { addPeriods, LATE_FEE_TYPE_LABEL } from '@/lib/showroom/installments';
import { fmtDate, formatCnic, rs, todayStr } from '@/lib/showroom/format';
import { cn } from '@/lib/utils';
import type { InstallmentFrequency, LateFeeType } from '@/types/showroom';
import { downPaymentOf, planPreviewOf, type PlanState } from './planState';

/**
 * Installment plan: down payment (amount or %), number and frequency of installments, markup,
 * first due date, late fee, guarantor and post-dated cheques, with a live schedule.
 * `price` is what the plan covers (sale total after trade-in and credit used).
 */
export function PlanEditor({ value, onChange, price }: { value: PlanState; onChange: (s: PlanState) => void; price: number }) {
  const set = (patch: Partial<PlanState>) => onChange({ ...value, ...patch });
  const preview = useMemo(() => planPreviewOf(value, price), [value, price]);
  const down = downPaymentOf(value, price);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Down payment" hint={value.downMode === 'percent' ? `= ${rs(down)}` : price > 0 ? `= ${Math.round((down / price) * 100)}% of ${rs(price)}` : undefined}>
          <div className="flex gap-1">
            <NumberInput value={value.downValue} onChange={(n) => set({ downValue: n })} min={0} />
            <Select
              value={value.downMode}
              onValueChange={(v) => {
                const mode = v as PlanState['downMode'];
                // Keep the same rupee amount when switching between % and amount.
                const next = mode === 'percent' ? (price > 0 ? Math.round((down / price) * 1000) / 10 : 0) : down;
                set({ downMode: mode, downValue: next });
              }}
            >
              <SelectTrigger className="w-20">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="percent">%</SelectItem>
                <SelectItem value="amount">Rs</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </Field>
        <Field label="Markup %" hint={preview.markupAmount ? `= ${rs(preview.markupAmount)}` : 'On the amount financed'}>
          <NumberInput value={value.markupPct} onChange={(n) => set({ markupPct: n })} min={0} />
        </Field>
        <Field label="Installments">
          <NumberInput value={value.count} onChange={(n) => set({ count: Math.max(0, Math.floor(n)) })} min={1} step={1} />
        </Field>
        <Field label="Every">
          <Select
            value={value.frequency}
            onValueChange={(v) => {
              const frequency = v as InstallmentFrequency;
              set({ frequency, firstDueDate: value.firstDueTouched ? value.firstDueDate : addPeriods(todayStr(), 1, frequency) });
            }}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="monthly">Month</SelectItem>
              <SelectItem value="weekly">Week</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        <Field label="First installment due" className="col-span-2 sm:col-span-1">
          <Input type="date" value={value.firstDueDate} onChange={(e) => set({ firstDueDate: e.target.value, firstDueTouched: true })} />
        </Field>
      </div>

      <div className="rounded-lg border bg-muted/40 p-3 text-sm">
        <div className="grid grid-cols-2 gap-x-4 gap-y-1">
          <span className="text-muted-foreground">Price on plan</span>
          <span className="text-right tabular-nums">{rs(price)}</span>
          <span className="text-muted-foreground">Down payment</span>
          <span className="text-right tabular-nums">{rs(down)}</span>
          <span className="text-muted-foreground">Financed</span>
          <span className="text-right tabular-nums">{rs(preview.financed)}</span>
          {preview.markupAmount > 0 && (
            <>
              <span className="text-muted-foreground">Markup {value.markupPct}%</span>
              <span className="text-right tabular-nums">{rs(preview.markupAmount)}</span>
            </>
          )}
          <span className="font-medium">
            {preview.schedule.length} × {value.frequency === 'weekly' ? 'weekly' : 'monthly'}
          </span>
          <span className="text-right font-semibold tabular-nums">{rs(preview.installmentAmount)}</span>
          <span className="font-medium">Customer pays in all</span>
          <span className="text-right font-semibold tabular-nums">{rs(preview.grandTotal)}</span>
        </div>
        {preview.financed <= 0 && <p className="mt-2 text-xs text-warning">Nothing is left to finance. Use full payment instead.</p>}
      </div>

      {preview.schedule.length > 0 && preview.financed > 0 && (
        <div className="max-h-44 overflow-auto rounded-md border">
          <Table>
            <TableHeader className="sticky top-0 bg-muted">
              <TableRow>
                <TableHead className="h-8">No.</TableHead>
                <TableHead className="h-8">Due date</TableHead>
                <TableHead className="h-8 text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {preview.schedule.map((s) => (
                <TableRow key={s.seq}>
                  <TableCell className="py-1">{s.seq}</TableCell>
                  <TableCell className="py-1">{fmtDate(s.dueDate)}</TableCell>
                  <TableCell className="py-1 text-right tabular-nums">{rs(s.amount)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <div className="space-y-3 rounded-lg border p-3">
        <label className="flex items-center justify-between gap-2 text-sm font-medium">
          Late fee on overdue installments
          <Switch checked={value.lateFeeEnabled} onCheckedChange={(v) => set({ lateFeeEnabled: v })} />
        </label>
        <div className={cn('grid grid-cols-3 gap-2', !value.lateFeeEnabled && 'pointer-events-none opacity-50')}>
          <Field label="Type">
            <Select value={value.lateFeeType} onValueChange={(v) => set({ lateFeeType: v as LateFeeType })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(LATE_FEE_TYPE_LABEL) as LateFeeType[]).map((t) => (
                  <SelectItem key={t} value={t}>
                    {LATE_FEE_TYPE_LABEL[t]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label={value.lateFeeType === 'percent' ? 'Percent' : 'Amount (Rs)'}>
            <NumberInput value={value.lateFeeValue} onChange={(n) => set({ lateFeeValue: n })} min={0} />
          </Field>
          <Field label="Grace days">
            <NumberInput value={value.graceDays} onChange={(n) => set({ graceDays: Math.max(0, Math.floor(n)) })} min={0} step={1} />
          </Field>
        </div>
      </div>

      <div className="space-y-3 rounded-lg border p-3">
        <p className="text-sm font-medium">Guarantor (optional)</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label="Name">
            <Input value={value.guarantorName} onChange={(e) => set({ guarantorName: e.target.value })} />
          </Field>
          <Field label="CNIC">
            <Input
              value={value.guarantorCnic}
              onChange={(e) => set({ guarantorCnic: formatCnic(e.target.value) })}
              placeholder="35202-1234567-1"
              inputMode="numeric"
            />
          </Field>
          <Field label="Phone">
            <Input value={value.guarantorPhone} onChange={(e) => set({ guarantorPhone: e.target.value })} inputMode="tel" />
          </Field>
          <Field label="Relation">
            <Input value={value.guarantorRelation} onChange={(e) => set({ guarantorRelation: e.target.value })} placeholder="Brother, employer..." />
          </Field>
          <Field label="Address" className="sm:col-span-2">
            <Input value={value.guarantorAddress} onChange={(e) => set({ guarantorAddress: e.target.value })} />
          </Field>
          <Field label="Post-dated cheque numbers" className="sm:col-span-2" hint="Separate with commas">
            <Input value={value.cheques} onChange={(e) => set({ cheques: e.target.value })} />
          </Field>
        </div>
        <p className="text-xs text-muted-foreground">The guarantor's CNIC photos can be added after saving the sale.</p>
      </div>
    </div>
  );
}
