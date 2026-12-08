import Header from '@/components/header';
import { getCurrentUser } from '@/lib/auth/require-user';
import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import { SettingsForm } from '@/components/settings-form';
import Link from 'next/link';
import { Button } from '@/components/ui/button';

type SettingsGroupRow = {
  id: string;
  name: string;
  group_members?: Array<{ count?: number | null }>;
};

export default async function SettingsPage() {
  const supabase = createClient();
  const {
    data: { user: authUser },
  } = await supabase.auth.getUser();

  if (!authUser) {
    redirect('/profile');
  }

  const user = await getCurrentUser();
  if (!user) {
    redirect('/link-account');
  }

  const { data: fullUser } = await supabase
    .from('users')
    .select('*')
    .eq('id', user.id)
    .single();

  if (!fullUser) {
    redirect('/dashboard');
  }

  const { data: groupMemberships, error } = await supabase
    .from('group_members')
    .select(`
      groups (
        id,
        name,
        group_members ( count )
      )
    `)
    .eq('user_id', fullUser.id);

  if (error) {
    console.error("Error fetching user groups for settings:", error);
  }

  const userGroups = groupMemberships
    ?.map(gm => {
        // We expect groups to be an object, not an array here.
        const groupData = gm.groups as unknown as SettingsGroupRow | null;
        if (groupData && !Array.isArray(groupData)) {
            const memberCount = Number(groupData.group_members?.[0]?.count || 0);
            return {
                id: groupData.id,
                name: groupData.name,
                member_count: memberCount
            };
        }
        return null;
    })
    .filter(Boolean) as { id: string; name: string; member_count: number }[] || [];


  return (
    <div className="flex min-h-screen w-full flex-col">
      <Header />
      <main className="flex min-h-[calc(100vh-4rem)] flex-1 flex-col gap-4 bg-background p-4 md:gap-8 md:p-10">
        <div className="container mx-auto max-w-2xl">
          <div className="mb-8">
              <Button asChild variant="link" className="p-0 text-muted-foreground mb-2">
                <Link href="/dashboard">
                  &larr; Back to Dashboard
                </Link>
              </Button>
            <h1 className="font-headline text-3xl md:text-4xl">Settings</h1>
            <p className="text-muted-foreground">Manage your account and app preferences.</p>
          </div>
          <SettingsForm
            authUser={authUser}
            userGroups={userGroups}
            userId={fullUser.id}
            initialDisplayName={fullUser.display_name}
            initialPhoneNumber={fullUser.phone_number}
            initialShareHistory={(fullUser as { share_contribution_history?: boolean | null }).share_contribution_history ?? true}
          />
        </div>
      </main>
    </div>
  );
}
