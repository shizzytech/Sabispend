"use client";

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { AlertCircle } from 'lucide-react';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';

export default function AuthForm() {
  const [phoneNumber, setPhoneNumber] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const handleSendOtp = async () => {
    // Basic validation
    if (!phoneNumber.startsWith('+234') || phoneNumber.length < 14) {
      setError('Please enter a valid Nigerian phone number starting with +234, e.g., +234 801 234 5678.');
      return;
    }
    setLoading(true);
    setError(null);
    // Mock sending OTP
    console.log(`Sending OTP to ${phoneNumber}`);
    setTimeout(() => {
      setOtpSent(true);
      setLoading(false);
    }, 1000);
  };

  const handleVerifyOtp = async () => {
    setLoading(true);
    setError(null);
    // Mock verifying OTP
    console.log(`Verifying OTP ${otp}`);
    setTimeout(() => {
      // On successful verification, redirect
      router.push('/dashboard');
    }, 1000);
  };

  return (
    <div className="w-full max-w-sm space-y-6">
      <div className="text-center">
        <h1 className="text-3xl font-headline text-foreground">
          {otpSent ? 'Enter OTP' : 'Welcome to SabiSpend'}
        </h1>
        <p className="text-muted-foreground mt-2">
          {otpSent
            ? `We've sent a code to ${phoneNumber}`
            : 'Enter your phone number to get started.'}
        </p>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Error</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {!otpSent ? (
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="phone">Phone Number</Label>
            <Input
              id="phone"
              type="tel"
              placeholder="+234 801 234 5678"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              required
            />
          </div>
          <Button onClick={handleSendOtp} disabled={loading} className="w-full">
            {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {loading ? 'Sending...' : 'Send OTP'}
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="otp">One-Time Password</Label>
            <Input
              id="otp"
              type="text"
              inputMode='numeric'
              placeholder="123456"
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
              required
            />
          </div>
          <Button onClick={handleVerifyOtp} disabled={loading} className="w-full">
             {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {loading ? 'Verifying...' : 'Continue'}
          </Button>
            <p className="text-center text-sm text-muted-foreground">
                Didn't receive a code?{' '}
                <button onClick={handleSendOtp} disabled={loading} className="font-medium text-primary hover:underline disabled:text-muted-foreground disabled:no-underline">
                    Resend
                </button>
            </p>
        </div>
      )}

      <div className="relative">
        <div className="absolute inset-0 flex items-center">
          <span className="w-full border-t" />
        </div>
        <div className="relative flex justify-center text-xs uppercase">
          <span className="bg-background px-2 text-muted-foreground">Or</span>
        </div>
      </div>
      
      <Button variant="outline" className="w-full" asChild>
        <Link href="/dashboard">Continue without signup</Link>
      </Button>
      
    </div>
  );
}
