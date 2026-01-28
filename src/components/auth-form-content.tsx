
"use client";

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { AlertCircle, Loader2, Chrome } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

export default function AuthFormContent() {
  const searchParams = useSearchParams();
  const authError = searchParams.get('error');
  const [loading, setLoading] = useState(false);
  const supabase = createClient();

  const handleGoogleLogin = async () => {
    setLoading(true);
    const redirectTo = `${location.origin}/auth/callback`;
    console.log(`Redirecting to: ${redirectTo}`);
    
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: redirectTo,
      },
    });

    if (error) {
      // This part might not be reached if redirect happens, but it's good for immediate client-side errors
      console.error("Google Sign-In Error:", error);
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-sm space-y-6">
      <div className="text-center">
        <h1 className="text-3xl font-headline text-foreground">
          Welcome, Group Owner
        </h1>
        <p className="text-muted-foreground mt-2">
          Sign in to create and manage groups.
        </p>
      </div>

      {authError && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Authentication Error</AlertTitle>
          <AlertDescription>{authError}</AlertDescription>
        </Alert>
      )}

      <div className="space-y-4">
        <Button onClick={handleGoogleLogin} disabled={loading} className="w-full" variant="outline">
          {loading ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Chrome className="mr-2 h-4 w-4" />
          )}
          {loading ? 'Redirecting...' : 'Continue with Google'}
        </Button>
      </div>
       <p className="px-8 text-center text-sm text-muted-foreground">
          Group members don't need an account. They can join via a simple invite link.
        </p>
    </div>
  );
}
