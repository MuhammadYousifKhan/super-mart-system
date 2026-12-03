import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRightLeft, Bike, FileText, Gift, Loader2, MessageCircle, Plus, Printer, ReceiptText, RotateCcw, Save, ShoppingCart, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Field, NumberInput, Page, PageHeader } from '@/components/showroom/common';
import { CustomerPicker } from '@/components/showroom/CustomerPicker';
import { UnitScanInput } from '@/components/showroom/UnitScanInput';
import { PaymentSplitsEditor, defaultSplit, splitsTotal } from '@/components/showroom/PaymentSplitsEditor';
import { AttachmentsPanel } from '@/components/showroom/AttachmentsPanel';
import { useReceiptWhatsApp } from '@/components/showroom/PaymentDialogs';
import { usePrintCtx } from '@/components/showroom/printing';
import { PlanEditor } from '@/components/showroom/sales/PlanEditor';
import { defaultPlanState, downPaymentOf, planPreviewOf, toPlanInput, type PlanState } from '@/components/showroom/sales/planState';
import { PartSearch } from '@/components/showroom/sales/PartSearch';
import { ScooterCard } from '@/components/showroom/sales/ScooterCard';
import { modelSpecs } from '@/components/showroom/sales/scooterSpecs';
import { useShowroom } from '@/contexts/useShowroom';
import { useAuth } from '@/contexts/useAuth';
import { WALK_IN_CUSTOMER_ID } from '@/data/defaults';
import type { NewSaleInput, SaleResult } from '@/data/actions';
import { PAYMENT_MODE_LABEL, customerCredit } from '@/lib/showroom/derive';
import { newId, round2, rs, todayStr } from '@/lib/showroom/format';
import { printReceipt, printSaleDoc, type SaleDoc } from '@/lib/showroom/print';
import { cn } from '@/lib/utils';
import type { PaymentMode, PaymentSplit } from '@/types/showroom';

interface PartLine {
  key: string;
  partId: string;
  qty: number;
  price: number;
  discount: number;
}
interface FreeLine {
  key: string;
  partId: string;
  qty: number;
}
interface ChargeLine {
  key: string;
  description: string;
  amount: number;
}
interface TradeInState {
  modelId: string;
  motorNo: string;
  chassisNo: string;
  color: string;
  year: number;
  conditionNotes: string;
  agreedValue: number;
  resalePrice: number;
}

const emptyTradeIn = (): TradeInState => ({
  modelId: '',
  motorNo: '',
  chassisNo: '',
  color: '',
  year: new Date().getFullYear() - 1,
  conditionNotes: '',
  agreedValue: 0,
  resalePrice: 0,
});

const MODES: PaymentMode[] = ['full', 'partial', 'installment', 'booking'];

export default function NewSale() {
  const { data, derived, settings, accounts, buildSaleLines, saleTotals, createSale, fresh } = useShowroom();
  const { can } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { ctx } = usePrintCtx();
  const sendWhatsApp = useReceiptWhatsApp();

  const [customerId, setCustomerId] = useState(() => params.get('customer') || '');
  const [mode, setMode] = useState<PaymentMode>(() => (params.get('mode') === 'booking' ? 'booking' : 'full'));
  const [saleDate, setSaleDate] = useState(todayStr());
  const [unitId, setUnitId] = useState('');
  const [unitPrice, setUnitPrice] = useState(0);
  const [unitDiscount, setUnitDiscount] = useState(0);
  const [bookByModel, setBookByModel] = useState(false);
  const [bookingModelId, setBookingModelId] = useState('');
  const [bookingColor, setBookingColor] = useState('');
  const [parts, setParts] = useState<PartLine[]>([]);
  const [freeItems, setFreeItems] = useState<FreeLine[]>([]);
  const [charges, setCharges] = useState<ChargeLine[]>([]);
  const [discount, setDiscount] = useState(0);
  const [regOn, setRegOn] = useState(false);
  const [regFee, setRegFee] = useState(settings.registrationFee || 0);
  const [plateCharge, setPlateCharge] = useState(settings.plateCharge || 0);
  const [tradeInOn, setTradeInOn] = useState(false);
  const [tradeIn, setTradeIn] = useState<TradeInState>(emptyTradeIn);
  const [plan, setPlan] = useState<PlanState>(() => defaultPlanState(settings));
  const [promisedDate, setPromisedDate] = useState('');
  const [useCredit, setUseCredit] = useState(true);
  const [splits, setSplits] = useState<PaymentSplit[]>(() => [defaultSplit(accounts, 0)]);
  const [splitsTouched, setSplitsTouched] = useState(false);
  const [paymentNote, setPaymentNote] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SaleResult | null>(null);

  // ?unit=<id> from the stock page.
  useEffect(() => {
    const id = params.get('unit');
    if (!id) return;
    const u = derived.unitById.get(id);
    if (u && u.status === 'in_stock') {
      setUnitId(u.id);
      setUnitPrice(u.salePrice);
    }
    // Only on first load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const unit = unitId ? derived.unitById.get(unitId) : undefined;
  const models = useMemo(
    () => data.models.filter((m) => !m.isDeleted && m.isActive !== false).sort((a, b) => `${a.brand} ${a.name}`.localeCompare(`${b.brand} ${b.name}`)),
    [data.models]
  );
  const allModels = useMemo(() => data.models.filter((m) => !m.isDeleted), [data.models]);
  const bookingModel = bookingModelId ? derived.modelById.get(bookingModelId) : undefined;
  const useModelBooking = mode === 'booking' && bookByModel && !unitId;
  const hasScooter = !!unit || (useModelBooking && !!bookingModel);

  // A walk-in customer can only buy parts with full payment.
  useEffect(() => {
    if (customerId === WALK_IN_CUSTOMER_ID && (hasScooter || mode !== 'full')) setCustomerId('');
  }, [customerId, hasScooter, mode]);

  // Lines and totals, exactly as the sale will be saved.
  const calc = useMemo(() => {
    try {
      const lines = buildSaleLines({
        unitId: unit?.id,
        unitPrice: unit ? unitPrice : useModelBooking ? unitPrice : undefined,
        unitDiscount,
        bookingModelId: useModelBooking ? bookingModelId || undefined : undefined,
        bookingColor: useModelBooking ? bookingColor || undefined : undefined,
        parts: parts.map((p) => ({ partId: p.partId, qty: p.qty, price: p.price, discount: p.discount })),
        freeItems: freeItems.map((f) => ({ partId: f.partId, qty: f.qty })),
        charges: charges.map((c) => ({ type: 'other' as const, description: c.description, amount: c.amount })),
        registration: regOn && hasScooter ? { registrationFee: regFee, plateCharge } : undefined,
      });
      return { lines, totals: saleTotals(lines, discount), error: '' };
    } catch (err) {
      return { lines: [], totals: saleTotals([], 0), error: (err as Error).message };
    }
  }, [buildSaleLines, saleTotals, unit, unitPrice, unitDiscount, useModelBooking, bookingModelId, bookingColor, parts, freeItems, charges, regOn, hasScooter, regFee, plateCharge, discount]);

  const base = calc.totals.base;
  const tradeInValue = tradeInOn ? Math.max(0, tradeIn.agreedValue || 0) : 0;
  const availableCredit = customerId && customerId !== WALK_IN_CUSTOMER_ID ? customerCredit(derived, customerId) : 0;
  const creditUsed = useCredit ? round2(Math.min(availableCredit, Math.max(0, base - tradeInValue))) : 0;
  const planPrice = round2(base - tradeInValue - creditUsed);
  const planPreview = mode === 'installment' ? planPreviewOf(plan, planPrice) : null;
  const markup = planPreview?.markupAmount || 0;
  const total = round2(base + markup);
  const dueAfterCredits = round2(total - tradeInValue - creditUsed);
  const target = mode === 'full' ? Math.max(0, dueAfterCredits) : mode === 'installment' ? downPaymentOf(plan, planPrice) : undefined;
  const paidNow = splitsTotal(splits);
  const balanceAfter = round2(dueAfterCredits - paidNow);

  // Fill the amount for full payment / down payment until the user types their own.
  useEffect(() => {
    if (splitsTouched) return;
    setSplits((s) => {
      const first = s[0] || defaultSplit(accounts, 0);
      const amount = target ?? 0;
      if (s.length === 1 && first.amount === amount) return s;
      return [{ ...first, amount }];
    });
  }, [target, splitsTouched, accounts]);

  const customer = customerId ? derived.customerById.get(customerId) : undefined;
  const customerBalance = customerId ? derived.customerBalance.get(customerId) || 0 : 0;
  const nothingToSell = calc.lines.filter((l) => l.kind !== 'charge').length === 0;

  const pickUnit = (id: string, price: number) => {
    setUnitId(id);
    setUnitPrice(price);
    setUnitDiscount(0);
    setBookByModel(false);
  };

  const addPart = (partId: string) => {
    const part = derived.partById.get(partId);
    if (!part) return;
    setParts((list) => {
      const existing = list.find((l) => l.partId === partId);
      if (existing) return list.map((l) => (l.partId === partId ? { ...l, qty: l.qty + 1 } : l));
      return [...list, { key: newId(), partId, qty: 1, price: part.salePrice, discount: 0 }];
    });
  };

  const addFree = (partId: string) => {
    setFreeItems((list) => {
      const existing = list.find((l) => l.partId === partId);
      if (existing) return list.map((l) => (l.partId === partId ? { ...l, qty: l.qty + 1 } : l));
      return [...list, { key: newId(), partId, qty: 1 }];
    });
  };

  const reset = () => {
    setCustomerId('');
    setMode('full');
    setSaleDate(todayStr());
    setUnitId('');
    setUnitPrice(0);
    setUnitDiscount(0);
    setBookByModel(false);
    setBookingModelId('');
    setBookingColor('');
    setParts([]);
    setFreeItems([]);
    setCharges([]);
    setDiscount(0);
    setRegOn(false);
    setRegFee(settings.registrationFee || 0);
    setPlateCharge(settings.plateCharge || 0);
    setTradeInOn(false);
    setTradeIn(emptyTradeIn());
    setPlan(defaultPlanState(settings));
    setPromisedDate('');
    setUseCredit(true);
    setSplits([defaultSplit(accounts, 0)]);
    setSplitsTouched(false);
    setPaymentNote('');
    setNotes('');
    setResult(null);
  };

  const submit = async () => {
    if (!customerId) {
      toast.error('Choose or add the customer first.');
      return;
    }
    if (calc.error) {
      toast.error(calc.error);
      return;
    }
    if (nothingToSell) {
      toast.error('Add a scooter or items to the sale.');
      return;
    }
    if (useModelBooking && !bookingModelId) {
      toast.error('Choose the model to book.');
      return;
    }
    const input: NewSaleInput = {
      customerId,
      date: saleDate,
      paymentMode: mode,
      unitId: unit?.id,
      unitPrice: unit || useModelBooking ? unitPrice : undefined,
      unitDiscount,
      bookingModelId: useModelBooking ? bookingModelId : undefined,
      bookingColor: useModelBooking ? bookingColor || undefined : undefined,
      parts: parts.map((p) => ({ partId: p.partId, qty: p.qty, price: p.price, discount: p.discount })),
      freeItems: freeItems.map((f) => ({ partId: f.partId, qty: f.qty })),
      charges: charges.filter((c) => c.amount > 0).map((c) => ({ type: 'other' as const, description: c.description, amount: c.amount })),
      discount,
      tradeIn: tradeInOn
        ? {
            modelId: tradeIn.modelId,
            motorNo: tradeIn.motorNo,
            chassisNo: tradeIn.chassisNo,
            color: tradeIn.color,
            year: tradeIn.year || undefined,
            conditionNotes: tradeIn.conditionNotes,
            agreedValue: tradeIn.agreedValue,
            resalePrice: tradeIn.resalePrice || undefined,
          }
        : undefined,
      registration: regOn && hasScooter ? { registrationFee: regFee, plateCharge } : undefined,
      plan: mode === 'installment' ? toPlanInput(plan, planPrice) : undefined,
      promisedDate: mode === 'partial' ? promisedDate || undefined : undefined,
      payment: { splits, note: paymentNote },
      useCredit: creditUsed || undefined,
      notes,
    };
    setBusy(true);
    try {
      const r = await createSale(input);
      toast.success(`${r.sale.status === 'booked' ? 'Booking' : 'Sale'} ${r.sale.number} saved`);
      setResult(r);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const printDoc = (doc: SaleDoc) => {
    if (!result) return;
    const f = fresh();
    const sale = f.derived.saleById.get(result.sale.id) || result.sale;
    printSaleDoc({ ...ctx, ...f }, sale, doc);
  };

  const modeHint: Record<PaymentMode, string> = {
    full: 'Customer pays the whole price now.',
    partial: 'Customer pays part now and the rest later. The scooter can leave before full payment.',
    installment: 'Down payment now, then fixed weekly or monthly installments.',
    booking: 'Advance (token) to reserve a scooter or a model not in stock. Becomes a sale on delivery.',
  };

  return (
    <Page>
      <PageHeader
        title={mode === 'booking' ? 'New booking' : 'New sale'}
        icon={<ShoppingCart className="h-5 w-5" />}
        actions={
          <>
            <Button variant="outline" onClick={reset}>
              <RotateCcw className="mr-1.5 h-4 w-4" /> Clear
            </Button>
            <Button variant="outline" asChild>
              <Link to="/sales">
                <ReceiptText className="mr-1.5 h-4 w-4" /> All sales
              </Link>
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
        {/* Left: who and what */}
        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">1. Customer</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <CustomerPicker value={customerId} onChange={setCustomerId} allowWalkIn={!hasScooter && mode === 'full'} />
              {customer && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  {customer.cnic && <span>CNIC {customer.cnic}</span>}
                  {customer.address && <span className="truncate">{customer.address}</span>}
                  {customerBalance > 0.5 && <span className="font-medium text-destructive">Already owes {rs(customerBalance)}</span>}
                  {availableCredit > 0.5 && <span className="font-medium text-success">Has credit {rs(availableCredit)}</span>}
                  {(derived.bookingAdvance.get(customer.id) || 0) > 0.5 && (
                    <span className="font-medium text-warning">Booking advance {rs(derived.bookingAdvance.get(customer.id) || 0)} (held for the booking)</span>
                  )}
                  <Link to={`/customers/${customer.id}`} className="text-primary hover:underline">
                    Profile
                  </Link>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Bike className="h-4 w-4" /> 2. Scooter
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {mode === 'booking' && !unit && (
                <ToggleGroup type="single" value={bookByModel ? 'model' : 'stock'} onValueChange={(v) => v && setBookByModel(v === 'model')} className="justify-start">
                  <ToggleGroupItem value="stock" variant="outline" size="sm">
                    Scooter in stock
                  </ToggleGroupItem>
                  <ToggleGroupItem value="model" variant="outline" size="sm">
                    Model not in stock yet
                  </ToggleGroupItem>
                </ToggleGroup>
              )}

              {unit ? (
                <div className="space-y-3">
                  <div className="relative">
                    <ScooterCard unit={unit} showCost={can.seeCost} />
                    <Button variant="ghost" size="icon" className="absolute -right-2 -top-2 h-6 w-6 rounded-full border bg-card shadow-card hover:bg-destructive hover:text-destructive-foreground" onClick={() => setUnitId('')} title="Remove scooter">
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Sale price" hint={unitPrice !== unit.salePrice ? `List price ${rs(unit.salePrice)}` : undefined}>
                      <NumberInput value={unitPrice} onChange={setUnitPrice} min={0} />
                    </Field>
                    <Field label="Discount on scooter">
                      <NumberInput value={unitDiscount || ''} onChange={setUnitDiscount} min={0} placeholder="0" />
                    </Field>
                  </div>
                </div>
              ) : useModelBooking ? (
                <div className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Model" required>
                      <Select
                        value={bookingModelId}
                        onValueChange={(v) => {
                          setBookingModelId(v);
                          const m = derived.modelById.get(v);
                          setUnitPrice(m?.salePrice || 0);
                          setBookingColor(m?.colors[0] || '');
                        }}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Choose model" />
                        </SelectTrigger>
                        <SelectContent>
                          {models.map((m) => (
                            <SelectItem key={m.id} value={m.id}>
                              {m.brand} {m.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                    <Field label="Colour">
                      <Select value={bookingColor} onValueChange={setBookingColor} disabled={!bookingModel}>
                        <SelectTrigger>
                          <SelectValue placeholder="Colour" />
                        </SelectTrigger>
                        <SelectContent>
                          {(bookingModel?.colors.length ? bookingModel.colors : settings.colors).map((c) => (
                            <SelectItem key={c} value={c}>
                              {c}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                    <Field label="Agreed price">
                      <NumberInput value={unitPrice} onChange={setUnitPrice} min={0} />
                    </Field>
                    <Field label="Discount">
                      <NumberInput value={unitDiscount || ''} onChange={setUnitDiscount} min={0} placeholder="0" />
                    </Field>
                  </div>
                  {bookingModel && <p className="text-xs text-muted-foreground">{modelSpecs(bookingModel)}</p>}
                </div>
              ) : (
                <div className="space-y-1.5">
                  <UnitScanInput onSelect={(u) => pickUnit(u.id, u.salePrice)} autoFocus />
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">3. Parts, free items and charges</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2">
                <p className="text-sm font-medium">Parts & accessories sold</p>
                <PartSearch onPick={(p) => addPart(p.id)} />
                {parts.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-xs text-muted-foreground">
                          <th className="py-1 font-medium">Item</th>
                          <th className="w-20 py-1 font-medium">Qty</th>
                          <th className="w-28 py-1 font-medium">Price</th>
                          <th className="w-24 py-1 font-medium">Discount</th>
                          <th className="w-28 py-1 text-right font-medium">Amount</th>
                          <th className="w-8" />
                        </tr>
                      </thead>
                      <tbody>
                        {parts.map((l) => {
                          const part = derived.partById.get(l.partId);
                          const stock = derived.partQty.get(l.partId) || 0;
                          const used = l.qty + freeItems.filter((f) => f.partId === l.partId).reduce((t, f) => t + f.qty, 0);
                          return (
                            <tr key={l.key} className="border-t">
                              <td className="py-1.5 pr-2">
                                <div className="font-medium">{part?.name}</div>
                                <div className={cn('text-xs', used > stock && mode !== 'booking' ? 'text-destructive' : 'text-muted-foreground')}>{stock} in stock</div>
                              </td>
                              <td className="py-1.5 pr-2">
                                <NumberInput value={l.qty} onChange={(n) => setParts((ps) => ps.map((p) => (p.key === l.key ? { ...p, qty: Math.max(1, Math.floor(n)) } : p)))} min={1} step={1} />
                              </td>
                              <td className="py-1.5 pr-2">
                                <NumberInput value={l.price} onChange={(n) => setParts((ps) => ps.map((p) => (p.key === l.key ? { ...p, price: n } : p)))} min={0} />
                              </td>
                              <td className="py-1.5 pr-2">
                                <NumberInput value={l.discount || ''} onChange={(n) => setParts((ps) => ps.map((p) => (p.key === l.key ? { ...p, discount: n } : p)))} min={0} placeholder="0" />
                              </td>
                              <td className="py-1.5 text-right tabular-nums">{rs(l.qty * l.price - (l.discount || 0))}</td>
                              <td>
                                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setParts((ps) => ps.filter((p) => p.key !== l.key))}>
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <Separator />

              <div className="space-y-2">
                <p className="flex items-center gap-1.5 text-sm font-medium">
                  <Gift className="h-4 w-4" /> Free items (helmet, extra charger...)
                </p>
                <PartSearch onPick={(p) => addFree(p.id)} placeholder="Add a free item: scan or search part" />
                {freeItems.map((f) => {
                  const part = derived.partById.get(f.partId);
                  return (
                    <div key={f.key} className="flex items-center gap-2 text-sm">
                      <span className="flex-1 truncate">
                        {part?.name} <span className="text-xs text-muted-foreground">({derived.partQty.get(f.partId) || 0} in stock)</span>
                      </span>
                      <NumberInput
                        className="w-20"
                        value={f.qty}
                        onChange={(n) => setFreeItems((fs) => fs.map((x) => (x.key === f.key ? { ...x, qty: Math.max(1, Math.floor(n)) } : x)))}
                        min={1}
                        step={1}
                      />
                      <span className="w-14 text-right text-xs text-success">Free</span>
                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setFreeItems((fs) => fs.filter((x) => x.key !== f.key))}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  );
                })}
              </div>

              <Separator />

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium">Other charges</p>
                  <Button variant="outline" size="sm" onClick={() => setCharges((c) => [...c, { key: newId(), description: '', amount: 0 }])}>
                    <Plus className="mr-1 h-3.5 w-3.5" /> Add charge
                  </Button>
                </div>
                {charges.map((c) => (
                  <div key={c.key} className="flex items-center gap-2">
                    <Input
                      value={c.description}
                      placeholder="e.g. Accessories fitting, delivery"
                      onChange={(e) => setCharges((cs) => cs.map((x) => (x.key === c.key ? { ...x, description: e.target.value } : x)))}
                    />
                    <NumberInput
                      className="w-32"
                      value={c.amount || ''}
                      placeholder="Amount"
                      onChange={(n) => setCharges((cs) => cs.map((x) => (x.key === c.key ? { ...x, amount: n } : x)))}
                      min={0}
                    />
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setCharges((cs) => cs.filter((x) => x.key !== c.key))}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>

              {hasScooter && (
                <>
                  <Separator />
                  <div className="space-y-3">
                    <label className="flex items-center justify-between gap-2 text-sm font-medium">
                      <span className="flex items-center gap-1.5">
                        <FileText className="h-4 w-4" /> Registration and number plate
                      </span>
                      <Switch checked={regOn} onCheckedChange={setRegOn} />
                    </label>
                    {regOn && (
                      <div className="grid grid-cols-2 gap-3">
                        <Field label="Registration fee">
                          <NumberInput value={regFee} onChange={setRegFee} min={0} />
                        </Field>
                        <Field label="Number plate charge">
                          <NumberInput value={plateCharge} onChange={setPlateCharge} min={0} />
                        </Field>
                      </div>
                    )}
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center justify-between gap-2 text-base">
                <span className="flex items-center gap-2">
                  <ArrowRightLeft className="h-4 w-4" /> 4. Trade-in (old scooter as part payment)
                </span>
                <Switch checked={tradeInOn} onCheckedChange={setTradeInOn} />
              </CardTitle>
            </CardHeader>
            {tradeInOn && (
              <CardContent className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Model of old scooter" required>
                    <Select value={tradeIn.modelId} onValueChange={(v) => setTradeIn((t) => ({ ...t, modelId: v }))}>
                      <SelectTrigger>
                        <SelectValue placeholder="Choose model" />
                      </SelectTrigger>
                      <SelectContent>
                        {allModels.map((m) => (
                          <SelectItem key={m.id} value={m.id}>
                            {m.brand} {m.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field label="Colour" required>
                    <Input list="trade-in-colours" value={tradeIn.color} onChange={(e) => setTradeIn((t) => ({ ...t, color: e.target.value }))} />
                    <datalist id="trade-in-colours">
                      {settings.colors.map((c) => (
                        <option key={c} value={c} />
                      ))}
                    </datalist>
                  </Field>
                  <Field label="Motor number" required>
                    <Input className="font-mono uppercase" value={tradeIn.motorNo} onChange={(e) => setTradeIn((t) => ({ ...t, motorNo: e.target.value }))} />
                  </Field>
                  <Field label="Chassis number" required>
                    <Input className="font-mono uppercase" value={tradeIn.chassisNo} onChange={(e) => setTradeIn((t) => ({ ...t, chassisNo: e.target.value }))} />
                  </Field>
                  <Field label="Year">
                    <NumberInput value={tradeIn.year} onChange={(n) => setTradeIn((t) => ({ ...t, year: Math.floor(n) }))} step={1} />
                  </Field>
                  <Field label="Agreed value" required>
                    <NumberInput value={tradeIn.agreedValue || ''} onChange={(n) => setTradeIn((t) => ({ ...t, agreedValue: n }))} min={0} />
                  </Field>
                  <Field label="Resale price">
                    <NumberInput value={tradeIn.resalePrice || ''} onChange={(n) => setTradeIn((t) => ({ ...t, resalePrice: n }))} min={0} />
                  </Field>
                  <Field label="Condition notes">
                    <Input value={tradeIn.conditionNotes} onChange={(e) => setTradeIn((t) => ({ ...t, conditionNotes: e.target.value }))} placeholder="Scratches, battery health..." />
                  </Field>
                </div>
                <p className="text-xs text-muted-foreground">The old scooter goes into stock as a Used unit, with the agreed value as its cost.</p>
              </CardContent>
            )}
          </Card>

          <Card>
            <CardContent className="pt-6">
              <Field label="Notes on this sale">
                <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Optional" />
              </Field>
            </CardContent>
          </Card>
        </div>

        {/* Right: payment */}
        <div className="space-y-4 lg:sticky lg:top-4 lg:self-start">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">5. Payment</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
                {MODES.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setMode(m);
                      setSplitsTouched(false);
                    }}
                    className={cn(
                      'rounded-md px-2 py-1.5 text-sm font-medium transition',
                      mode === m ? 'bg-background text-foreground shadow' : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {PAYMENT_MODE_LABEL[m].replace(' (advance)', '').replace(' plan', '')}
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">{modeHint[mode]}</p>

              <Field label="Date">
                <Input type="date" value={saleDate} max={todayStr()} onChange={(e) => setSaleDate(e.target.value || todayStr())} />
              </Field>

              <div className="space-y-1 rounded-lg border p-3 text-sm">
                <Row label="Items" value={rs(calc.totals.subtotal)} />
                {calc.totals.chargesTotal > 0 && <Row label="Charges" value={rs(calc.totals.chargesTotal)} />}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Extra discount</span>
                  <NumberInput className="h-8 w-28 text-right" value={discount || ''} onChange={setDiscount} min={0} placeholder="0" />
                </div>
                {calc.totals.discount > 0 && <Row label="Total discount" value={`- ${rs(calc.totals.discount)}`} />}
                {markup > 0 && <Row label={`Markup ${plan.markupPct}%`} value={rs(markup)} />}
                <Separator className="my-1.5" />
                <Row label="Total" value={rs(total)} strong />
                {tradeInValue > 0 && <Row label="Trade-in" value={`- ${rs(tradeInValue)}`} />}
                {availableCredit > 0 && (
                  <label className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2">
                      <Checkbox checked={useCredit} onCheckedChange={(v) => setUseCredit(!!v)} /> Use customer credit ({rs(availableCredit)})
                    </span>
                    {creditUsed > 0 && <span className="tabular-nums">- {rs(creditUsed)}</span>}
                  </label>
                )}
                <Row label={mode === 'booking' ? 'Price to be paid' : 'Amount due'} value={rs(Math.max(0, dueAfterCredits))} strong />
                {calc.error && <p className="pt-1 text-xs text-destructive">{calc.error}</p>}
              </div>

              {mode === 'installment' && (
                <div className="rounded-lg border p-3">
                  <p className="mb-3 text-sm font-medium">Installment plan</p>
                  <PlanEditor value={plan} onChange={setPlan} price={planPrice} />
                </div>
              )}

              {mode === 'partial' && (
                <Field label="Promised date for the rest">
                  <Input type="date" value={promisedDate} min={todayStr()} onChange={(e) => setPromisedDate(e.target.value)} />
                </Field>
              )}

              <div className="space-y-2">
                <p className="text-sm font-medium">
                  {mode === 'installment' ? 'Down payment received' : mode === 'booking' ? 'Advance (token) received' : mode === 'partial' ? 'Amount received now' : 'Payment received'}
                </p>
                <PaymentSplitsEditor
                  value={splits}
                  onChange={(v) => {
                    setSplits(v);
                    setSplitsTouched(true);
                  }}
                  target={target}
                  compact
                />
                <Input value={paymentNote} onChange={(e) => setPaymentNote(e.target.value)} placeholder="Payment note (optional)" />
              </div>

              {(mode === 'partial' || mode === 'booking') && (
                <div className={cn('rounded-lg p-2 text-center text-sm font-medium', balanceAfter > 0 ? 'bg-destructive/10 text-destructive' : 'bg-success/10 text-success')}>
                  {balanceAfter > 0 ? `Balance after this: ${rs(balanceAfter)}` : 'Nothing left to pay'}
                </div>
              )}

              <Button className="w-full" size="lg" onClick={() => void submit()} disabled={busy || !customerId || nothingToSell}>
                {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                {mode === 'booking' ? 'Save booking' : 'Save sale'}
                {paidNow > 0 ? ` · ${rs(paidNow)}` : ''}
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>

      <Dialog open={!!result} onOpenChange={(o) => !o && setResult(null)}>
        <DialogContent className="max-h-[92vh] max-w-xl overflow-y-auto">
          {result && (
            <ResultBody
              result={result}
              onPrint={printDoc}
              onPrintReceipt={(p) => printReceipt({ ...ctx, ...fresh() }, p)}
              onWhatsApp={sendWhatsApp}
              onOpen={() => navigate(`/sales/${result.sale.id}`)}
              onNew={reset}
            />
          )}
        </DialogContent>
      </Dialog>
    </Page>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn('flex justify-between gap-2', strong && 'text-base font-semibold')}>
      <span className={strong ? '' : 'text-muted-foreground'}>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}

function ResultBody({
  result,
  onPrint,
  onPrintReceipt,
  onWhatsApp,
  onOpen,
  onNew,
}: {
  result: SaleResult;
  onPrint: (doc: SaleDoc) => void;
  onPrintReceipt: (p: SaleResult['receipts'][number]) => void;
  onWhatsApp: (p: SaleResult['receipts'][number]) => void;
  onOpen: () => void;
  onNew: () => void;
}) {
  const { derived } = useShowroom();
  const sale = derived.saleById.get(result.sale.id) || result.sale;
  const fin = derived.saleFin.get(sale.id);
  const isBooking = sale.status === 'booked';
  const hasUnit = sale.lines.some((l) => l.kind === 'unit' && l.unitId);
  const moneyReceipts = result.receipts.filter((r) => r.kind !== 'trade_in' && r.kind !== 'credit_applied');
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {isBooking ? 'Booking' : 'Sale'} {sale.number} saved
        </DialogTitle>
        <DialogDescription>
          {derived.customerById.get(sale.customerId)?.name} · Total {rs(sale.total)} · Paid {rs(fin?.paid || 0)} · Balance {rs(fin?.balance || 0)}
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={() => onPrint('invoice')}>
            <Printer className="mr-1.5 h-4 w-4" /> {isBooking ? 'Booking receipt' : 'Sale invoice'}
          </Button>
          {!isBooking && hasUnit && (
            <Button variant="outline" onClick={() => onPrint('delivery')}>
              <Printer className="mr-1.5 h-4 w-4" /> Delivery note
            </Button>
          )}
          {!isBooking && hasUnit && (
            <Button variant="outline" onClick={() => onPrint('warranty')}>
              <Printer className="mr-1.5 h-4 w-4" /> Warranty card
            </Button>
          )}
          {sale.plan && (
            <Button variant="outline" onClick={() => onPrint('schedule')}>
              <Printer className="mr-1.5 h-4 w-4" /> Installment schedule
            </Button>
          )}
        </div>
        {moneyReceipts.length > 0 && (
          <div className="space-y-2">
            <p className="text-sm font-medium">Receipts</p>
            {moneyReceipts.map((r) => (
              <div key={r.id} className="flex items-center justify-between gap-2 rounded-lg border p-2 text-sm">
                <span>
                  {r.receiptNo} · <b className="tabular-nums">{rs(r.amount)}</b>
                </span>
                <span className="flex gap-1">
                  <Button variant="ghost" size="sm" onClick={() => onPrintReceipt(r)}>
                    <Printer className="mr-1 h-4 w-4" /> Print
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => onWhatsApp(r)}>
                    <MessageCircle className="mr-1 h-4 w-4" /> WhatsApp
                  </Button>
                </span>
              </div>
            ))}
          </div>
        )}
        {sale.plan?.guarantor && (
          <AttachmentsPanel ownerType="guarantor" ownerId={sale.id} kinds={['cnic_front', 'cnic_back', 'document']} title={`Guarantor CNIC: ${sale.plan.guarantor.name}`} />
        )}
      </div>
      <DialogFooter className="gap-2">
        <Button variant="outline" onClick={onOpen}>
          Open {isBooking ? 'booking' : 'sale'}
        </Button>
        <Button onClick={onNew}>
          <Plus className="mr-1.5 h-4 w-4" /> New sale
        </Button>
      </DialogFooter>
    </>
  );
}
