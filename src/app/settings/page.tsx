import Header from '@/components/header';
import { requireAuthUser } from '@/lib/auth/require-user';
import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import { SettingsForm } from '@/components/settings-form';
import Link from 'next/link';
import { Button } from '@/components/ui/button';

export default async function SettingsPage() {
  const authUser = await requireAuthUser();
  const supabase = createClient();

  const { data: user } = await supabase
    .from('users')
    .select('*')
    .eq('auth_id', authUser.id)
    .single();
  
  if (!user) {
    // This can happen if the user hasn't visited the dashboard yet to create their user profile.
    // Redirecting ensures the profile exists before managing settings.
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
    .eq('user_id', user.id);

  if (error) {
    console.error("Error fetching user groups for settings:", error);
  }

  const userGroups = groupMemberships
    ?.map(gm => {
        // We expect groups to be an object, not an array here.
        if (gm.groups && !Array.isArray(gm.groups)) {
            const groupData = gm.groups;
            // The count is nested inside an array returned by the aggregate function
            const memberCount = (groupData.group_members[0] as any)?.count || 0;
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
            userId={user.id}
            initialDisplayName={user.display_name}
            initialPhoneNumber={user.phone_number}
            initialShareHistory={(user as { share_contribution_history?: boolean | null }).share_contribution_history ?? true}
          />
        </div>
      </main>
    </div>
  );
}
