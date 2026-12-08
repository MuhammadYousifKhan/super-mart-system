import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Edit, Plus, Trash2 } from 'lucide-react';
import { useStore } from '@/contexts/useStore';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { SearchInput } from '@/components/common/SearchInput';
import { matchesSearch } from '@/lib/search';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { formatPKR } from '@/pages/Analytics';
import { round2 } from '@/lib/quantity';
import type { ExpenseCategory } from '@/types/pos';

/** Categories tab: add as many expense types as the shop needs; rename, describe or delete them. */
export function CategoriesPanel() {
  const { expenseCategories, expenses, deleteExpenseCategory } = useStore();
  const [search, setSearch] = useState('');
  const [dialog, setDialog] = useState<{ category?: ExpenseCategory } | null>(null);
  const [deleting, setDeleting] = useState<ExpenseCategory | null>(null);
  const [moveTo, setMoveTo] = useState('');

  const usage = useMemo(() => {
    const map = new Map<string, { count: number; total: number }>();
    for (const e of expenses) {
      const u = map.get(e.categoryId) || { count: 0, total: 0 };
      u.count += 1;
      u.total += e.amount;
      map.set(e.categoryId, u);
    }
    return map;
  }, [expenses]);

  const shown = expenseCategories
    .filter((c) => matchesSearch(search, c.name, c.description))
    .sort((a, b) => a.name.localeCompare(b.name));

  const deletingCount = deleting ? usage.get(deleting.id)?.count || 0 : 0;
  const moveOptions = expenseCategories
    .filter((c) => c.id !== deleting?.id)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((c) => ({ value: c.id, label: c.name }));

  const confirmDelete = () => {
    if (!deleting) return;
    if (deletingCount > 0 && !moveTo) {
      toast.error('Choose where the expenses in this category go');
      return;
    }
    if (deleteExpenseCategory(deleting.id, moveTo || undefined)) {
      toast.success(`Category "${deleting.name}" deleted`);
      setDeleting(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search categories..."
          className="w-full sm:w-72"
          resultCount={{ shown: shown.length, total: expenseCategories.length }}
        />
        <Button className="ml-auto" onClick={() => setDialog({})}>
          <Plus className="mr-1.5 h-4 w-4" />
          Add Category
        </Button>
      </div>

      <div className="overflow-x-auto rounded-md border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Description</TableHead>
              <TableHead className="text-right">Expenses</TableHead>
              <TableHead className="text-right">Total spent (all time)</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="py-10 text-center text-muted-foreground">
                  {expenseCategories.length === 0 ? 'No categories yet.' : 'No category matches this search.'}
                </TableCell>
              </TableRow>
            ) : (
              shown.map((c) => {
                const u = usage.get(c.id);
                return (
                  <TableRow key={c.id}>
                    <TableCell className="font-medium">
                      {c.name}
                      {c.isSystem && (
                        <Badge variant="outline" className="ml-2 text-[10px]" title="Built in: can be renamed but not deleted">
                          Built in
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground">{c.description || '-'}</TableCell>
                    <TableCell className="text-right">{u?.count || 0}</TableCell>
                    <TableCell className="text-right whitespace-nowrap">{formatPKR(round2(u?.total || 0))}</TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <Button variant="ghost" size="icon" title="Edit" onClick={() => setDialog({ category: c })}>
                        <Edit className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={c.isSystem}
                        title={c.isSystem ? 'Built-in category: can be renamed but not deleted' : 'Delete'}
                        onClick={() => {
                          setMoveTo('');
                          setDeleting(c);
                        }}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      <CategoryDialog open={!!dialog} onOpenChange={(open) => !open && setDialog(null)} category={dialog?.category} />

      <AlertDialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete category "{deleting?.name}"?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3">
                {deletingCount > 0 ? (
                  <>
                    <p>
                      {deletingCount} expense{deletingCount === 1 ? ' is' : 's are'} in this category. Choose where{' '}
                      {deletingCount === 1 ? 'it goes' : 'they go'}:
                    </p>
                    <SearchableSelect
                      value={moveTo}
                      onChange={setMoveTo}
                      options={moveOptions}
                      placeholder="Move expenses to..."
                      searchPlaceholder="Search categories..."
                    />
                  </>
                ) : (
                  <p>No expenses use this category.</p>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                // Stays open when a target category is still needed.
                e.preventDefault();
                confirmDelete();
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function CategoryDialog({
  open,
  onOpenChange,
  category,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  category?: ExpenseCategory;
}) {
  const { addExpenseCategory, updateExpenseCategory } = useStore();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  useEffect(() => {
    if (!open) return;
    setName(category?.name || '');
    setDescription(category?.description || '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const save = () => {
    if (!name.trim()) {
      toast.error('Enter a category name');
      return;
    }
    const values = { name: name.trim(), description: description.trim() || undefined };
    const saved = category ? updateExpenseCategory(category.id, values) : addExpenseCategory(values);
    if (!saved) return;
    toast.success(category ? 'Category updated' : 'Category added');
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{category ? 'Edit Category' : 'Add Category'}</DialogTitle>
          <DialogDescription>A type of expense, e.g. Rent, Electricity, Generator fuel, Packaging.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="category-name">Name *</Label>
            <Input id="category-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoFocus />
          </div>
          <div className="space-y-2">
            <Label htmlFor="category-description">Description</Label>
            <Input
              id="category-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={200}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">{category ? 'Save Changes' : 'Add Category'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
