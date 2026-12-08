import { useStore } from '@/contexts/useStore';
import { CartItem } from '@/types/pos';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Minus, Plus, X, Percent, DollarSign, Scale, Pencil } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { useEffect, useState } from 'react';
import { Label } from '@/components/ui/label';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { formatPKR } from '@/pages/Analytics';
import { toast } from 'sonner';
import { LooseQtyDialog } from './LooseQtyDialog';
import { CustomItemDialog } from './CustomItemDialog';
import { formatQty, isValidQty, lineGross, parseQty, roundQty, trimNumber, unitKind, unitShort } from '@/lib/quantity';

interface CartItemRowProps {
  item: CartItem;
}

export function CartItemRow({ item }: CartItemRowProps) {
  const { units, products, settings, updateCartItem, removeFromCart, calculateItemDiscount } = useStore();
  const [discountOpen, setDiscountOpen] = useState(false);
  const [tempDiscount, setTempDiscount] = useState(item.discountAmount.toString());
  const [tempType, setTempType] = useState<'fixed' | 'percentage'>(item.discountType);
  const [weightOpen, setWeightOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);

  const isCustom = !!item.isCustom;
  const isLoose = !isCustom && !!item.product.soldLoose;
  const unit = isCustom ? undefined : units.find((u) => u.id === item.product.unitId);
  const unitName = unit?.name || '';
  const itemTotal = lineGross(item.product.sellingPrice, item.quantity);
  const discount = calculateItemDiscount(item);
  const finalTotal = itemTotal - discount;
  // A kilo/litre product steps by a quarter; anything else by one.
  const step = isLoose && ['kg', 'litre'].includes(unitKind(unit)) ? 0.25 : 1;
  const liveStock = products.find((p) => p.id === item.product.id)?.stockQuantity ?? item.product.stockQuantity;

  // The typed quantity, kept as text so "0." or "1.2" can be typed on the way to a number.
  const [qtyText, setQtyText] = useState(trimNumber(item.quantity, 3));
  useEffect(() => setQtyText(trimNumber(item.quantity, 3)), [item.quantity]);

  const handleQuantityChange = (delta: number) => {
    const newQty = roundQty(item.quantity + delta);
    if (newQty <= 0) {
      removeFromCart(item.product.id);
    } else {
      updateCartItem(item.product.id, { quantity: newQty });
    }
  };

  const commitTypedQty = () => {
    const val = parseQty(qtyText);
    if (val !== null && isValidQty(roundQty(val), isLoose || isCustom)) {
      updateCartItem(item.product.id, { quantity: roundQty(val) });
    } else {
      if (qtyText.trim()) toast.error(isLoose || isCustom ? 'Enter a quantity above 0' : 'Enter a whole number of at least 1');
      setQtyText(trimNumber(item.quantity, 3));
    }
  };

  const handleApplyDiscount = () => {
    const amount = parseFloat(tempDiscount) || 0;
    updateCartItem(item.product.id, {
      discountAmount: amount,
      discountType: tempType,
    });
    setDiscountOpen(false);
  };

  const priceLabel = isLoose
    ? `@ ${formatPKR(item.product.sellingPrice)}/${unitShort(unit) || 'unit'}`
    : `@ ${formatPKR(item.product.sellingPrice)} each`;

  return (
    <div className="px-4 py-3">
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0">
          {isCustom ? (
            <button
              type="button"
              className="flex max-w-full items-center gap-1.5 text-left"
              onClick={() => setCustomOpen(true)}
              title="Change this item"
            >
              <span className="font-medium text-sm truncate">{item.product.name}</span>
              <Pencil className="h-3 w-3 shrink-0 text-muted-foreground" />
            </button>
          ) : (
            <p className="font-medium text-sm truncate">{item.product.name}</p>
          )}
          {isCustom ? (
            <Badge variant="outline" className="mt-0.5 h-5 border-warning/50 bg-warning/10 px-1.5 text-[10px] text-warning">
              Not in system
            </Badge>
          ) : (
            <p className="text-xs text-muted-foreground font-mono">
              {item.product.sku}
            </p>
          )}
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6 text-muted-foreground hover:text-destructive"
          onClick={() => removeFromCart(item.product.id)}
        >
          <X className="w-4 h-4" />
        </Button>
      </div>

      <div className="flex items-center justify-between mt-2">
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8"
            onClick={() => handleQuantityChange(-step)}
          >
            <Minus className="w-3 h-3" />
          </Button>
          {isLoose ? (
            <Button
              variant="outline"
              className="h-8 min-w-[5rem] gap-1 px-2 text-sm font-semibold"
              onClick={() => setWeightOpen(true)}
              title="Change the weight or buy by amount"
            >
              <Scale className="h-3.5 w-3.5 text-primary" />
              {formatQty(item.quantity, unit)}
            </Button>
          ) : (
            <Input
              value={qtyText}
              inputMode={isCustom ? 'decimal' : 'numeric'}
              onChange={(e) => setQtyText(e.target.value)}
              onBlur={commitTypedQty}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              }}
              className="w-14 h-8 text-center text-sm px-1"
            />
          )}
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8"
            onClick={() => handleQuantityChange(step)}
          >
            <Plus className="w-3 h-3" />
          </Button>
          {!isLoose && unitName && <span className="text-xs text-muted-foreground ml-1">{unitName}</span>}
        </div>

        <div className="text-right">
          <p className="font-medium">
            {formatPKR(finalTotal)}
          </p>
          {discount > 0 && (
            <p className="text-xs text-success line-through opacity-70">
              {formatPKR(itemTotal)}
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 mt-2">
        <span className="text-xs text-muted-foreground">
          {priceLabel}
        </span>

        <Popover open={discountOpen} onOpenChange={setDiscountOpen}>
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className={cn(
                'h-6 text-xs ml-auto',
                discount > 0 && 'text-success'
              )}
            >
              {discount > 0 ? `-${formatPKR(discount)}` : 'Add Discount'}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-56" align="end">
            <div className="space-y-3">
              <div>
                <Label className="text-xs">Discount Type</Label>
                <ToggleGroup
                  type="single"
                  value={tempType}
                  onValueChange={(v) => v && setTempType(v as 'fixed' | 'percentage')}
                  className="mt-1"
                >
                  <ToggleGroupItem value="fixed" size="sm" className="flex-1">
                    <DollarSign className="w-3 h-3 mr-1" />
                    Fixed
                  </ToggleGroupItem>
                  <ToggleGroupItem value="percentage" size="sm" className="flex-1">
                    <Percent className="w-3 h-3 mr-1" />
                    Percent
                  </ToggleGroupItem>
                </ToggleGroup>
              </div>
              <div>
                <Label className="text-xs">
                  Amount{tempType === 'fixed' && (isLoose ? ` per ${unitShort(unit) || 'unit'}` : ' per item')}
                </Label>
                <Input
                  type="number"
                  value={tempDiscount}
                  onChange={(e) => setTempDiscount(e.target.value)}
                  min="0"
                  step="0.01"
                  className="mt-1"
                />
              </div>
              <Button size="sm" className="w-full" onClick={handleApplyDiscount}>
                Apply
              </Button>
            </div>
          </PopoverContent>
        </Popover>
      </div>

      {isLoose && (
        <LooseQtyDialog
          product={weightOpen ? item.product : null}
          unit={unit}
          mode="set"
          currentQuantity={item.quantity}
          availableStock={settings.allowNegativeStock ? null : liveStock}
          onOpenChange={(open) => !open && setWeightOpen(false)}
          onConfirm={(quantity) => {
            updateCartItem(item.product.id, { quantity });
            setWeightOpen(false);
          }}
        />
      )}

      {isCustom && (
        <CustomItemDialog
          open={customOpen}
          onOpenChange={setCustomOpen}
          initial={{
            description: item.product.name,
            price: item.product.sellingPrice,
            quantity: item.quantity,
            cost: item.product.costPrice,
          }}
          onConfirm={(values) => {
            updateCartItem(item.product.id, {
              quantity: roundQty(values.quantity),
              product: {
                ...item.product,
                name: values.description,
                sellingPrice: values.price,
                costPrice: values.cost ?? values.price,
              },
            });
            setCustomOpen(false);
          }}
        />
      )}
    </div>
  );
}
