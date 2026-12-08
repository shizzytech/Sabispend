import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getCurrentUser } from '@/lib/auth/require-user';
import { LinkAccountForm } from '@/components/link-account-form';

export default async function LinkAccountPage() {
  const supabase = createClient();
  const {
    data: { user: authUser },
  } = await supabase.auth.getUser();

  if (!authUser) {
    redirect('/login');
  }

  const existingProfile = await getCurrentUser();
  if (existingProfile) {
    redirect('/dashboard');
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4">
      <LinkAccountForm
        email={authUser.email}
        defaultFullName={authUser.user_metadata?.full_name as string | undefined}
        defaultPhoneNumber={
          authUser.phone || (authUser.user_metadata?.phone_number as string | undefined)
        }
      />
    </div>
  );
}
