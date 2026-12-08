'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Checkbox } from '@/components/ui/checkbox';
import { AlertCircle, CheckCircle2, KeyRound, Loader2, ShieldCheck } from 'lucide-react';
import {
  redeemGuestRecoveryLink,
  requestGuestRecoveryOtp,
  verifyGuestRecoveryOtp,
} from '@/app/actions';

export function GuestRecoveryCard({
  mode = 'recover',
  defaultPhoneNumber = '',
}: {
  mode?: 'recover' | 'link';
  defaultPhoneNumber?: string;
}) {
  const router = useRouter();
  const [recoveryInput, setRecoveryInput] = React.useState('');
  const [confirmLink, setConfirmLink] = React.useState(false);
  const [phoneNumber, setPhoneNumber] = React.useState(defaultPhoneNumber);
  const [otpCode, setOtpCode] = React.useState('');
  const [otpRequestedNote, setOtpRequestedNote] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [isRedeemingLink, startRedeemTransition] = React.useTransition();
  const [isRequesting, startRequestTransition] = React.useTransition();
  const [isVerifying, startVerifyTransition] = React.useTransition();

  const handleRedeemLink = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    startRedeemTransition(async () => {
      const res = await redeemGuestRecoveryLink({
        tokenOrUrl: recoveryInput,
        confirmAccountLink: mode === 'link' ? confirmLink : false,
      });
      if (res?.error) {
        setError(res.error);
        return;
      }
      router.push(res?.redirectTo || '/dashboard?continue_as_guest=true');
      router.refresh();
    });
  };

  const handleRequestOtp = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setOtpRequestedNote(null);

    startRequestTransition(async () => {
      const res = await requestGuestRecoveryOtp({ phoneNumber });
      if (res?.error) {
        setError(res.error);
        return;
      }
      setOtpRequestedNote(
        res?.message ||
          'Verification code requested. Enter the 6-digit code sent to your registered WhatsApp/phone number.'
      );
    });
  };

  const handleVerifyOtp = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    startVerifyTransition(async () => {
      const res = await verifyGuestRecoveryOtp({ phoneNumber, otpCode });
      if (res?.error) {
        setError(res.error);
        return;
      }
      router.push(res?.redirectTo || '/dashboard?continue_as_guest=true');
      router.refresh();
    });
  };

  return (
    <div className="space-y-4 text-left">
      <div className="rounded-md border border-primary/25 bg-primary/5 p-3 text-xs text-muted-foreground flex items-start gap-2">
        <ShieldCheck className="h-4 w-4 text-primary flex-shrink-0 mt-0.5" />
        <span>
          {mode === 'link'
            ? 'Paste a saved recovery link or verify your guest phone number to attach your existing groups, contributions, debts, and payout records to this login.'
            : 'Paste the saved recovery link from your original device, or verify with your registered phone number. No duplicate account will be created.'}
        </span>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Recovery Notice</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Tabs
        defaultValue="link"
        onValueChange={() => {
          setError(null);
        }}
        className="space-y-3"
      >
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="link" className="text-xs">
            <KeyRound className="h-3.5 w-3.5 mr-1.5" />
            Route A · Recovery Link
          </TabsTrigger>
          <TabsTrigger value="phone" className="text-xs">
            Route B · Assistance
          </TabsTrigger>
        </TabsList>

        <TabsContent value="link" className="space-y-3 mt-0">
          <form onSubmit={handleRedeemLink} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor={`recovery-link-${mode}`}>Saved Recovery Link or Key</Label>
              <Input
                id={`recovery-link-${mode}`}
                type="text"
                placeholder="Paste https://.../recover/... or your saved key"
                value={recoveryInput}
                onChange={(e) => setRecoveryInput(e.target.value)}
                required
                disabled={isRedeemingLink}
              />
              <p className="text-[11px] text-muted-foreground">
                Generated from Account Recovery on your guest dashboard. Revocable anytime.
              </p>
            </div>
            {mode === 'link' && (
              <div className="flex items-start gap-2 rounded-md border bg-muted/30 p-2.5 text-xs">
                <Checkbox
                  id="confirm-link-card"
                  checked={confirmLink}
                  onCheckedChange={(v) => setConfirmLink(v === true)}
                  disabled={isRedeemingLink}
                />
                <Label htmlFor="confirm-link-card" className="font-normal leading-snug cursor-pointer">
                  I confirm attaching this guest account and its financial records to my signed-in account.
                </Label>
              </div>
            )}
            <Button
              type="submit"
              className="w-full"
              disabled={isRedeemingLink || (mode === 'link' && !confirmLink)}
            >
              {isRedeemingLink && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {mode === 'link' ? 'Verify Recovery Link & Connect' : 'Recover Existing Account'}
            </Button>
          </form>
        </TabsContent>

        <TabsContent value="phone" className="space-y-3 mt-0">
          <p className="text-[11px] text-muted-foreground rounded border bg-muted/30 p-2.5">
            <strong>Controlled Recovery Assistance:</strong> If you never generated a recovery link, request a 6-digit verification code sent strictly to your originally registered phone number. Admins and support cannot grant access by name alone.
          </p>
          {otpRequestedNote && (
            <Alert>
              <CheckCircle2 className="h-4 w-4 text-primary" />
              <AlertTitle>Verification Code Requested</AlertTitle>
              <AlertDescription className="text-xs">{otpRequestedNote}</AlertDescription>
            </Alert>
          )}

          <form onSubmit={handleRequestOtp} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor={`recovery-phone-${mode}`}>Registered Phone / WhatsApp Number</Label>
              <Input
                id={`recovery-phone-${mode}`}
                type="tel"
                placeholder="e.g. 08031234567 or +2348031234567"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                required
                disabled={isRequesting || isVerifying}
              />
              <p className="text-[11px] text-muted-foreground">
                Nigerian local (080...) and international (+234...) formats match the same account.
              </p>
            </div>
            <Button
              type="submit"
              variant={otpRequestedNote ? 'outline' : 'default'}
              className="w-full"
              disabled={isRequesting || isVerifying}
            >
              {isRequesting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {otpRequestedNote ? 'Resend 6-Digit Verification Code' : 'Send 6-Digit Verification Code'}
            </Button>
          </form>

          {otpRequestedNote && (
            <form onSubmit={handleVerifyOtp} className="space-y-3 pt-2 border-t">
              <div className="space-y-1.5">
                <Label htmlFor={`recovery-otp-${mode}`}>6-Digit Verification Code</Label>
                <Input
                  id={`recovery-otp-${mode}`}
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="Enter 6-digit code"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  required
                  disabled={isVerifying}
                />
              </div>
              <Button
                type="submit"
                className="w-full"
                disabled={isVerifying || otpCode.length !== 6}
              >
                {isVerifying && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {mode === 'link' ? 'Verify & Link Existing Account' : 'Verify & Open My Account'}
              </Button>
            </form>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
