import { useEffect, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PackagePlus } from 'lucide-react';
import { formatPKR } from '@/pages/Analytics';
import { isValidQty, lineGross, parseQty, trimNumber } from '@/lib/quantity';
import { parseAmount } from '@/lib/ledger';

export interface CustomItemValues {
  description: string;
  /** Price of one unit. */
  price: number;
  quantity: number;
  /** What one unit cost the shop; blank counts it at no profit. */
  cost?: number;
}

interface CustomItemDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Filled in when changing an item already on the sale. */
  initial?: CustomItemValues | null;
  onConfirm: (values: CustomItemValues) => void;
}

/**
 * An item the shop sells that is not in the product list yet: the cashier types what it is and
 * its price, and it goes on the bill (and its total) like any other line. No stock is touched.
 */
export function CustomItemDialog({ open, onOpenChange, initial, onConfirm }: CustomItemDialogProps) {
  const [description, setDescription] = useState('');
  const [priceText, setPriceText] = useState('');
  const [qtyText, setQtyText] = useState('1');
  const [costText, setCostText] = useState('');
  const [tried, setTried] = useState(false);
  const descriptionRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setDescription(initial?.description ?? '');
    setPriceText(initial ? String(initial.price) : '');
    setQtyText(initial ? trimNumber(initial.quantity, 3) : '1');
    setCostText(initial?.cost !== undefined && initial.cost !== initial.price ? String(initial.cost) : '');
    setTried(false);
    window.setTimeout(() => descriptionRef.current?.focus(), 50);
    // Filled in each time the dialog opens (not on every render, which would undo typing).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const price = parseAmount(priceText);
  const quantity = parseQty(qtyText);
  const qtyOk = quantity !== null && isValidQty(quantity, true);
  const costOk = costText.trim() === '' || parseAmount(costText) !== null || Number(costText) === 0;
  const cost = costText.trim() === '' ? undefined : Number(costText);
  const valid = description.trim().length > 0 && price !== null && qtyOk && costOk;

  const submit = () => {
    setTried(true);
    if (!valid || price === null || quantity === null) return;
    onConfirm({ description: description.trim(), price, quantity, cost });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="space-y-4"
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <PackagePlus className="h-5 w-5 text-primary" />
              {initial ? 'Change item not in system' : 'Add item not in system'}
            </DialogTitle>
            <DialogDescription>
              For something the customer is buying that isn't in the product list. It is added to the bill total; stock is not
              changed.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-1">
            <Label htmlFor="custom-description">
              Description <span className="text-destructive">*</span>
            </Label>
            <Input
              id="custom-description"
              ref={descriptionRef}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Mobile card, loose eggs, carry bag"
              maxLength={120}
            />
            {tried && !description.trim() && <p className="text-xs text-destructive">Write what the item is</p>}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="custom-price">
                Price (each) <span className="text-destructive">*</span>
              </Label>
              <Input
                id="custom-price"
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={priceText}
                onChange={(e) => setPriceText(e.target.value)}
                placeholder="Rs"
              />
              {tried && price === null && <p className="text-xs text-destructive">Enter a price above 0</p>}
            </div>
            <div className="space-y-1">
              <Label htmlFor="custom-qty">Quantity</Label>
              <Input
                id="custom-qty"
                inputMode="decimal"
                value={qtyText}
                onChange={(e) => setQtyText(e.target.value)}
              />
              {tried && !qtyOk && <p className="text-xs text-destructive">Enter a quantity above 0</p>}
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor="custom-cost">Cost to the shop (each, optional)</Label>
            <Input
              id="custom-cost"
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              value={costText}
              onChange={(e) => setCostText(e.target.value)}
              placeholder="Leave blank if unknown"
            />
            <p className="text-xs text-muted-foreground">
              Used for profit reports. Left blank, the item counts at no profit.
            </p>
            {tried && !costOk && <p className="text-xs text-destructive">Enter a valid cost or leave it blank</p>}
          </div>

          {price !== null && qtyOk && quantity !== null && (
            <div className="rounded-lg border bg-muted/30 p-3 text-center text-sm">
              {trimNumber(quantity, 3)} × {formatPKR(price)} ={' '}
              <span className="text-lg font-bold text-primary">{formatPKR(lineGross(price, quantity))}</span>
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">{initial ? 'Save' : 'Add to sale'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
