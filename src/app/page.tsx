import { Button } from '@/components/ui/button';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getCurrentUser } from '@/lib/auth/require-user';

export default async function WelcomePage() {
  const supabase = createClient();
  const { data: { user: authUser } } = await supabase.auth.getUser();

  if (authUser) {
    redirect('/dashboard');
  }

  const guestUser = await getCurrentUser();
  if (guestUser) {
    redirect('/dashboard?continue_as_guest=true');
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4">
      <main className="flex flex-1 flex-col items-center justify-center space-y-6 text-center">
        <h1 className="text-6xl font-headline text-foreground">SabiSpend</h1>
        <p className="text-xl text-muted-foreground">
          Shared expenses, clearly tracked.
        </p>
        <div className="flex flex-col space-y-4 w-full max-w-xs pt-8">
          <Button asChild size="lg">
            <Link href="/login">Get Started</Link>
          </Button>
        </div>
      </main>
    </div>
  );
}
