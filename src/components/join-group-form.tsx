"use client";

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AlertCircle, CheckCircle2, KeyRound, Loader2, Lock, ShieldCheck } from 'lucide-react';
import { joinGroup, requestGuestRecoveryOtp } from '@/app/actions';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from './ui/card';

type GroupInfo = {
  id: string;
  name: string;
  creatorName: string;
  memberCount: number;
  token: string;
};

export function JoinGroupForm({ group }: { group: GroupInfo }) {
  const [phoneNumber, setPhoneNumber] = useState('');
  const [needsVerification, setNeedsVerification] = useState(false);
  const [verificationBanner, setVerificationBanner] = useState<string | null>(null);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [recoveryTokenOrUrl, setRecoveryTokenOrUrl] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSentNote, setOtpSentNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [requestingOtp, setRequestingOtp] = useState(false);
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phoneNumber) {
      setError('Please enter your phone number.');
      return;
    }
    setLoading(true);
    setError(null);
    setNeedsSignIn(false);

    try {
      const result = await joinGroup({
        phoneNumber,
        token: group.token,
      });

      if (result.requiresVerification) {
        setNeedsVerification(true);
        setVerificationBanner(
          result.message ||
            'An existing SabiSpend account was found for this phone number. Verify ownership before joining.'
        );
        if (result.error) setError(result.error);
      } else if (result.requiresSignIn) {
        setNeedsSignIn(true);
        setError(result.error || 'Please sign in first.');
      } else if (result.error) {
        setError(result.error);
      } else {
        router.push(
          result.alreadyMember
            ? `/groups/${group.id}`
            : `/groups/${group.id}?new_member=true`
        );
      }
    } catch {
      setError("We couldn't connect right now. Check your internet and try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteWithRecoveryLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const result = await joinGroup({
        phoneNumber,
        token: group.token,
        recoveryTokenOrUrl,
      });
      if (result.error) {
        setError(result.error);
      } else {
        router.push(`/groups/${group.id}`);
      }
    } catch {
      setError("We couldn't connect right now. Check your internet and try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleRequestOtp = async () => {
    setRequestingOtp(true);
    setError(null);
    setOtpSentNote(null);
    try {
      const res = await requestGuestRecoveryOtp({ phoneNumber });
      if (res?.error) {
        setError(res.error);
      } else {
        setOtpSentNote(
          res?.message ||
            'Verification code requested. Enter the 6-digit code sent to your registered WhatsApp/phone.'
        );
      }
    } catch {
      setError('Could not request verification code.');
    } finally {
      setRequestingOtp(false);
    }
  };

  const handleCompleteWithOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const result = await joinGroup({
        phoneNumber,
        token: group.token,
        otpCode,
      });
      if (result.error) {
        setError(result.error);
      } else {
        router.push(`/groups/${group.id}`);
      }
    } catch {
      setError("We couldn't connect right now. Check your internet and try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-sm space-y-6">
      <div className="text-center">
        <h1 className="text-3xl font-headline text-foreground">
          You’re invited to join
        </h1>
        <p className="text-2xl text-muted-foreground font-semibold">
          “{group.name}”
        </p>
      </div>

      <Card className="text-left">
        <CardHeader>
          <CardTitle>{group.name}</CardTitle>
          <CardDescription>Created by {group.creatorName}</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">{group.memberCount} members</p>
        </CardContent>
      </Card>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Verification Notice</AlertTitle>
          <AlertDescription className="space-y-2">
            <p>{error}</p>
            {needsSignIn && (
              <Button asChild size="sm" variant="outline" className="mt-1 w-full bg-background">
                <Link href="/login">Sign In to Continue</Link>
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}

      {needsVerification ? (
        <div className="space-y-4 rounded-lg border bg-card p-4 text-left">
          <div className="flex items-start gap-2 text-xs text-muted-foreground">
            <ShieldCheck className="h-4 w-4 text-primary flex-shrink-0 mt-0.5" />
            <span>{verificationBanner}</span>
          </div>

          <Tabs defaultValue="link" className="space-y-3">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="link" className="text-xs">
                <KeyRound className="h-3.5 w-3.5 mr-1.5" />
                Recovery Link
              </TabsTrigger>
              <TabsTrigger value="otp" className="text-xs">
                Verification Code
              </TabsTrigger>
            </TabsList>

            <TabsContent value="link" className="space-y-3 mt-0">
              <form onSubmit={handleCompleteWithRecoveryLink} className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="join-recovery-link">Saved Recovery Link or Key</Label>
                  <Input
                    id="join-recovery-link"
                    placeholder="Paste https://.../recover/... or saved key"
                    value={recoveryTokenOrUrl}
                    onChange={(e) => setRecoveryTokenOrUrl(e.target.value)}
                    required
                    disabled={loading}
                  />
                </div>
                <Button type="submit" className="w-full" disabled={loading}>
                  {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Verify Account &amp; Join Group
                </Button>
              </form>
            </TabsContent>

            <TabsContent value="otp" className="space-y-3 mt-0">
              {otpSentNote && (
                <Alert>
                  <CheckCircle2 className="h-4 w-4 text-primary" />
                  <AlertDescription className="text-xs">{otpSentNote}</AlertDescription>
                </Alert>
              )}
              <Button
                type="button"
                variant="outline"
                className="w-full"
                disabled={requestingOtp || loading}
                onClick={handleRequestOtp}
              >
                {requestingOtp && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {otpSentNote ? 'Resend 6-Digit Verification Code' : 'Send 6-Digit Verification Code'}
              </Button>
              {otpSentNote && (
                <form onSubmit={handleCompleteWithOtp} className="space-y-3 pt-2 border-t">
                  <div className="space-y-1.5">
                    <Label htmlFor="join-otp-code">6-Digit Verification Code</Label>
                    <Input
                      id="join-otp-code"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="Enter 6-digit code"
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      required
                      disabled={loading}
                    />
                  </div>
                  <Button
                    type="submit"
                    className="w-full"
                    disabled={loading || otpCode.length !== 6}
                  >
                    {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Verify Code &amp; Join Group
                  </Button>
                </form>
              )}
            </TabsContent>
          </Tabs>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="w-full text-xs text-muted-foreground"
            onClick={() => {
              setNeedsVerification(false);
              setError(null);
              setOtpCode('');
              setRecoveryTokenOrUrl('');
              setOtpSentNote(null);
            }}
          >
            Use a different phone number
          </Button>
        </div>
      ) : (
        <>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="phone">Enter your phone number to join</Label>
              <Input
                id="phone"
                type="tel"
                placeholder="0800 000 0000"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                required
              />
              <p className="text-xs text-muted-foreground flex items-center gap-2">
                <Lock className="h-3 w-3" />
                <span>Your number is only used to identify you in the group.</span>
              </p>
            </div>
            <Button type="submit" className="w-full" size="lg" disabled={loading}>
              {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : 'Accept & Join Group'}
            </Button>
          </form>
          <p className="text-center text-xs text-muted-foreground">
            New members join with no password required. Existing members on a new device will be asked to verify their account.
          </p>
        </>
      )}
    </div>
  );
}
