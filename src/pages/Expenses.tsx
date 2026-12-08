import { useState } from 'react';
import { Wallet } from 'lucide-react';
import { useAuth } from '@/contexts/useAuth';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ExpensesList } from '@/components/expenses/ExpensesList';
import { SalariesPanel } from '@/components/expenses/SalariesPanel';
import { StaffPanel } from '@/components/expenses/StaffPanel';
import { CategoriesPanel } from '@/components/expenses/CategoriesPanel';

/**
 * Shop expenses, expense categories, staff and their pay. Everyone can add day-to-day expenses
 * (and sees the ones they added); staff, salaries and categories are for admins.
 */
export default function Expenses() {
  const { isAdmin } = useAuth();
  const [tab, setTab] = useState('expenses');

  return (
    <div className="p-4 sm:p-6 space-y-6 overflow-y-auto h-full">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Wallet className="w-6 h-6 text-primary" />
          Expenses
        </h1>
        <p className="text-sm text-muted-foreground">
          {isAdmin ? 'Shop expenses, staff salaries and daily wages' : 'Record money spent from the shop'}
        </p>
      </div>

      {isAdmin ? (
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="expenses">Expenses</TabsTrigger>
            <TabsTrigger value="salaries">Salaries &amp; Wages</TabsTrigger>
            <TabsTrigger value="staff">Staff</TabsTrigger>
            <TabsTrigger value="categories">Categories</TabsTrigger>
          </TabsList>
          <TabsContent value="expenses" className="mt-4">
            <ExpensesList />
          </TabsContent>
          <TabsContent value="salaries" className="mt-4">
            <SalariesPanel />
          </TabsContent>
          <TabsContent value="staff" className="mt-4">
            <StaffPanel />
          </TabsContent>
          <TabsContent value="categories" className="mt-4">
            <CategoriesPanel />
          </TabsContent>
        </Tabs>
      ) : (
        <ExpensesList />
      )}
    </div>
  );
}
