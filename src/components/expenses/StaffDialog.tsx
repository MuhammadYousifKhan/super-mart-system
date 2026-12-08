import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useStore } from '@/contexts/useStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { parseAmount } from '@/lib/ledger';
import { todayLocal } from '@/lib/dates';
import type { Staff, StaffPayType } from '@/types/pos';

interface StaffDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The staff member to edit; leave out to add one. */
  member?: Staff | null;
}

const emptyForm = {
  name: '',
  phone: '',
  cnic: '',
  designation: '',
  payType: 'monthly' as StaffPayType,
  payRate: '',
  joiningDate: '',
  isActive: true,
  notes: '',
};

/** Add or edit a staff member and how they are paid (monthly salary or daily wage). */
export function StaffDialog({ open, onOpenChange, member }: StaffDialogProps) {
  const { addStaff, updateStaff } = useStore();
  const [form, setForm] = useState(emptyForm);

  useEffect(() => {
    if (!open) return;
    setForm(
      member
        ? {
            name: member.name,
            phone: member.phone || '',
            cnic: member.cnic || '',
            designation: member.designation || '',
            payType: member.payType,
            payRate: String(member.payRate),
            joiningDate: member.joiningDate || '',
            isActive: member.isActive,
            notes: member.notes || '',
          }
        : { ...emptyForm, joiningDate: todayLocal() }
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const save = () => {
    if (!form.name.trim()) {
      toast.error('Enter the staff member’s name');
      return;
    }
    const rate = parseAmount(form.payRate);
    if (rate === null) {
      toast.error(form.payType === 'monthly' ? 'Enter the monthly salary' : 'Enter the wage for one day');
      return;
    }
    const values = {
      name: form.name.trim(),
      phone: form.phone.trim() || undefined,
      cnic: form.cnic.trim() || undefined,
      designation: form.designation.trim() || undefined,
      payType: form.payType,
      payRate: rate,
      joiningDate: form.joiningDate || undefined,
      isActive: form.isActive,
      notes: form.notes.trim() || undefined,
    };
    const saved = member ? updateStaff(member.id, values) : addStaff(values);
    if (!saved) return;
    toast.success(member ? 'Staff member updated' : 'Staff member added');
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{member ? 'Edit Staff Member' : 'Add Staff Member'}</DialogTitle>
          <DialogDescription>Monthly staff get a salary each month; daily-wage staff are paid for the days they work.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="staff-name">Name *</Label>
              <Input id="staff-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus />
            </div>
            <div className="space-y-2">
              <Label htmlFor="staff-designation">Designation</Label>
              <Input
                id="staff-designation"
                value={form.designation}
                onChange={(e) => setForm({ ...form, designation: e.target.value })}
                placeholder="e.g., Salesman, Helper"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="staff-phone">Phone</Label>
              <Input id="staff-phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="staff-cnic">CNIC</Label>
              <Input
                id="staff-cnic"
                value={form.cnic}
                onChange={(e) => setForm({ ...form, cnic: e.target.value })}
                placeholder="xxxxx-xxxxxxx-x"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label>Paid by</Label>
            <ToggleGroup
              type="single"
              value={form.payType}
              onValueChange={(v) => v && setForm({ ...form, payType: v as StaffPayType })}
              className="grid grid-cols-2 gap-2"
            >
              <ToggleGroupItem value="monthly" className="border">
                Monthly salary
              </ToggleGroupItem>
              <ToggleGroupItem value="daily" className="border">
                Daily wage
              </ToggleGroupItem>
            </ToggleGroup>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="staff-rate">{form.payType === 'monthly' ? 'Monthly salary (Rs.) *' : 'Wage per day (Rs.) *'}</Label>
              <Input
                id="staff-rate"
                type="number"
                min="0"
                step="0.01"
                value={form.payRate}
                onChange={(e) => setForm({ ...form, payRate: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="staff-joined">Joining date</Label>
              <Input
                id="staff-joined"
                type="date"
                value={form.joiningDate}
                onChange={(e) => setForm({ ...form, joiningDate: e.target.value })}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="staff-notes">Notes</Label>
            <Input id="staff-notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </div>

          <div className="flex items-center justify-between rounded-md border p-3">
            <div>
              <p className="text-sm font-medium">Currently working</p>
              <p className="text-xs text-muted-foreground">Turn off when someone leaves; their past payments are kept.</p>
            </div>
            <Switch checked={form.isActive} onCheckedChange={(v) => setForm({ ...form, isActive: v })} />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">{member ? 'Save Changes' : 'Add Staff Member'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
