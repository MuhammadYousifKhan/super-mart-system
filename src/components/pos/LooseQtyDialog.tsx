import { useEffect, useMemo, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Scale, Banknote, AlertTriangle } from 'lucide-react';
import type { Product, Unit } from '@/types/pos';
import { formatPKR } from '@/pages/Analytics';
import { cn } from '@/lib/utils';
import {
  formatQty,
  isValidQty,
  lineGross,
  parseQty,
  qtyAtLeast,
  qtyFromAmount,
  roundQty,
  trimNumber,
  unitKind,
  unitShort,
} from '@/lib/quantity';

interface LooseQtyDialogProps {
  product: Product | null;
  unit?: Unit;
  onOpenChange: (open: boolean) => void;
  /** 'add' adds the amount to the sale; 'set' replaces the quantity of a line already on it. */
  mode?: 'add' | 'set';
  /** Quantity already on the sale (shown in 'set' mode, counted against stock in 'add' mode). */
  currentQuantity?: number;
  /** Stock on hand right now; null skips the check (negative stock allowed). */
  availableStock: number | null;
  onConfirm: (quantity: number) => void;
}

type Mode = 'weight' | 'amount';

/**
 * How much of a loose product (sugar, rice, daal ...) the customer wants: by weight (half a
 * kilo, 250 g) or by money ("Rs 100 of sugar"). The price stays per kg/litre; the quantity is
 * worked out from the amount, and the line comes to exactly the amount asked for.
 */
export function LooseQtyDialog({
  product,
  unit,
  onOpenChange,
  mode: dialogMode = 'add',
  currentQuantity = 0,
  availableStock,
  onConfirm,
}: LooseQtyDialogProps) {
  const kind = unitKind(unit);
  const metric = kind === 'kg' || kind === 'litre';
  const big = unitShort(unit) || 'unit';
  const small = kind === 'kg' ? 'g' : kind === 'litre' ? 'ml' : '';

  const [mode, setMode] = useState<Mode>('weight');
  const [weightText, setWeightText] = useState('');
  const [inSmall, setInSmall] = useState(false);
  const [amountText, setAmountText] = useState('');
  const weightRef = useRef<HTMLInputElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!product) return;
    setMode('weight');
    setAmountText('');
    if (dialogMode === 'set' && currentQuantity > 0) {
      const useSmall = metric && currentQuantity < 1;
      setInSmall(useSmall);
      setWeightText(trimNumber(useSmall ? currentQuantity * 1000 : currentQuantity, useSmall ? 0 : 3));
    } else {
      setInSmall(false);
      setWeightText('');
    }
    window.setTimeout(() => weightRef.current?.focus(), 50);
    // Reset only when a (new) product is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product?.id]);

  useEffect(() => {
    window.setTimeout(() => (mode === 'weight' ? weightRef : amountRef).current?.focus(), 50);
  }, [mode]);

  const price = product?.sellingPrice ?? 0;

  const quantity = useMemo(() => {
    if (mode === 'amount') {
      const amount = parseQty(amountText);
      return amount && amount > 0 ? qtyFromAmount(amount, price) : 0;
    }
    const typed = parseQty(weightText);
    if (!typed || typed <= 0) return 0;
    return roundQty(inSmall ? typed / 1000 : typed);
  }, [mode, amountText, weightText, inSmall, price]);

  const total = lineGross(price, quantity);
  const needed = dialogMode === 'add' ? roundQty(currentQuantity + quantity) : quantity;
  const shortOfStock = availableStock !== null && quantity > 0 && !qtyAtLeast(availableStock, needed);
  const valid = quantity > 0 && isValidQty(quantity, true) && !shortOfStock && price > 0;

  const confirm = () => {
    if (!valid) return;
    onConfirm(quantity);
  };

  const weightPresets: Array<{ label: string; qty: number }> = metric
    ? kind === 'kg'
      ? [
          { label: '250 g', qty: 0.25 },
          { label: '500 g', qty: 0.5 },
          { label: '750 g', qty: 0.75 },
          { label: '1 kg', qty: 1 },
          { label: '2 kg', qty: 2 },
          { label: '5 kg', qty: 5 },
        ]
      : [
          { label: '250 ml', qty: 0.25 },
          { label: '500 ml', qty: 0.5 },
          { label: '1 L', qty: 1 },
          { label: '1.5 L', qty: 1.5 },
          { label: '2 L', qty: 2 },
          { label: '5 L', qty: 5 },
        ]
    : [0.25, 0.5, 1, 2, 5, 10].map((q) => ({ label: `${trimNumber(q)} ${big}`, qty: q }));

  const amountPresets = [50, 100, 150, 200, 500, 1000];

  const pickWeight = (qty: number) => {
    setMode('weight');
    if (metric && qty < 1) {
      setInSmall(true);
      setWeightText(trimNumber(qty * 1000, 0));
    } else {
      setInSmall(false);
      setWeightText(trimNumber(qty, 3));
    }
  };

  return (
    <Dialog open={!!product} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md" onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), confirm())}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Scale className="h-5 w-5 text-primary" />
            {product?.name}
          </DialogTitle>
          <DialogDescription>
            {formatPKR(price)} per {big}
            {availableStock !== null && <> · In stock: {formatQty(availableStock, unit)}</>}
            {dialogMode === 'add' && currentQuantity > 0 && <> · Already on this sale: {formatQty(currentQuantity, unit)}</>}
          </DialogDescription>
        </DialogHeader>

        <Tabs value={mode} onValueChange={(v) => setMode(v as Mode)}>
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="weight" className="gap-1.5">
              <Scale className="h-4 w-4" /> By {metric ? (kind === 'kg' ? 'weight' : 'volume') : 'quantity'}
            </TabsTrigger>
            <TabsTrigger value="amount" className="gap-1.5">
              <Banknote className="h-4 w-4" /> By amount (Rs)
            </TabsTrigger>
          </TabsList>
        </Tabs>

        {mode === 'weight' ? (
          <div className="space-y-3">
            <div className="flex gap-2">
              <div className="flex-1 space-y-1">
                <Label htmlFor="loose-weight">{metric ? (kind === 'kg' ? 'Weight' : 'Volume') : 'Quantity'}</Label>
                <Input
                  id="loose-weight"
                  ref={weightRef}
                  inputMode="decimal"
                  value={weightText}
                  onChange={(e) => setWeightText(e.target.value)}
                  placeholder={inSmall ? `e.g. 500` : `e.g. 0.5`}
                  className="h-12 text-lg"
                />
              </div>
              {metric && (
                <div className="space-y-1">
                  <Label>Unit</Label>
                  <div className="flex h-12 overflow-hidden rounded-md border">
                    {[false, true].map((s) => (
                      <button
                        key={String(s)}
                        type="button"
                        onClick={() => {
                          // Keep the same amount when switching between kg and g.
                          const typed = parseQty(weightText);
                          if (typed && typed > 0 && s !== inSmall) {
                            setWeightText(trimNumber(s ? typed * 1000 : typed / 1000, s ? 0 : 3));
                          }
                          setInSmall(s);
                        }}
                        className={cn(
                          'px-4 text-sm font-medium',
                          inSmall === s ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'
                        )}
                      >
                        {s ? small : big}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {weightPresets.map((p) => (
                <Button key={p.label} type="button" variant="outline" size="sm" onClick={() => pickWeight(p.qty)}>
                  {p.label}
                </Button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="loose-amount">Customer wants (Rs)</Label>
              <Input
                id="loose-amount"
                ref={amountRef}
                inputMode="decimal"
                value={amountText}
                onChange={(e) => setAmountText(e.target.value)}
                placeholder="e.g. 100"
                className="h-12 text-lg"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              {amountPresets.map((a) => (
                <Button key={a} type="button" variant="outline" size="sm" onClick={() => setAmountText(String(a))}>
                  Rs {a}
                </Button>
              ))}
            </div>
          </div>
        )}

        <div className="rounded-lg border bg-muted/30 p-3 text-center">
          {quantity > 0 ? (
            <>
              <p className="text-2xl font-bold text-primary">{formatQty(quantity, unit)}</p>
              <p className="text-sm text-muted-foreground">
                {formatQty(quantity, unit)} × {formatPKR(price)}/{big} = <span className="font-semibold text-foreground">{formatPKR(total)}</span>
              </p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              {price > 0 ? 'Type the weight or the rupee amount.' : 'This product has no selling price. Set it in Inventory first.'}
            </p>
          )}
          {shortOfStock && (
            <p className="mt-2 flex items-center justify-center gap-1.5 text-sm text-destructive">
              <AlertTriangle className="h-4 w-4" /> Only {formatQty(availableStock ?? 0, unit)} in stock
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={confirm} disabled={!valid}>
            {dialogMode === 'add' ? 'Add to sale' : 'Update'} (Enter)
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
