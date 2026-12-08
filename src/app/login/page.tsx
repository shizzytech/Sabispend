import AuthForm from '@/components/auth-form';
import { Suspense } from 'react';
import { createClient } from '@/lib/supabase/server';
import { getCurrentUser } from '@/lib/auth/require-user';
import { redirect } from 'next/navigation';

export default async function LoginPage() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (user) {
    const profile = await getCurrentUser();
    redirect(profile ? '/dashboard' : '/link-account');
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4">
        <Suspense fallback={<div className="text-center"><p>Loading...</p></div>}>
            <AuthForm />
        </Suspense>
    </div>
  );
}
