import { todayLocal } from '@/lib/dates';
import { useMemo, useState } from 'react';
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
import { formatPKR } from '@/pages/Analytics';
import { Plus, Trash2 } from 'lucide-react';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { formatQty, isValidQty, lineGross, round2, roundQty } from '@/lib/quantity';

interface ReceiveSupplierStockModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ReceiveSupplierStockModal({
  open,
  onOpenChange,
}: ReceiveSupplierStockModalProps) {
  const { products, units, suppliers, receiveSupplierStockBatch } = useStore();
  const unitOf = (unitId: string) => units.find((u) => u.id === unitId);
  const productOptions = useMemo(
    () =>
      products.map((p) => ({
        value: p.id,
        label: `${p.sku} - ${p.name}`,
        hint: p.soldLoose ? `Loose, per ${unitOf(p.unitId)?.name || 'unit'}` : undefined,
        keywords: p.barcode,
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [products, units]
  );

  const [selectedSupplierId, setSelectedSupplierId] = useState('');
  const [scanInput, setScanInput] = useState('');
  const [items, setItems] = useState<Array<{ productId: string; quantity: string; unitCost: string; expiryDate: string }>>([]);
  const [paidAmount, setPaidAmount] = useState('0');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(todayLocal());
  const [note, setNote] = useState('');

  const selectedSupplier = useMemo(
    () => suppliers.find((s) => s.id === selectedSupplierId),
    [suppliers, selectedSupplierId]
  );

  const purchaseAmount = items.reduce((total, item) => {
    const qty = Number(item.quantity || 0);
    const unitCost = Number(item.unitCost || 0);
    if (!Number.isFinite(qty) || !Number.isFinite(unitCost)) return total;
    // Rounded per line to the paisa, the same way the purchase is saved.
    return round2(total + lineGross(unitCost, qty));
  }, 0);

  const parsedPaid = Number(paidAmount || 0);
  const supplierBalanceAfter = selectedSupplier
    ? Number((selectedSupplier.balance + purchaseAmount - parsedPaid).toFixed(2))
    : 0;

  const resetForm = () => {
    setSelectedSupplierId('');
    setScanInput('');
    setItems([]);
    setPaidAmount('0');
    setInvoiceNumber('');
    setPurchaseDate(todayLocal());
    setNote('');
  };

  const addItemByProductId = (productId: string) => {
    const product = products.find((p) => p.id === productId);
    if (!product) {
      toast.error('Product not found');
      return;
    }

    setItems((prev) => {
      const existingIndex = prev.findIndex((item) => item.productId === product.id);
      if (existingIndex >= 0) {
        const next = [...prev];
        const currentQty = Number(next[existingIndex].quantity || 0);
        next[existingIndex] = {
          ...next[existingIndex],
          quantity: String(currentQty + 1),
        };
        return next;
      }

      return [
        ...prev,
        {
          productId: product.id,
          quantity: '1',
          unitCost: String(product.costPrice),
          expiryDate: product.expiryDate || '',
        },
      ];
    });
  };

  const handleScanAdd = () => {
    const query = scanInput.trim().toLowerCase();
    if (!query) return;

    const matchedProduct =
      products.find((p) => p.sku.toLowerCase() === query) ||
      products.find((p) => p.barcode && p.barcode.toLowerCase() === query);

    if (!matchedProduct) {
      toast.error('No product matched this SKU/barcode');
      return;
    }

    addItemByProductId(matchedProduct.id);
    setScanInput('');
  };

  const updateItem = (index: number, key: 'productId' | 'quantity' | 'unitCost' | 'expiryDate', value: string) => {
    setItems((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], [key]: value };
      if (key === 'productId') {
        const product = products.find((p) => p.id === value);
        if (product) {
          next[index].unitCost = String(product.costPrice);
          next[index].expiryDate = product.expiryDate || '';
        }
      }
      return next;
    });
  };

  const addEmptyRow = () => {
    setItems((prev) => [...prev, { productId: '', quantity: '1', unitCost: '', expiryDate: '' }]);
  };

  const removeRow = (index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!selectedSupplier) {
      toast.error('Please select a supplier');
      return;
    }
    if (items.length === 0) {
      toast.error('Please add at least one item');
      return;
    }

    const normalizedItems: Array<{ productId: string; quantity: number; unitCost: number; expiryDate?: string }> = [];

    for (const item of items) {
      const product = products.find((p) => p.id === item.productId);
      if (!product) {
        toast.error('Please select a valid product for each row');
        return;
      }

      const qty = roundQty(Number(item.quantity || 0));
      const unitCost =
        item.unitCost.trim() === '' ? product.costPrice : Number(item.unitCost || 0);

      // Loose goods arrive in any amount (25.5 kg); packed goods in whole units.
      if (!isValidQty(qty, !!product.soldLoose)) {
        toast.error(
          product.soldLoose
            ? `Enter a quantity above 0 for ${product.name}`
            : `${product.name}: quantity must be a whole number of at least 1`
        );
        return;
      }

      if (!Number.isFinite(unitCost) || unitCost < 0) {
        toast.error('Each row must have a valid non-negative unit cost');
        return;
      }

      normalizedItems.push({
        productId: product.id,
        quantity: qty,
        unitCost,
        expiryDate: item.expiryDate.trim() || undefined,
      });
    }

    if (!Number.isFinite(parsedPaid) || parsedPaid < 0) {
      toast.error('Paid amount must be a valid non-negative number');
      return;
    }

    if (parsedPaid > purchaseAmount) {
      toast.error('Paid amount cannot be greater than total purchase amount');
      return;
    }

    // On a refusal the store shows why and the form stays filled in.
    const saved = receiveSupplierStockBatch({
      supplierId: selectedSupplier.id,
      items: normalizedItems,
      paidAmount: parsedPaid,
      purchaseDate,
      invoiceNumber: invoiceNumber.trim() || undefined,
      note: note.trim() || undefined,
    });
    if (!saved) return;

    resetForm();
    onOpenChange(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          resetForm();
        }
        onOpenChange(nextOpen);
      }}
    >
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Receive Supplier Stock</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="supplier-stock-scan">Scan SKU/Barcode</Label>
            <div className="flex gap-2">
              <Input
                id="supplier-stock-scan"
                value={scanInput}
                onChange={(e) => setScanInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleScanAdd();
                  }
                }}
                placeholder="Scan and press Enter"
                className="font-mono"
              />
              <Button type="button" variant="outline" onClick={handleScanAdd}>
                Add
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Re-scan the same item to increase quantity automatically.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="supplier-stock-supplier">Supplier</Label>
            <SearchableSelect
              id="supplier-stock-supplier"
              value={selectedSupplierId}
              onChange={setSelectedSupplierId}
              placeholder="Select supplier"
              searchPlaceholder="Supplier name or phone..."
              emptyText="No supplier found"
              options={suppliers.map((s) => ({ value: s.id, label: s.name, hint: s.phone || undefined }))}
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Items</Label>
              <Button type="button" variant="outline" size="sm" onClick={addEmptyRow}>
                <Plus className="w-4 h-4 mr-1" />
                Add Row
              </Button>
            </div>

            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {items.length === 0 ? (
                <p className="text-sm text-muted-foreground border rounded-md p-3">
                  No items added yet. Scan SKU/barcode or add a row manually.
                </p>
              ) : (
                items.map((item, index) => {
                  const rowProduct = products.find((p) => p.id === item.productId);
                  const loose = !!rowProduct?.soldLoose;
                  const rowUnit = rowProduct ? unitOf(rowProduct.unitId) : undefined;
                  const typedQty = Number(item.quantity || 0);
                  return (
                  <div key={`${item.productId}-${index}`} className="grid grid-cols-12 gap-2 items-end border rounded-md p-2">
                    <div className="col-span-4 space-y-1">
                      <Label className="text-xs">Product</Label>
                      <SearchableSelect
                        value={item.productId}
                        onChange={(v) => updateItem(index, 'productId', v)}
                        placeholder="Select product"
                        searchPlaceholder="Name, SKU or barcode..."
                        emptyText="No product found"
                        className="h-9"
                        options={productOptions}
                      />
                    </div>
                    <div className="col-span-2 space-y-1">
                      <Label className="text-xs" title={loose && rowUnit ? `In ${rowUnit.name}` : undefined}>
                        Qty{loose && rowUnit ? ` (${rowUnit.name})` : ''}
                      </Label>
                      <Input
                        type="number"
                        min={loose ? 0 : 1}
                        step={loose ? 'any' : 1}
                        value={item.quantity}
                        onChange={(e) => updateItem(index, 'quantity', e.target.value)}
                        title={loose && typedQty > 0 ? formatQty(typedQty, rowUnit) : undefined}
                      />
                    </div>
                    <div className="col-span-2 space-y-1">
                      <Label className="text-xs">Cost</Label>
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        value={item.unitCost}
                        onChange={(e) => updateItem(index, 'unitCost', e.target.value)}
                      />
                    </div>
                    <div className="col-span-3 space-y-1">
                      <Label className="text-xs">Expiry</Label>
                      <Input
                        type="date"
                        value={item.expiryDate}
                        onChange={(e) => updateItem(index, 'expiryDate', e.target.value)}
                      />
                    </div>
                    <div className="col-span-1 flex justify-end">
                      <Button type="button" variant="ghost" size="icon" onClick={() => removeRow(index)}>
                        <Trash2 className="w-4 h-4 text-destructive" />
                      </Button>
                    </div>
                  </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Amount Paid Now</Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={paidAmount}
                onChange={(e) => setPaidAmount(e.target.value)}
                placeholder="0.00"
              />
            </div>
            <div className="space-y-2">
              <Label>Purchase Date</Label>
              <Input
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Invoice Number</Label>
              <Input
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                placeholder="Leave blank to auto-generate"
              />
            </div>
            <div className="space-y-2">
              <Label>Note (optional)</Label>
              <Input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Batch info"
              />
            </div>
          </div>

          <div className="rounded-md border bg-muted/40 p-3 text-sm space-y-1">
            <p>
              Total purchase amount: <span className="font-medium">{formatPKR(purchaseAmount)}</span>
            </p>
            {selectedSupplier && (
              <p>
                Supplier balance after this entry:{' '}
                <span className="font-medium">{formatPKR(supplierBalanceAfter)}</span>
              </p>
            )}
          </div>

          <Button
            type="submit"
            className="w-full"
            disabled={products.length === 0 || suppliers.length === 0}
          >
            Save Stock Intake
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
