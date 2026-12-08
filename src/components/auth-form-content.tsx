
"use client";

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { AlertCircle, Loader2, Chrome, Mail, Smartphone } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { GuestRecoveryCard } from '@/components/guest-recovery-card';

export default function AuthFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackError = searchParams.get('error');
  const initialMode = searchParams.get('mode');
  
  const [view, setView] = useState<'sign-in' | 'create-profile-options' | 'create-profile-email' | 'guest-recovery'>(
    initialMode === 'recover' ? 'guest-recovery' : 'sign-in'
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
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
          full_name: fullName,
          phone_number: phoneNumber.trim() || undefined,
        },
      },
    });

    if (error) {
      setError(error.message);
    } else {
      // This branch is reached for both new signups and for existing,
      // unconfirmed users. In both cases, Supabase sends a confirmation email.
      setMessage('Check your email for the confirmation link!');
      setView('sign-in');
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

  const signInView = (
    <>
      <form onSubmit={handleSignIn} className="space-y-4">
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
        <Button type="submit" disabled={loading} className="w-full">
          {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Sign In
        </Button>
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
        {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Chrome className="mr-2 h-4 w-4" />}
        Continue with Google
      </Button>
    </>
  );

  const createProfileOptionsView = (
     <div className="space-y-4">
        <div className="relative">
            <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-background px-2 text-muted-foreground">
                    Create account in one tap
                </span>
            </div>
        </div>
        <Button onClick={handleGoogleLogin} disabled={loading} className="w-full" variant="outline">
            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Chrome className="mr-2 h-4 w-4" />}
            Continue with Google
        </Button>
        <Button onClick={() => setView('create-profile-email')} disabled={loading} className="w-full" variant="outline">
            <Mail className="mr-2 h-4 w-4" />
            Continue with Email
        </Button>
        <p className="text-center text-xs text-muted-foreground pt-2">
            No OTP. No phone charges.<br/>Just quick access.
        </p>
    </div>
  );
  
  const createProfileEmailView = (
    <form onSubmit={handleSignUp} className="space-y-4">
       <div className="space-y-2">
        <Label htmlFor="full-name">Full Name</Label>
        <Input 
          id="full-name" 
          type="text" 
          placeholder="e.g. Bisi Adebayo" 
          value={fullName}
          onChange={e => setFullName(e.target.value)}
          required
          disabled={loading}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="phone-number">WhatsApp / Phone Number</Label>
        <Input 
          id="phone-number" 
          type="tel" 
          placeholder="e.g. +2348012345678 or 08012345678" 
          value={phoneNumber}
          onChange={e => setPhoneNumber(e.target.value)}
          disabled={loading}
        />
        <p className="text-xs text-muted-foreground">
          Used for sending &amp; receiving direct WhatsApp reminders. If skipped, you can add it later in Settings.
        </p>
      </div>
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
      <Button type="submit" disabled={loading} className="w-full">
        {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        Create Profile
      </Button>
    </form>
  );

  return (
    <div className="w-full max-w-sm space-y-6">
      <div className="text-center">
        <h1 className="text-3xl font-headline text-foreground">
          {view === 'sign-in'
            ? 'Welcome Back'
            : view === 'guest-recovery'
            ? 'Recover Existing Account'
            : 'Create Your Profile'}
        </h1>
        <p className="text-muted-foreground mt-2">
          {view === 'guest-recovery'
            ? 'Re-authenticate your existing guest profile on this device.'
            : 'Sign in to create and manage groups.'}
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

      {view === 'sign-in' && signInView}
      {view === 'create-profile-options' && createProfileOptionsView}
      {view === 'create-profile-email' && createProfileEmailView}
      {view === 'guest-recovery' && <GuestRecoveryCard mode="recover" />}

      {view === 'sign-in' ? (
        <div className="space-y-2">
          <Button
            type="button"
            variant="secondary"
            className="w-full"
            disabled={loading}
            onClick={() => {
              setView('guest-recovery');
              setError('');
              setMessage('');
            }}
          >
            <Smartphone className="mr-2 h-4 w-4" />
            Recover Existing Account (Link or Phone)
          </Button>
          <p className="px-8 text-center text-sm text-muted-foreground">
            Don't have a profile?{' '}
            <button onClick={() => { setView('create-profile-options'); setError(''); setMessage(''); }} className="underline hover:text-primary disabled:cursor-not-allowed" disabled={loading}>
              Create one
            </button>
          </p>
        </div>
      ) : (
        <p className="px-8 text-center text-sm text-muted-foreground">
          Already have a profile?{' '}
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
