
"use client";

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { AlertCircle, Loader2, Chrome } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

export default function AuthFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackError = searchParams.get('error');
  
  const [view, setView] = useState<'sign-in' | 'sign-up'>('sign-in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(callbackError || '');

  const supabase = createClient();

  const handleGoogleLogin = async () => {
    setLoading(true);
    setError('');
    setMessage('');
    const redirectTo = `${location.origin}/auth/callback`;
    
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: redirectTo,
      },
    });

    if (error) {
      console.error("Google Sign-In Error:", error);
      setError(error.message);
      setLoading(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setMessage('');

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${location.origin}/auth/callback`,
        data: {
          phone: phoneNumber,
        },
      },
    });

    if (error) {
      setError(error.message);
    } else if (data.user && data.user.identities?.length === 0) {
      // This is a new user signup
      setMessage('Check your email for the confirmation link!');
      setView('sign-in');
    } else {
      // This email is already registered.
      setError('This email address is already in use. Please sign in.');
    }
    setLoading(false);
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setMessage('');

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      setError(error.message);
    } else {
      router.push('/dashboard');
      return;
    }
    setLoading(false);
  };

  return (
    <div className="w-full max-w-sm space-y-6">
      <div className="text-center">
        <h1 className="text-3xl font-headline text-foreground">
          {view === 'sign-in' ? 'Welcome Back' : 'Create an Account'}
        </h1>
        <p className="text-muted-foreground mt-2">
          Sign in to create and manage groups.
        </p>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Error</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {message && (
        <Alert>
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Success</AlertTitle>
          <AlertDescription>{message}</AlertDescription>
        </Alert>
      )}

      <form onSubmit={view === 'sign-in' ? handleSignIn : handleSignUp} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input 
            id="email" 
            type="email" 
            placeholder="email@example.com" 
            value={email}
            onChange={e => setEmail(e.target.value)}
            required
            disabled={loading}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">Password</Label>
          <Input 
            id="password" 
            type="password" 
            placeholder="••••••••" 
            value={password}
            onChange={e => setPassword(e.target.value)}
            required
            minLength={6}
            disabled={loading}
          />
        </div>
        
        {view === 'sign-up' && (
          <div className="space-y-2">
            <Label htmlFor="phone">Phone Number</Label>
            <Input 
              id="phone" 
              type="tel" 
              placeholder="+234 801 234 5678" 
              value={phoneNumber}
              onChange={e => setPhoneNumber(e.target.value)}
              required
              disabled={loading}
            />
          </div>
        )}
        
        {view === 'sign-in' ? (
          <Button type="submit" disabled={loading} className="w-full">
            {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Sign In
          </Button>
        ) : (
          <Button type="submit" disabled={loading} className="w-full">
            {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Sign Up
          </Button>
        )}
      </form>
      
      <div className="relative">
        <div className="absolute inset-0 flex items-center">
          <span className="w-full border-t" />
        </div>
        <div className="relative flex justify-center text-xs uppercase">
          <span className="bg-background px-2 text-muted-foreground">
            Or continue with
          </span>
        </div>
      </div>

      <Button onClick={handleGoogleLogin} disabled={loading} className="w-full" variant="outline">
        {loading ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        ) : (
          <Chrome className="mr-2 h-4 w-4" />
        )}
        Google
      </Button>

      {view === 'sign-in' ? (
        <p className="px-8 text-center text-sm text-muted-foreground">
          No account?{' '}
          <button onClick={() => { setView('sign-up'); setError(''); setMessage(''); }} className="underline hover:text-primary disabled:cursor-not-allowed" disabled={loading}>
            Sign Up
          </button>
        </p>
      ) : (
        <p className="px-8 text-center text-sm text-muted-foreground">
          Already have an account?{' '}
          <button onClick={() => { setView('sign-in'); setError(''); setMessage(''); }} className="underline hover:text-primary disabled:cursor-not-allowed" disabled={loading}>
            Sign In
          </button>
        </p>
      )}

       <p className="px-8 text-center text-sm text-muted-foreground">
          Group members don't need an account. They can join via a simple invite link.
        </p>
    </div>
  );
}
