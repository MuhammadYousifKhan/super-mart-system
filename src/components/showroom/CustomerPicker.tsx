import { useMemo, useState } from 'react';
import { Check, ChevronsUpDown, Plus, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/contexts/useAuth';
import { useShowroom } from '@/contexts/useShowroom';
import { WALK_IN_CUSTOMER_ID } from '@/data/defaults';
import { cmpName, formatCnic, rs } from '@/lib/showroom/format';
import { cn } from '@/lib/utils';
import type { Customer } from '@/types/showroom';
import { AttachmentsPanel } from './AttachmentsPanel';
import { Field, NumberInput } from './common';

/** Add or edit a customer: name, father name, phone, CNIC, address, CNIC photos. */
export function CustomerFormDialog({
  open,
  onOpenChange,
  customer,
  onSaved,
  initialName,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  customer?: Customer;
  onSaved?: (c: Customer) => void;
  initialName?: string;
}) {
  const { saveCustomer } = useShowroom();
  const { can } = useAuth();
  const [form, setForm] = useState<Partial<Customer>>({});
  const [saved, setSaved] = useState<Customer | null>(null);
  const [busy, setBusy] = useState(false);

  // Reset when opened.
  const [lastOpen, setLastOpen] = useState(false);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) {
      setForm(customer ? { ...customer } : { name: initialName || '', openingBalance: 0 });
      setSaved(null);
    }
  }

  const set = (patch: Partial<Customer>) => setForm((f) => ({ ...f, ...patch }));

  const submit = async () => {
    if (!form.phone?.trim() && !customer) {
      toast.error('Enter the phone number.');
      return;
    }
    setBusy(true);
    try {
      const c = await saveCustomer(form);
      toast.success(customer ? 'Customer updated' : 'Customer added');
      onSaved?.(c);
      if (customer) onOpenChange(false);
      else setSaved(c);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const target = saved || customer;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{customer ? 'Edit customer' : saved ? 'Customer added' : 'New customer'}</DialogTitle>
          <DialogDescription>
            {saved ? 'Add the CNIC photos now, or later from the customer page.' : 'Name, phone and CNIC are printed on the invoice.'}
          </DialogDescription>
        </DialogHeader>
        {!saved && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Full name" required>
              <Input value={form.name || ''} onChange={(e) => set({ name: e.target.value })} autoFocus />
            </Field>
            <Field label="Father name">
              <Input value={form.fatherName || ''} onChange={(e) => set({ fatherName: e.target.value })} />
            </Field>
            <Field label="Phone" required>
              <Input value={form.phone || ''} onChange={(e) => set({ phone: e.target.value })} placeholder="03XX-XXXXXXX" inputMode="tel" />
            </Field>
            <Field label="CNIC">
              <Input value={form.cnic || ''} onChange={(e) => set({ cnic: formatCnic(e.target.value) })} placeholder="35202-1234567-1" inputMode="numeric" />
            </Field>
            <Field label="Address" className="sm:col-span-2">
              <Textarea value={form.address || ''} onChange={(e) => set({ address: e.target.value })} rows={2} />
            </Field>
            {(!customer || can.editMasterData) && (
              <Field label="Opening balance (owed at go-live)">
                <NumberInput value={form.openingBalance ?? 0} onChange={(n) => set({ openingBalance: n })} />
              </Field>
            )}
            <Field label="Notes" className={cn(!customer || can.editMasterData ? '' : 'sm:col-span-2')}>
              <Input value={form.notes || ''} onChange={(e) => set({ notes: e.target.value })} />
            </Field>
            {customer && (
              <label className="flex items-center gap-2 text-sm sm:col-span-2">
                <Checkbox checked={form.isActive !== false} onCheckedChange={(v) => set({ isActive: !!v })} />
                Active
              </label>
            )}
          </div>
        )}
        {target && (
          <AttachmentsPanel ownerType="customer" ownerId={target.id} kinds={['cnic_front', 'cnic_back', 'document']} title="CNIC photos and documents" />
        )}
        <DialogFooter>
          {saved ? (
            <Button onClick={() => onOpenChange(false)}>Done</Button>
          ) : (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button onClick={() => void submit()} disabled={busy}>
                {customer ? 'Save' : 'Add customer'}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Search customers by name, phone or CNIC, or add a new one. */
export function CustomerPicker({
  value,
  onChange,
  allowWalkIn,
  className,
}: {
  value: string;
  onChange: (id: string) => void;
  allowWalkIn?: boolean;
  className?: string;
}) {
  const { data, derived } = useShowroom();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const customers = useMemo(
    () => data.customers.filter((c) => !c.isDeleted && c.isActive !== false && c.id !== WALK_IN_CUSTOMER_ID).sort((a, b) => cmpName(a.name, b.name)),
    [data.customers]
  );
  const selected = value === WALK_IN_CUSTOMER_ID ? { name: 'Walk-in customer', phone: '' } : derived.customerById.get(value);

  const q = query.trim().toLowerCase();
  const matches = (q
    ? customers.filter((c) => c.name.toLowerCase().includes(q) || c.phone?.replace(/\D/g, '').includes(q.replace(/\D/g, '') || '~') || c.cnic?.includes(q))
    : customers
  ).slice(0, 50);

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="outline" role="combobox" className={cn('w-full justify-between font-normal', className)}>
            <span className="flex min-w-0 items-center gap-2 truncate">
              <UserRound className="h-4 w-4 shrink-0 text-muted-foreground" />
              {selected ? (
                <span className="truncate">
                  {selected.name}
                  {selected.phone && <span className="text-muted-foreground"> · {selected.phone}</span>}
                </span>
              ) : (
                <span className="text-muted-foreground">Search customer by name, phone or CNIC</span>
              )}
            </span>
            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[--radix-popover-trigger-width] min-w-[320px] p-0" align="start">
          <Command shouldFilter={false}>
            <CommandInput placeholder="Name, phone or CNIC..." value={query} onValueChange={setQuery} />
            <CommandList>
              <CommandEmpty>No customer found.</CommandEmpty>
              <CommandGroup>
                <CommandItem
                  value="__add__"
                  onSelect={() => {
                    setOpen(false);
                    setAdding(true);
                  }}
                  className="text-primary"
                >
                  <Plus className="mr-2 h-4 w-4" /> Add new customer{query ? `: "${query}"` : ''}
                </CommandItem>
                {allowWalkIn && (
                  <CommandItem
                    value={WALK_IN_CUSTOMER_ID}
                    onSelect={() => {
                      onChange(WALK_IN_CUSTOMER_ID);
                      setOpen(false);
                    }}
                  >
                    <Check className={cn('mr-2 h-4 w-4', value === WALK_IN_CUSTOMER_ID ? 'opacity-100' : 'opacity-0')} />
                    Walk-in customer (parts only)
                  </CommandItem>
                )}
                {matches.map((c) => {
                  const bal = derived.customerBalance.get(c.id) || 0;
                  return (
                    <CommandItem
                      key={c.id}
                      value={c.id}
                      onSelect={() => {
                        onChange(c.id);
                        setOpen(false);
                      }}
                    >
                      <Check className={cn('mr-2 h-4 w-4', value === c.id ? 'opacity-100' : 'opacity-0')} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">{c.name}</div>
                        <div className="truncate text-xs text-muted-foreground">
                          {[c.phone, c.cnic].filter(Boolean).join(' · ')}
                        </div>
                      </div>
                      {Math.abs(bal) > 0.5 && (
                        <span className={cn('ml-2 text-xs tabular-nums', bal > 0 ? 'text-destructive' : 'text-success')}>
                          {bal > 0 ? `owes ${rs(bal)}` : `credit ${rs(-bal)}`}
                        </span>
                      )}
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      <CustomerFormDialog
        open={adding}
        onOpenChange={setAdding}
        initialName={query}
        onSaved={(c) => {
          onChange(c.id);
          setQuery('');
        }}
      />
    </>
  );
}
