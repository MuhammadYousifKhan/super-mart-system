import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useShowroom } from '@/contexts/useShowroom';
import { Field, NumberInput } from '@/components/showroom/common';
import type { Supplier } from '@/types/showroom';

/** Quick "add supplier" from the stock-in screen. */
export function SupplierQuickDialog({ open, onOpenChange, onSaved }: { open: boolean; onOpenChange: (o: boolean) => void; onSaved: (s: Supplier) => void }) {
  const { saveSupplier } = useShowroom();
  const [form, setForm] = useState<Partial<Supplier>>({});
  const [busy, setBusy] = useState(false);
  const [lastOpen, setLastOpen] = useState(false);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) setForm({ name: '', phone: '', openingBalance: 0 });
  }
  const set = (patch: Partial<Supplier>) => setForm((f) => ({ ...f, ...patch }));

  const submit = async () => {
    setBusy(true);
    try {
      const s = await saveSupplier(form);
      toast.success('Supplier added');
      onSaved(s);
      onOpenChange(false);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>New supplier</DialogTitle>
          <DialogDescription>More details can be added later on the Suppliers page.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" required>
            <Input value={form.name || ''} onChange={(e) => set({ name: e.target.value })} autoFocus />
          </Field>
          <Field label="Company">
            <Input value={form.company || ''} onChange={(e) => set({ company: e.target.value })} />
          </Field>
          <Field label="Phone">
            <Input value={form.phone || ''} onChange={(e) => set({ phone: e.target.value })} />
          </Field>
          <Field label="NTN">
            <Input value={form.ntn || ''} onChange={(e) => set({ ntn: e.target.value })} />
          </Field>
          <Field label="Address" className="sm:col-span-2">
            <Input value={form.address || ''} onChange={(e) => set({ address: e.target.value })} />
          </Field>
          <Field label="Opening balance (we owe them at go-live)">
            <NumberInput value={form.openingBalance ?? 0} onChange={(n) => set({ openingBalance: n })} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={busy}>
            Add supplier
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
