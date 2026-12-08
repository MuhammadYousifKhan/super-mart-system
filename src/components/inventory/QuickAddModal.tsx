import { useState } from 'react';
import { useStore } from '@/contexts/useStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { toast } from 'sonner';
import { formatQty, isValidQty, parseQty, roundQty, trimNumber } from '@/lib/quantity';

interface QuickAddModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function QuickAddModal({ open, onOpenChange }: QuickAddModalProps) {
  const { products, units, adjustProductStock } = useStore();
  const [sku, setSku] = useState('');
  const [quantity, setQuantity] = useState('');
  const [foundProduct, setFoundProduct] = useState<typeof products[0] | null>(null);
  const loose = !!foundProduct?.soldLoose;
  const unit = foundProduct ? units.find((u) => u.id === foundProduct.unitId) : undefined;
  const showQty = (q: number) => (loose ? formatQty(q, unit) : trimNumber(q));

  const handleSkuChange = (value: string) => {
    setSku(value);
    const query = value.trim().toLowerCase();
    const product = query
      ? products.find(
          (p) =>
            p.sku.toLowerCase() === query ||
            (p.barcodeEnabled && !!p.barcode && p.barcode.toLowerCase() === query)
        )
      : undefined;
    setFoundProduct(product || null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!foundProduct || !quantity) return;

    const typed = parseQty(quantity);
    const addQty = typed === null ? NaN : roundQty(typed);
    if (!isValidQty(addQty, loose)) {
      toast.error(loose ? 'Enter a quantity above zero' : 'Enter a whole number of at least 1');
      return;
    }

    // Adds to the stock as it is now, so sales made while this dialog was open are kept.
    void adjustProductStock(foundProduct.id, addQty, 'Quick add');

    toast.success(`Added ${loose ? showQty(addQty) : `${addQty} units`} to ${foundProduct.name}`);
    setSku('');
    setQuantity('');
    setFoundProduct(null);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Quick Add Stock</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="quick-sku">Scan or Enter SKU</Label>
            <Input
              id="quick-sku"
              value={sku}
              onChange={(e) => handleSkuChange(e.target.value)}
              placeholder="PROD-001"
              className="font-mono"
              autoFocus
            />
          </div>

          {foundProduct && (
            <div className="p-3 bg-muted rounded-lg">
              <p className="font-medium">{foundProduct.name}</p>
              <p className="text-sm text-muted-foreground">
                Current stock: {showQty(foundProduct.stockQuantity)}
              </p>
            </div>
          )}

          {sku && !foundProduct && (
            <p className="text-sm text-destructive">Product not found</p>
          )}

          <div className="space-y-2">
            <Label htmlFor="quick-qty">Quantity to Add{loose && unit ? ` (in ${unit.name})` : ''}</Label>
            <Input
              id="quick-qty"
              type="number"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              min={loose ? 0 : 1}
              step={loose ? 'any' : 1}
              disabled={!foundProduct}
            />
            {loose && parseQty(quantity) !== null && (parseQty(quantity) ?? 0) > 0 && (
              <p className="text-xs text-muted-foreground">= {showQty(parseQty(quantity) ?? 0)}</p>
            )}
          </div>

          <Button type="submit" className="w-full" disabled={!foundProduct || !quantity}>
            Add Stock
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
