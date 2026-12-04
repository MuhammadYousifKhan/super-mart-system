import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Settings as SettingsIcon } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/contexts/useAuth';
import { Page, PageHeader } from '@/components/showroom/common';
import { ListsTab, PrintingTab, SalesDefaultsTab, StoreTab } from '@/components/showroom/settings/StoreTabs';
import { AccountsTab, BranchesTab, UsersTab } from '@/components/showroom/settings/OrgTabs';
import { DataTab, MessagingTab, MyAccountTab } from '@/components/showroom/settings/SystemTabs';

const ADMIN_TABS = [
  { id: 'store', label: 'Store', el: <StoreTab /> },
  { id: 'printing', label: 'Printing', el: <PrintingTab /> },
  { id: 'lists', label: 'Lists', el: <ListsTab /> },
  { id: 'sales', label: 'Sales & installments', el: <SalesDefaultsTab /> },
  { id: 'accounts', label: 'Accounts', el: <AccountsTab /> },
  { id: 'branches', label: 'Branches', el: <BranchesTab /> },
  { id: 'users', label: 'Users', el: <UsersTab /> },
  { id: 'messaging', label: 'WhatsApp / SMS', el: <MessagingTab /> },
  { id: 'data', label: 'Data & sync', el: <DataTab /> },
];

export default function Settings() {
  const { can } = useAuth();
  const admin = can.manageSettings;
  const tabs = admin ? [...ADMIN_TABS, { id: 'account', label: 'My account', el: <MyAccountTab /> }] : [{ id: 'account', label: 'My account', el: <MyAccountTab /> }];
  const [params] = useSearchParams();
  const wanted = params.get('tab');
  const [tab, setTab] = useState(wanted && tabs.some((t) => t.id === wanted) ? wanted : admin ? 'store' : 'account');
  // The user menu links to ?tab=account while Settings is already open.
  useEffect(() => {
    if (wanted && tabs.some((t) => t.id === wanted)) setTab(wanted);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted]);

  return (
    <Page>
      <PageHeader
        title="Settings"
        subtitle={admin ? undefined : 'Your name and password'}
        icon={<SettingsIcon className="h-5 w-5" />}
      />
      <Tabs value={tab} onValueChange={setTab}>
        {tabs.length > 1 && (
          <div className="mb-4 overflow-x-auto">
            <TabsList className="h-auto w-max flex-wrap justify-start">
              {tabs.map((t) => (
                <TabsTrigger key={t.id} value={t.id}>
                  {t.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
        )}
        {tabs.map((t) => (
          <TabsContent key={t.id} value={t.id} className="mt-0">
            {t.el}
          </TabsContent>
        ))}
      </Tabs>
    </Page>
  );
}
