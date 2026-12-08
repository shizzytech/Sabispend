'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  Bell,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  GripVertical,
  Handshake,
  History,
  Landmark,
  Loader2,
  Lock,
  MessageCircle,
  Phone,
  Play,
  Plus,
  RotateCcw,
  Save,
  Scale,
  Send,
  ShieldCheck,
  Shuffle,
  UserCheck,
  UserCog,
  UserPlus,
  X,
} from 'lucide-react';
import {
  accessActiveRoundPayoutAccount,
  dispatchMemberPayoutOtp,
  recordDefaultResolution,
  requestPayoutChangeOtp,
  revealOwnPayoutAccount,
  setActiveCyclePayoutAccount,
  applyCommitmentDepositToDefault,
  changeActiveRotationalOrder,
  closeRotationalCycle,
  confirmRotationalSlot,
  grantContributionGraceExtension,
  nominateRotationalGuarantor,
  payoutRotationalRound,
  recordCommitmentDeposit,
  recordRotationalContribution,
  recordRotationalDefault,
  refundCommitmentDeposits,
  registerPayoutAccount,
  replaceRotationalMember,
  requestMemberSponsor,
  respondToMemberSponsor,
  reviewRotationalPaymentClaim,
  saveRotationalOrder,
  startRotationalCycle,
  submitRotationalPaymentClaim,
  updateDefaultResolution,
  updateEarlySlotPolicy,
  verifyGuarantorManually,
} from '@/app/actions';
import {
  computeRoundDates,
  getDurationLabel,
  getFrequencyLabel,
  getFrequencyNoun,
  type RotationalFrequency,
} from '@/lib/rotational/schedule';
import {
  EARLY_SLOT_POLICY_OPTIONS,
  evaluateEarlySlotEligibility,
  getEarlySlotPolicyInfo,
  normalizeEarlySlotCutoff,
  type EarlySlotPolicy,
} from '@/lib/rotational/early-eligibility';
import {
  buildResolutionTimeline,
  deriveDefaultStage,
  getDefaultPolicyDescription,
  isStrictPayoutBlocked,
  SIX_DEFAULT_STAGES,
  type DefaultRecordStatus,
  type DefaultRoundPolicy,
} from '@/lib/rotational/default-stages';
import { useToast } from '@/hooks/use-toast';
import { buildWhatsAppUrl } from '@/lib/phone';
import type { MemberReliabilityRecord } from '@/lib/rotational/reliability';
import GentleReminderForm from '@/components/gentle-reminder-form';

export type RotationalMember = {
  id: string;
  display_name: string | null;
  avatar_url: string | null;
  phone_number?: string | null;
};

export type RotationalCycle = {
  id: string;
  group_id: string;
  description?: string | null;
  contribution_amount: number;
  commitment_deposit_amount?: number | null;
  protection_level?: 'trusted' | 'family_association' | 'enhanced' | null;
  require_guarantor?: boolean | null;
  grace_period_days?: number | null;
  contact_window_days?: number | null;
  late_fee_amount?: number | null;
  default_round_policy?: DefaultRoundPolicy | null;
  history_visibility?: 'consented_summary' | 'cycle_only' | 'hidden' | null;
  early_slot_policy?: EarlySlotPolicy | null;
  early_slot_cutoff?: number | null;
  frequency: RotationalFrequency;
  custom_interval_days?: number | null;
  start_date: string;
  target_members?: number | null;
  deadline_day?: number | null;
  payout_day?: number | null;
  payout_offset_days?: number | null;
  require_full_collection?: boolean | null;
  current_round: number;
  total_rounds: number | null;
  status: 'draft' | 'active' | 'completed';
};

export type RotationalSlot = {
  id: string;
  user_id: string;
  slot_order: number;
  has_collected: boolean;
  collected_at: string | null;
  confirmed?: boolean | null;
  confirmed_at?: string | null;
  deposit_expected?: number | null;
  deposit_paid?: number | null;
  deposit_applied?: number | null;
  deposit_refunded?: number | null;
  deposit_status?:
    | 'not_required'
    | 'pending'
    | 'submitted'
    | 'held'
    | 'partially_applied'
    | 'applied_to_default'
    | 'refunded'
    | null;
  deposit_reference?: string | null;
  deposit_refunded_at?: string | null;
  agreement_version?: string | null;
  guarantor_name?: string | null;
  guarantor_contact?: string | null;
  guarantor_status?: 'none' | 'pending_confirmation' | 'confirmed' | 'declined' | null;
  guarantor_terms_accepted?: boolean | null;
  guarantor_confirmed_at?: string | null;
  guarantor_token?: string | null;
  sponsor_user_id?: string | null;
  sponsor_status?: 'none' | 'requested' | 'confirmed' | 'declined' | null;
  sponsor_confirmed_at?: string | null;
};

export type RotationalRound = {
  id: string;
  round_number: number;
  recipient_user_id: string;
  contribution_deadline?: string | null;
  due_date: string;
  expected_total: number;
  payout_status: 'collecting' | 'ready_for_payout' | 'paid_out';
  paid_out_amount?: number | null;
  paid_out_at: string | null;
  payout_reference: string | null;
  payout_proof_url?: string | null;
};

export type RotationalContribution = {
  id: string;
  round_id: string;
  user_id: string;
  amount_due: number;
  amount_paid: number;
  status:
    | 'pending'
    | 'payment_submitted'
    | 'verification_pending'
    | 'confirmed'
    | 'partially_paid'
    | 'overdue'
    | 'paid';
  paid_at: string | null;
  payment_method: string | null;
  reference: string | null;
  extended_deadline?: string | null;
};

export type RotationalPaymentClaim = {
  id: string;
  contribution_id: string;
  round_id: string;
  user_id: string;
  amount: number;
  payment_method: string;
  payment_date: string;
  reference: string | null;
  status: 'verification_pending' | 'confirmed' | 'rejected';
  rejection_reason: string | null;
  created_at: string;
};

export type RotationalOrderChange = {
  id: string;
  changed_by: string | null;
  reason: string;
  created_at: string;
};

export type RotationalDefaultRecord = {
  id: string;
  round_id: string;
  contribution_id: string;
  user_id: string;
  amount_owed: number;
  late_fee_applied?: number | null;
  grace_deadline: string | null;
  status: DefaultRecordStatus;
  notes: string | null;
  created_at: string;
  resolved_at: string | null;
};

export type MemberPayoutAccount = {
  id?: string;
  user_id: string;
  bank_name: string;
  account_number: string;
  account_name: string;
  account_type?: string | null;
  verification_status?: 'Pending' | 'Verified' | 'Unverified';
  is_active?: boolean;
  created_at?: string | null;
  updated_at?: string | null;
  is_masked?: boolean;
};

export type DefaultResolutionRecord = {
  id: string;
  default_id: string;
  resolution_type: 'Recovery' | 'Reserve' | 'Replacement' | 'Extension';
  amount_resolved: number;
  approved_by: string | null;
  resolution_date: string;
  notes: string | null;
  created_at?: string | null;
};

export type StandardPayoutAccessLog = {
  id: string;
  payout_account_id: string;
  accessed_by: string;
  cycle_id: string;
  round_id: string;
  accessed_at: string;
  access_reason: string;
};

export type PendingPayoutOtpRequest = {
  id: string;
  user_id: string;
  group_id: string | null;
  purpose?: string;
  delivery_channel: string;
  status: string;
  created_at: string;
  expires_at: string;
};

export type PayoutAccountAccessLog = {
  id: string;
  cycle_id: string;
  round_id: string;
  round_number: number;
  group_id: string;
  account_owner_user_id: string;
  accessed_by_user_id: string;
  accessor_role: 'admin' | 'member' | 'owner';
  accessed_at: string;
  revoked_at: string | null;
};

export type MemberCommitmentDeclaration = {
  id?: string;
  cycle_id: string;
  user_id: string;
  agreed_amount: number;
  collection_position: number;
  agreement_version: string;
  accepted_at: string;
};

function maskAccountNumber(accountNumber: string): string {
  const clean = (accountNumber || '').trim();
  if (clean.length <= 4) return clean;
  return `${'*'.repeat(Math.max(4, clean.length - 4))}${clean.slice(-4)}`;
}

function RegisterPayoutAccountDialog({
  groupId,
  cycleId,
  existingAccount,
  hasAnySavedAccounts,
  addNew = false,
  registeredPhoneNumber,
  compact = false,
}: {
  groupId: string;
  cycleId?: string;
  existingAccount?: MemberPayoutAccount | null;
  hasAnySavedAccounts?: boolean;
  addNew?: boolean;
  registeredPhoneNumber?: string | null;
  compact?: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = React.useState(false);
  const [isPending, startTransition] = React.useTransition();
  const [isRevealingOwn, startRevealOwnTransition] = React.useTransition();
  const [isRequestingOtp, startRequestOtpTransition] = React.useTransition();

  const requiresAdditionalVerification = Boolean(hasAnySavedAccounts || existingAccount);
  const editingAccount = addNew ? null : existingAccount;

  const [revealedOwn, setRevealedOwn] = React.useState<MemberPayoutAccount | null>(null);
  const [bankName, setBankName] = React.useState(editingAccount?.bank_name || '');
  const [accountNumber, setAccountNumber] = React.useState('');
  const [accountName, setAccountName] = React.useState(editingAccount?.account_name || '');
  const [accountType, setAccountType] = React.useState(editingAccount?.account_type || 'Savings');

  const [verificationPhone, setVerificationPhone] = React.useState('');
  const [currentAccountLast4, setCurrentAccountLast4] = React.useState('');
  const [otpCode, setOtpCode] = React.useState('');
  const [otpRequestedNote, setOtpRequestedNote] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (open) {
      setRevealedOwn(null);
      setBankName(editingAccount?.bank_name || '');
      // Do not prefill a masked string as an account number when editing an existing account.
      setAccountNumber(
        editingAccount && !editingAccount.is_masked && !editingAccount.account_number.includes('*')
          ? editingAccount.account_number
          : ''
      );
      setAccountName(editingAccount?.account_name || '');
      setAccountType(editingAccount?.account_type || 'Savings');
      setVerificationPhone('');
      setCurrentAccountLast4('');
      setOtpCode('');
      setOtpRequestedNote(null);
    }
  }, [open, editingAccount]);

  const handleRevealOwn = () => {
    startRevealOwnTransition(async () => {
      const res = await revealOwnPayoutAccount({
        groupId,
        accountId: editingAccount?.id,
        verificationPhone: verificationPhone || undefined,
        currentAccountLast4: currentAccountLast4 || undefined,
        otpCode: otpCode || undefined,
      });
      if (res?.error || !res?.account) {
        toast({
          variant: 'destructive',
          title: res?.requiresAdditionalAuth
            ? 'Additional Verification Required'
            : 'Could not reveal account details',
          description: res?.error || 'Unable to load your saved details.',
        });
        return;
      }
      setRevealedOwn(res.account);
    });
  };

  const handleRequestOtp = () => {
    startRequestOtpTransition(async () => {
      const res = await requestPayoutChangeOtp({
        groupId,
        verificationPhone: verificationPhone || undefined,
        currentAccountLast4,
      });
      if ('error' in res && res.error) {
        toast({
          variant: 'destructive',
          title: 'Verification request blocked',
          description: res.error,
        });
        return;
      }
      const otpMsg = 'message' in res ? res.message : undefined;
      setOtpRequestedNote(
        otpMsg ||
          'One-time verification code requested. Enter the 6-digit code once received.'
      );
      toast({
        title: 'Verification Code Requested',
        description: otpMsg || 'Enter the 6-digit code to unlock saving your updated bank details.',
      });
      router.refresh();
    });
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await registerPayoutAccount({
        groupId,
        cycleId,
        accountId: editingAccount?.id,
        addNew,
        setAsActive: true,
        bankName,
        accountNumber,
        accountName,
        accountType: accountType || undefined,
        ...(requiresAdditionalVerification
          ? {
              verificationPhone: verificationPhone || undefined,
              currentAccountLast4,
              otpCode,
            }
          : {}),
      });
      if (res?.error) {
        toast({
          variant: 'destructive',
          title: 'Could not save bank details',
          description: res.error,
        });
        return;
      }
      toast({
        title: addNew
          ? 'Additional Payout Account Saved'
          : existingAccount
          ? 'Payout Account Updated'
          : 'Payout Account Registered',
        description:
          res?.message ||
          'Your payout account has been encrypted and registered successfully.',
      });
      setOpen(false);
      router.refresh();
    });
  };

  const phoneHint = registeredPhoneNumber
    ? `ending in ${registeredPhoneNumber.slice(-4)}`
    : null;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant={existingAccount && !addNew ? 'outline' : 'default'}
          size="sm"
          className={compact ? 'h-7 px-2 text-xs' : ''}
        >
          {addNew ? <Plus className="h-3.5 w-3.5 mr-1.5" /> : <Landmark className="h-3.5 w-3.5 mr-1.5" />}
          {addNew
            ? 'Add Saved Account'
            : existingAccount
            ? 'View / Update Payout Account'
            : 'Register Payout Account'}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
        <form onSubmit={handleSave} className="space-y-4">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Landmark className="h-5 w-5 text-primary" />
              {addNew
                ? 'Add Another Saved Payout Account'
                : existingAccount
                ? 'Your Saved & Verified Payout Account'
                : 'Register Payout Account'}
            </DialogTitle>
            <DialogDescription>
              {requiresAdditionalVerification
                ? 'Your bank details are encrypted before storage. Adding or changing a payout account requires identity and one-time verification code confirmation.'
                : 'Save the bank details where your contribution payout should be sent. Bank details are encrypted at rest.'}
            </DialogDescription>
          </DialogHeader>

          <div className="rounded-md border border-primary/25 bg-primary/5 p-3 text-xs text-muted-foreground flex items-start gap-2">
            <Lock className="h-4 w-4 text-primary flex-shrink-0 mt-0.5" />
            <span>
              <strong>Encrypted &amp; Private:</strong> Bank account numbers are AES-256-GCM encrypted before storage, never sent unmasked in public queries, and stay hidden from Admins/members until your scheduled collection turn.
            </span>
          </div>

          {existingAccount && (
            <div className="rounded-md border bg-muted/30 p-3 text-xs space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-foreground">Currently Saved Account</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  disabled={isRevealingOwn}
                  onClick={() => {
                    if (revealedOwn) {
                      setRevealedOwn(null);
                    } else {
                      handleRevealOwn();
                    }
                  }}
                >
                  {isRevealingOwn ? (
                    <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                  ) : (
                    <Eye className="h-3.5 w-3.5 mr-1" />
                  )}
                  {revealedOwn ? 'Hide Full Number' : 'View My Full Details'}
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-1">
                <span className="text-muted-foreground">Bank:</span>
                <span className="text-right font-medium">
                  {revealedOwn?.bank_name || existingAccount.bank_name}
                </span>
                <span className="text-muted-foreground">Account Number:</span>
                <span className="text-right font-mono font-semibold">
                  {revealedOwn?.account_number || maskAccountNumber(existingAccount.account_number)}
                </span>
                <span className="text-muted-foreground">Account Name:</span>
                <span className="text-right font-medium">
                  {revealedOwn?.account_name || existingAccount.account_name}
                </span>
              </div>
            </div>
          )}

          {requiresAdditionalVerification && (
            <div className="rounded-md border border-amber-500/30 bg-amber-50/50 dark:bg-amber-950/20 p-3 space-y-3 text-xs">
              <p className="font-semibold text-foreground flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-amber-600" />
                Additional Verification Required to Change Bank Details
              </p>
              {registeredPhoneNumber && (
                <div className="space-y-1">
                  <Label htmlFor="verify-payout-phone">
                    Registered Phone Number ({phoneHint})
                  </Label>
                  <Input
                    id="verify-payout-phone"
                    placeholder="Enter your registered WhatsApp/phone number"
                    value={verificationPhone}
                    onChange={(e) => setVerificationPhone(e.target.value)}
                    required
                  />
                </div>
              )}
              <div className="space-y-1">
                <Label htmlFor="verify-current-last4">
                  Last 4 Digits of Current Account Number
                </Label>
                <Input
                  id="verify-current-last4"
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="e.g. 6789"
                  value={currentAccountLast4}
                  onChange={(e) => setCurrentAccountLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  required
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isRequestingOtp || currentAccountLast4.length !== 4}
                  onClick={handleRequestOtp}
                >
                  {isRequestingOtp && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
                  Send 6-Digit Verification Code
                </Button>
              </div>
              {otpRequestedNote && (
                <p className="text-[11px] text-primary bg-primary/5 rounded p-2 border border-primary/20">
                  {otpRequestedNote}
                </p>
              )}
              <div className="space-y-1">
                <Label htmlFor="verify-payout-otp">One-Time Verification Code (6 Digits)</Label>
                <Input
                  id="verify-payout-otp"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="Enter 6-digit code"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  required
                />
              </div>
            </div>
          )}

          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="payout-bank-name">
                {existingAccount ? 'New Bank Name' : 'Bank Name'}
              </Label>
              <Input
                id="payout-bank-name"
                placeholder="e.g. Access Bank"
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="payout-account-number">
                {existingAccount ? 'New Account Number' : 'Account Number'}
              </Label>
              <Input
                id="payout-account-number"
                inputMode="numeric"
                placeholder="e.g. 0123456789"
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="payout-account-name">
                {existingAccount ? 'New Account Name' : 'Account Name'}
              </Label>
              <Input
                id="payout-account-name"
                placeholder="e.g. Tolu Lope"
                value={accountName}
                onChange={(e) => setAccountName(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="payout-account-type">Account Type (Optional)</Label>
              <Select value={accountType} onValueChange={setAccountType}>
                <SelectTrigger id="payout-account-type">
                  <SelectValue placeholder="Select account type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Savings">Savings</SelectItem>
                  <SelectItem value="Current">Current</SelectItem>
                  <SelectItem value="Wallet / Mobile Money">Wallet / Mobile Money</SelectItem>
                  <SelectItem value="Other">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isPending || (requiresAdditionalVerification && otpCode.length !== 6)}
            >
              {isPending && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
              {addNew
                ? 'Verify & Add Account'
                : existingAccount
                ? 'Verify & Update Bank Details'
                : 'Save Bank Details'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SwitchActivePayoutDialog({
  groupId,
  cycleId,
  account,
  registeredPhoneNumber,
}: {
  groupId: string;
  cycleId: string;
  account: MemberPayoutAccount;
  registeredPhoneNumber?: string | null;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = React.useState(false);
  const [isPending, startTransition] = React.useTransition();
  const [isRequestingOtp, startRequestOtpTransition] = React.useTransition();
  const [verificationPhone, setVerificationPhone] = React.useState('');
  const [currentAccountLast4, setCurrentAccountLast4] = React.useState('');
  const [otpCode, setOtpCode] = React.useState('');
  const [otpNote, setOtpNote] = React.useState<string | null>(null);

  const handleRequestOtp = () => {
    startRequestOtpTransition(async () => {
      const res = await requestPayoutChangeOtp({
        groupId,
        verificationPhone: verificationPhone || undefined,
        currentAccountLast4,
      });
      if ('error' in res && res.error) {
        toast({
          variant: 'destructive',
          title: 'Could not request code',
          description: res.error,
        });
        return;
      }
      setOtpNote(('message' in res && res.message) || 'Verification code requested.');
    });
  };

  const handleConfirmSwitch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!account.id) return;
    startTransition(async () => {
      const res = await setActiveCyclePayoutAccount({
        groupId,
        cycleId,
        accountId: account.id!,
        verificationPhone: verificationPhone || undefined,
        currentAccountLast4,
        otpCode,
      });
      if (res?.error) {
        toast({
          variant: 'destructive',
          title: 'Could not activate account',
          description: res.error,
        });
        return;
      }
      toast({
        title: 'Active Cycle Account Updated',
        description: `${account.bank_name} (${maskAccountNumber(account.account_number)}) is now your active payout destination for this cycle.`,
      });
      setOpen(false);
      router.refresh();
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs">
          <ArrowRightLeft className="h-3 w-3 mr-1" />
          Set Active for Cycle
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleConfirmSwitch} className="space-y-3 text-xs">
          <DialogHeader>
            <DialogTitle className="text-base">Activate Saved Account for Cycle</DialogTitle>
            <DialogDescription>
              Confirm switching your active cycle payout account to{' '}
              <strong>
                {account.bank_name} ({maskAccountNumber(account.account_number)})
              </strong>
              .
            </DialogDescription>
          </DialogHeader>
          {registeredPhoneNumber && (
            <div className="space-y-1">
              <Label>Registered Phone Number (ending in {registeredPhoneNumber.slice(-4)})</Label>
              <Input
                value={verificationPhone}
                onChange={(e) => setVerificationPhone(e.target.value)}
                placeholder="Enter registered phone"
                required
              />
            </div>
          )}
          <div className="space-y-1">
            <Label>Last 4 Digits of Any Currently Saved Account</Label>
            <Input
              inputMode="numeric"
              maxLength={4}
              value={currentAccountLast4}
              onChange={(e) => setCurrentAccountLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="e.g. 6789"
              required
            />
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isRequestingOtp || currentAccountLast4.length !== 4}
            onClick={handleRequestOtp}
          >
            {isRequestingOtp && <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />}
            Send 6-Digit OTP
          </Button>
          {otpNote && <p className="text-primary bg-primary/5 rounded p-2">{otpNote}</p>}
          <div className="space-y-1">
            <Label>6-Digit Verification Code</Label>
            <Input
              inputMode="numeric"
              maxLength={6}
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="Enter 6-digit code"
              required
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isPending || otpCode.length !== 6}>
              {isPending && <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />}
              Confirm Active Account
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RecordDefaultResolutionDialog({
  groupId,
  defaultRecord,
  memberName,
}: {
  groupId: string;
  defaultRecord: RotationalDefaultRecord;
  memberName: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = React.useState(false);
  const [isPending, startTransition] = React.useTransition();
  const [resolutionType, setResolutionType] = React.useState<
    'Recovery' | 'Reserve' | 'Replacement' | 'Extension'
  >('Recovery');
  const [amountResolved, setAmountResolved] = React.useState(
    String(Math.max(0, Number(defaultRecord.amount_owed || 0)))
  );
  const [notes, setNotes] = React.useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await recordDefaultResolution({
        groupId,
        defaultId: defaultRecord.id,
        resolutionType,
        amountResolved: Number(amountResolved || 0),
        notes: notes || undefined,
      });
      if (res?.error) {
        toast({
          variant: 'destructive',
          title: 'Could not record resolution',
          description: res.error,
        });
        return;
      }
      toast({
        title: 'Default Resolution Recorded',
        description: `${resolutionType} resolution logged for ${memberName}.`,
      });
      setOpen(false);
      router.refresh();
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs">
          <Scale className="h-3.5 w-3.5 mr-1" />
          Log Resolution
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <DialogHeader>
            <DialogTitle className="text-base">Record Default Resolution</DialogTitle>
            <DialogDescription>
              Document how {memberName}&apos;s default (₦{Number(defaultRecord.amount_owed).toLocaleString()}) is being resolved.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1">
            <Label>Resolution Type</Label>
            <Select
              value={resolutionType}
              onValueChange={(v) =>
                setResolutionType(v as 'Recovery' | 'Reserve' | 'Replacement' | 'Extension')
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Recovery">Recovery</SelectItem>
                <SelectItem value="Reserve">Reserve</SelectItem>
                <SelectItem value="Replacement">Replacement</SelectItem>
                <SelectItem value="Extension">Extension</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Amount Resolved (₦)</Label>
            <Input
              type="number"
              min="0"
              step="0.01"
              value={amountResolved}
              onChange={(e) => setAmountResolved(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1">
            <Label>Explanation / Notes</Label>
            <Input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Member transferred overdue installment via NIP"
              required
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending && <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />}
              Save Resolution
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function getInitials(name: string | null) {
  return name?.split(' ').map((n) => n[0]).join('') || 'U';
}

function formatOrdinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

function formatPeriodHeading(dateISO: string, frequency: RotationalFrequency): string {
  const d = new Date(`${dateISO.split('T')[0]}T00:00:00Z`);
  if (frequency === 'monthly' || frequency === 'quarterly') {
    return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  }
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

const CONTRIBUTION_AGREEMENT_VERSION = 'v2.0';

const ROTATIONAL_COMMITMENT_DECLARATIONS = [
  'I agree to contribute the agreed amount throughout the entire contribution cycle.',
  'Receiving my collection does not cancel my remaining contribution obligations.',
  'I understand that failure to contribute may delay subsequent payouts.',
  'I understand that my outstanding obligations will remain recorded if I default or leave the group.',
  "I agree to the group's late-payment and default-resolution procedures.",
] as const;

function getProtectionSummary(cycle: RotationalCycle) {
  const level = cycle.protection_level || (Number(cycle.commitment_deposit_amount || 0) > 0 ? 'enhanced' : 'family_association');
  if (level === 'trusted') {
    return {
      title: 'Trusted Group',
      description:
        'No commitment deposit · No guarantor required · Agreement accepted · All contributions tracked · Late reminders enabled.',
    };
  }
  if (level === 'enhanced') {
    return {
      title: 'Additional Financial Protection',
      description: cycle.require_guarantor
        ? 'Commitment deposit required · Compulsory confirmed guarantor · Documented default procedures.'
        : 'Commitment deposit required · Optional guarantors · Documented default procedures.',
    };
  }
  return {
    title: 'Family, Friends & Association',
    description:
      'Admin invites members · Members approve order & rules before start · No compulsory deposit · Shared history visible to all.',
  };
}

const CONTRIBUTION_AGREEMENT_CLAUSES = [
  'Every member must continue contributing even after collecting their payout.',
  'A member cannot simply stop contributing after receiving their money.',
  'Late payments may attract consequences agreed upon by the group.',
  "A member cannot withdraw without following the group's withdrawal and replacement procedures.",
  'Outstanding obligations remain recorded even if a member leaves the group.',
  'The Admin cannot arbitrarily change collection positions after the cycle starts.',
  "Disputes must follow the group's agreed resolution process.",
] as const;

function ContributionAgreementTerms({
  groupName,
  contributionAmount,
  frequencyNoun,
  frequencyLabel,
  totalMembers,
  durationLabel,
  poolAmount,
  assignedPosition,
  expectedCollectionLabel,
  agreementVersion,
  acceptedAt,
}: {
  groupName: string;
  contributionAmount: number;
  frequencyNoun: string;
  frequencyLabel: string;
  totalMembers: number;
  durationLabel: string;
  poolAmount: number;
  assignedPosition: number;
  expectedCollectionLabel: string;
  agreementVersion?: string | null;
  acceptedAt?: string | null;
}) {
  return (
    <div className="space-y-4 text-xs sm:text-sm">
      <div className="rounded-md border overflow-hidden bg-background">
        <div className="bg-muted/50 px-3 py-2 font-semibold text-xs uppercase tracking-wider text-muted-foreground border-b flex flex-wrap items-center justify-between gap-2">
          <span>{groupName} Contribution Agreement · &quot;Collect your turn, honour your commitment.&quot;</span>
          <span>Version: {agreementVersion || CONTRIBUTION_AGREEMENT_VERSION}</span>
        </div>
        <table className="w-full text-xs sm:text-sm">
          <tbody className="divide-y">
            <tr>
              <td className="py-2 px-3 text-muted-foreground">{frequencyNoun} Contribution</td>
              <td className="py-2 px-3 text-right font-semibold">
                ₦{contributionAmount.toLocaleString()}
              </td>
            </tr>
            <tr>
              <td className="py-2 px-3 text-muted-foreground">Total Members</td>
              <td className="py-2 px-3 text-right font-semibold">{totalMembers}</td>
            </tr>
            <tr>
              <td className="py-2 px-3 text-muted-foreground">Expected Duration</td>
              <td className="py-2 px-3 text-right font-semibold">{durationLabel}</td>
            </tr>
            <tr>
              <td className="py-2 px-3 text-muted-foreground">Collection Amount</td>
              <td className="py-2 px-3 text-right font-semibold text-primary">
                ₦{poolAmount.toLocaleString()}
              </td>
            </tr>
            <tr>
              <td className="py-2 px-3 text-muted-foreground">Contribution Frequency</td>
              <td className="py-2 px-3 text-right font-semibold">{frequencyLabel}</td>
            </tr>
            <tr>
              <td className="py-2 px-3 text-muted-foreground">Assigned Position</td>
              <td className="py-2 px-3 text-right font-semibold">
                {formatOrdinal(assignedPosition)}
              </td>
            </tr>
            <tr>
              <td className="py-2 px-3 text-muted-foreground">Expected Collection</td>
              <td className="py-2 px-3 text-right font-semibold">{expectedCollectionLabel}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="rounded-md border border-primary/30 bg-primary/5 p-3 text-xs space-y-1.5">
        <p className="font-semibold text-primary">Rotational Contribution Commitment Declaration</p>
        <ul className="list-disc pl-4 space-y-1 text-foreground">
          {ROTATIONAL_COMMITMENT_DECLARATIONS.map((statement, idx) => (
            <li key={idx}>{statement}</li>
          ))}
        </ul>
      </div>

      <div className="rounded-md border border-amber-500/40 bg-amber-50 p-3 text-xs text-amber-950 space-y-1.5">
        <p className="font-semibold">Binding Group Participation Terms:</p>
        <ol className="list-decimal pl-4 space-y-1">
          {CONTRIBUTION_AGREEMENT_CLAUSES.map((clause, idx) => (
            <li key={idx}>{clause}</li>
          ))}
        </ol>
        <div className="mt-2 pt-2 border-t border-amber-500/30 text-[11px] space-y-1">
          <p className="font-semibold">
            Platform Risk &amp; Limitation Notice (Commitment · Transparency · Protection):
          </p>
          <p>
            These controls discourage default and make accountability easier, but they do not guarantee that a member who has already collected will repay. A digital agreement and reputation record are not substitutes for enforceable security or actual funds. All notices remain factual and restricted to authorised group participants.
          </p>
        </div>
        {acceptedAt && (
          <p className="pt-1 font-medium text-primary">
            ✓ Accepted electronically on {new Date(acceptedAt).toLocaleString()} (Agreement{' '}
            {agreementVersion || CONTRIBUTION_AGREEMENT_VERSION})
          </p>
        )}
      </div>
    </div>
  );
}

function SubmitPaymentClaimDialog({
  contribution,
  groupId,
  roundLabel,
  recipientName,
}: {
  contribution: RotationalContribution;
  groupId: string;
  roundLabel: string;
  recipientName: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = React.useState(false);
  const [isPending, startTransition] = React.useTransition();

  const remaining = Math.max(
    0,
    Number(contribution.amount_due) - Number(contribution.amount_paid || 0)
  );
  const todayISO = React.useMemo(() => new Date().toISOString().split('T')[0], []);
  const [amount, setAmount] = React.useState(String(remaining));
  const [paymentMethod, setPaymentMethod] = React.useState('bank_transfer');
  const [paymentDate, setPaymentDate] = React.useState(todayISO);
  const [reference, setReference] = React.useState('');

  React.useEffect(() => {
    if (open) {
      setAmount(String(remaining));
      setPaymentDate(todayISO);
    }
  }, [open, remaining, todayISO]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = parseFloat(amount);

    startTransition(async () => {
      const res = await submitRotationalPaymentClaim({
        contributionId: contribution.id,
        groupId,
        amount: numericAmount,
        paymentMethod,
        paymentDate,
        reference,
      });

      if (res.error) {
        toast({
          variant: 'destructive',
          title: 'Could not submit confirmation',
          description: res.error,
        });
      } else {
        toast({
          title: 'Payment Submitted',
          description: `Submitted ₦${numericAmount.toLocaleString()} for verification. Your balance updates once verified by the Admin or ${recipientName}.`,
        });
        setReference('');
        setOpen(false);
        router.refresh();
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="default">
          <Send className="h-3.5 w-3.5 mr-1.5" />
          I Have Paid
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Submit Payment Confirmation</DialogTitle>
          <DialogDescription>
            Submit details of your transfer for <strong>{roundLabel}</strong>. Your paid balance will update once the Admin or collector verifies receipt. Remaining: <strong>₦{remaining.toLocaleString()}</strong>.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="claim-amount">Amount Sent (₦)</Label>
              <Input
                id="claim-amount"
                type="number"
                step="0.01"
                min="0.01"
                max={remaining}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="claim-date">Payment Date</Label>
              <Input
                id="claim-date"
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="claim-method">Payment Method</Label>
            <Select value={paymentMethod} onValueChange={setPaymentMethod}>
              <SelectTrigger id="claim-method">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                <SelectItem value="cash">Cash</SelectItem>
                <SelectItem value="mobile_money">Mobile Money / POS</SelectItem>
                <SelectItem value="other">Other</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="claim-ref">Transaction Reference / Note</Label>
            <Input
              id="claim-ref"
              placeholder="e.g. GTBank Ref 90312 or paid cash to Jose"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
              Submit for Verification
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function VerifyClaimButtons({
  claim,
  groupId,
  memberName,
}: {
  claim: RotationalPaymentClaim;
  groupId: string;
  memberName: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = React.useTransition();

  const handleDecision = (decision: 'confirm' | 'reject') => {
    startTransition(async () => {
      const res = await reviewRotationalPaymentClaim({
        claimId: claim.id,
        groupId,
        decision,
      });
      if (res.error) {
        toast({
          variant: 'destructive',
          title: 'Verification failed',
          description: res.error,
        });
      } else {
        toast({
          title: decision === 'confirm' ? 'Payment Confirmed' : 'Payment Claim Rejected',
          description:
            decision === 'confirm'
              ? `Verified ₦${Number(claim.amount).toLocaleString()} from ${memberName}.`
              : `Rejected unverified claim from ${memberName}.`,
        });
        router.refresh();
      }
    });
  };

  return (
    <div className="flex items-center gap-1.5">
      <Button
        size="sm"
        variant="default"
        onClick={() => handleDecision('confirm')}
        disabled={isPending}
      >
        {isPending ? (
          <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
        ) : (
          <Check className="h-3.5 w-3.5 mr-1" />
        )}
        Verify ₦{Number(claim.amount).toLocaleString()}
      </Button>
      <Button
        size="sm"
        variant="ghost"
        className="text-destructive hover:bg-destructive/10 hover:text-destructive"
        onClick={() => handleDecision('reject')}
        disabled={isPending}
      >
        <X className="h-3.5 w-3.5 mr-1" />
        Reject
      </Button>
    </div>
  );
}

function RecordRotationalContributionDialog({
  contribution,
  groupId,
  roundLabel,
  memberName,
}: {
  contribution: RotationalContribution;
  groupId: string;
  roundLabel: string;
  memberName: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = React.useState(false);
  const [isPending, startTransition] = React.useTransition();

  const remaining = Math.max(
    0,
    Number(contribution.amount_due) - Number(contribution.amount_paid || 0)
  );
  const [amount, setAmount] = React.useState(String(remaining));
  const [paymentMethod, setPaymentMethod] = React.useState('bank_transfer');
  const [documentedFundingSource, setDocumentedFundingSource] = React.useState<
    'verified_bank_receipt' | 'verified_cash_witnessed' | 'verified_pos_ussd' | 'funded_exception'
  >('verified_bank_receipt');
  const [reference, setReference] = React.useState('');

  React.useEffect(() => {
    if (open) {
      setAmount(String(remaining));
    }
  }, [open, remaining]);

  const minRefLength = documentedFundingSource === 'funded_exception' ? 10 : 5;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = parseFloat(amount);

    if (reference.trim().length < minRefLength) {
      toast({
        variant: 'destructive',
        title: 'Verification proof required',
        description: `Enter a verifiable payment reference or documented funded exception note (at least ${minRefLength} characters).`,
      });
      return;
    }

    startTransition(async () => {
      const res = await recordRotationalContribution({
        contributionId: contribution.id,
        groupId,
        amount: numericAmount,
        paymentMethod,
        reference,
        documentedFundingSource,
      });

      if (res.error) {
        toast({
          variant: 'destructive',
          title: 'Could not record contribution',
          description: res.error,
        });
      } else {
        toast({
          title: 'Contribution Recorded',
          description: `Recorded ₦${numericAmount.toLocaleString()} from ${memberName} for ${roundLabel}.`,
        });
        setReference('');
        setOpen(false);
        router.refresh();
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Check className="h-3.5 w-3.5 mr-1" />
          Record Contribution
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Record Contribution</DialogTitle>
          <DialogDescription>
            Record payment from <strong>{memberName}</strong> for <strong>{roundLabel}</strong>.
            Remaining: <strong>₦{remaining.toLocaleString()}</strong>.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="rot-amount">Amount Paid (₦)</Label>
            <Input
              id="rot-amount"
              type="number"
              step="0.01"
              min="0.01"
              max={remaining}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rot-method">Payment Method</Label>
            <Select value={paymentMethod} onValueChange={setPaymentMethod}>
              <SelectTrigger id="rot-method">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                <SelectItem value="cash">Cash</SelectItem>
                <SelectItem value="mobile_money">Mobile Money / POS</SelectItem>
                <SelectItem value="other">Other</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rot-funding-source">Verified Funding Proof</Label>
            <Select
              value={documentedFundingSource}
              onValueChange={(v) => setDocumentedFundingSource(v as typeof documentedFundingSource)}
            >
              <SelectTrigger id="rot-funding-source">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="verified_bank_receipt">
                  Verified Bank Transfer Receipt
                </SelectItem>
                <SelectItem value="verified_cash_witnessed">
                  Verified Cash Handover (Witnessed Receipt)
                </SelectItem>
                <SelectItem value="verified_pos_ussd">
                  Verified POS / USSD / Mobile Money Receipt
                </SelectItem>
                <SelectItem value="funded_exception">
                  Documented &amp; Funded Exception (Min 10-char proof)
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rot-ref">
              Payment Reference / Documented Proof (Required)
            </Label>
            <Input
              id="rot-ref"
              placeholder={
                documentedFundingSource === 'funded_exception'
                  ? 'Document the funded exception source & reference (min 10 chars)'
                  : 'e.g. GTB-TRF-20270107-091 (min 5 chars)'
              }
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              minLength={minRefLength}
              required
            />
          </div>
          <p className="rounded border border-amber-500/30 bg-amber-50 p-2 text-[11px] text-amber-950">
            <strong>Non-Negotiable Rule:</strong> No Admin (including the group creator) can manually mark an unpaid contribution as paid without a verifiable payment reference and funded source. All entries are logged permanently.
          </p>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isPending || reference.trim().length < minRefLength}>
              {isPending && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
              Save Verified Contribution
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PayoutRoundDialog({
  round,
  groupId,
  roundLabel,
  recipientName,
  totalCollected,
  requireFullCollection = true,
}: {
  round: RotationalRound;
  groupId: string;
  roundLabel: string;
  recipientName: string;
  totalCollected: number;
  requireFullCollection?: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = React.useState(false);
  const defaultPayoutAmount = requireFullCollection
    ? Number(round.expected_total || 0)
    : totalCollected;
  const [amountPaid, setAmountPaid] = React.useState(String(defaultPayoutAmount));
  const [paymentDate, setPaymentDate] = React.useState(() => new Date().toISOString().split('T')[0]);
  const [reference, setReference] = React.useState('');
  const [proofUrl, setProofUrl] = React.useState('');
  const [fundedExceptionConfirmed, setFundedExceptionConfirmed] = React.useState(false);
  const [isPending, startTransition] = React.useTransition();

  React.useEffect(() => {
    setAmountPaid(
      String(requireFullCollection ? Number(round.expected_total || 0) : totalCollected)
    );
  }, [round.id, round.expected_total, totalCollected, requireFullCollection]);

  const isUnderfunded = totalCollected < Number(round.expected_total) - 0.01;
  const canPayout = requireFullCollection
    ? !isUnderfunded
    : totalCollected > 0.01;

  const handlePayout = (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(amountPaid);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      toast({
        variant: 'destructive',
        title: 'Invalid amount',
        description: 'Enter the amount paid to the recipient.',
      });
      return;
    }
    if (isUnderfunded && (!fundedExceptionConfirmed || reference.trim().length < 10)) {
      toast({
        variant: 'destructive',
        title: 'Documented funded exception required',
        description:
          'Authorizing an underfunded payout requires confirming a documented & funded exception (minimum 10 characters).',
      });
      return;
    }

    startTransition(async () => {
      const res = await payoutRotationalRound({
        roundId: round.id,
        groupId,
        amountPaid: numericAmount,
        paymentDate,
        reference,
        proofUrl,
        fundedExceptionConfirmed,
      });

      if (res.error) {
        toast({
          variant: 'destructive',
          title: 'Payout failed',
          description: res.error,
        });
      } else {
        toast({
          title: 'Payout Recorded',
          description: `Successfully paid ₦${numericAmount.toLocaleString()} to ${recipientName} for ${roundLabel}.`,
        });
        setReference('');
        setProofUrl('');
        setOpen(false);
        router.refresh();
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="w-full" disabled={!canPayout}>
          <CheckCircle2 className="h-4 w-4 mr-1.5" />
          Record Payout
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Record Payout — {roundLabel}</DialogTitle>
          <DialogDescription>
            Confirm disbursement of the pooled contributions to the scheduled recipient. All
            contributions remain recorded separately from this payout.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handlePayout} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="payout-recipient">Recipient</Label>
            <Input id="payout-recipient" value={recipientName} readOnly className="bg-muted/40" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="payout-amount">Amount Paid (₦)</Label>
              <Input
                id="payout-amount"
                type="number"
                step="any"
                min="1"
                value={amountPaid}
                onChange={(e) => setAmountPaid(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="payout-date">Payment Date</Label>
              <Input
                id="payout-date"
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="payout-ref">
              {isUnderfunded ? 'Documented Funded Exception Note (Required)' : 'Payment Reference'}
            </Label>
            <Input
              id="payout-ref"
              placeholder={
                isUnderfunded
                  ? 'Document exact funded exception & source (min 10 chars)'
                  : 'e.g. NIP/20270107/00124'
              }
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              minLength={isUnderfunded ? 10 : undefined}
              required={isUnderfunded}
            />
          </div>
          {isUnderfunded && (
            <div className="rounded border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive space-y-2">
              <p className="font-semibold">Non-Negotiable Rule: Underfunded Payout Exception</p>
              <div className="flex items-start gap-2">
                <Checkbox
                  id="funded-exception-check"
                  checked={fundedExceptionConfirmed}
                  onCheckedChange={(v) => setFundedExceptionConfirmed(v === true)}
                  className="mt-0.5"
                />
                <Label htmlFor="funded-exception-check" className="text-xs leading-snug cursor-pointer">
                  I confirm this partial disbursement is backed exclusively by verified collected funds and an agreed documented exception.
                </Label>
              </div>
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="payout-proof">Proof of Payment (Optional URL or Note)</Label>
            <Input
              id="payout-proof"
              placeholder="e.g. https://... or receipt note"
              value={proofUrl}
              onChange={(e) => setProofUrl(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={
                isPending ||
                (isUnderfunded && (!fundedExceptionConfirmed || reference.trim().length < 10))
              }
            >
              {isPending && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
              Confirm Payout
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ChangeActiveOrderDialog({
  groupId,
  slots,
  memberMap,
  currentRound = 1,
}: {
  groupId: string;
  slots: RotationalSlot[];
  memberMap: Map<string, RotationalMember>;
  currentRound?: number;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = React.useState(false);
  const [reason, setReason] = React.useState('');
  const [orderIds, setOrderIds] = React.useState<string[]>(() => slots.map((s) => s.user_id));
  const [isPending, startTransition] = React.useTransition();

  React.useEffect(() => {
    if (open) {
      setOrderIds(slots.map((s) => s.user_id));
    }
  }, [open, slots]);

  const lockedSet = React.useMemo(
    () =>
      new Set(
        slots
          .filter((s) => s.has_collected || s.slot_order <= currentRound)
          .map((s) => s.user_id)
      ),
    [slots, currentRound]
  );

  const move = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= orderIds.length) return;
    if (lockedSet.has(orderIds[index]) || lockedSet.has(orderIds[target])) return;
    const next = [...orderIds];
    [next[index], next[target]] = [next[target], next[index]];
    setOrderIds(next);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await changeActiveRotationalOrder({
        groupId,
        orderedUserIds: orderIds,
        reason,
      });
      if (res.error) {
        toast({
          variant: 'destructive',
          title: 'Cannot update order',
          description: res.error,
        });
      } else {
        toast({
          title: 'Order Updated',
          description: 'Collection order updated and logged in audit history.',
        });
        setReason('');
        setOpen(false);
        router.refresh();
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          Change Order (Audited)
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Update Active Collection Order</DialogTitle>
          <DialogDescription>
            Already-collected and active/scheduled current turns cannot be transferred even during a default. Changes to future rounds are permanently logged.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <ul className="space-y-1.5 max-h-60 overflow-y-auto">
            {orderIds.map((userId, index) => {
              const m = memberMap.get(userId);
              const slotRec = slots.find((s) => s.user_id === userId);
              const isLocked = lockedSet.has(userId);
              return (
                <li
                  key={userId}
                  className="flex items-center justify-between rounded border px-3 py-1.5 text-sm"
                >
                  <span>
                    <strong>#{index + 1}</strong> {m?.display_name || 'Member'}{' '}
                    {isLocked && (
                      <span className="text-xs text-muted-foreground">
                        ({slotRec?.has_collected ? 'Collected' : 'Protected Current Turn'})
                      </span>
                    )}
                  </span>
                  {!isLocked && (
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        disabled={index === 0 || lockedSet.has(orderIds[index - 1])}
                        onClick={() => move(index, -1)}
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        disabled={
                          index === orderIds.length - 1 || lockedSet.has(orderIds[index + 1])
                        }
                        onClick={() => move(index, 1)}
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="space-y-1.5">
            <Label htmlFor="order-change-reason">Reason for Change (Required)</Label>
            <Input
              id="order-change-reason"
              placeholder="e.g. Mutual swap agreed between Ada and David"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
              minLength={5}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
              Save &amp; Log Change
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ReplaceMemberDialog({
  groupId,
  slots,
  members,
  memberMap,
  remainingByUser,
  contributedByUser,
}: {
  groupId: string;
  slots: RotationalSlot[];
  members: RotationalMember[];
  memberMap: Map<string, RotationalMember>;
  remainingByUser: Map<string, number>;
  contributedByUser?: Map<string, number>;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = React.useState(false);
  const [outgoingUserId, setOutgoingUserId] = React.useState('');
  const [replacementUserId, setReplacementUserId] = React.useState('');
  const [agreementNote, setAgreementNote] = React.useState('');
  const [previousContributionsSettlement, setPreviousContributionsSettlement] =
    React.useState('');
  const [postPayoutScope, setPostPayoutScope] = React.useState<
    'future_rounds_only' | 'agreed_full_transfer'
  >('future_rounds_only');
  const [acceptPostPayoutTransfer, setAcceptPostPayoutTransfer] = React.useState(false);
  const [isPending, startTransition] = React.useTransition();

  const slottedIds = React.useMemo(() => new Set(slots.map((s) => s.user_id)), [slots]);
  const unslottedMembers = React.useMemo(
    () => members.filter((m) => !slottedIds.has(m.id)),
    [members, slottedIds]
  );

  const selectedSlot = slots.find((s) => s.user_id === outgoingUserId);
  const outgoingPaid = outgoingUserId ? contributedByUser?.get(outgoingUserId) || 0 : 0;
  const outgoingRemaining = outgoingUserId ? remainingByUser.get(outgoingUserId) || 0 : 0;
  const isSituationB = Boolean(selectedSlot?.has_collected);
  const requiresPostPayoutAck = Boolean(isSituationB && outgoingRemaining > 0);
  const requiresSituationASettlement = Boolean(selectedSlot && !isSituationB && outgoingPaid > 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await replaceRotationalMember({
        groupId,
        outgoingUserId,
        replacementUserId,
        agreementNote,
        acceptPostPayoutTransfer,
        previousContributionsSettlement: previousContributionsSettlement.trim() || undefined,
        postPayoutScope: isSituationB ? postPayoutScope : undefined,
      });

      if (res.error) {
        toast({
          variant: 'destructive',
          title: 'Cannot replace member',
          description: res.error,
        });
      } else {
        toast({
          title: 'Member Replacement Recorded',
          description: res.preservedDebtAmount
            ? `Replacement saved. ₦${Number(res.preservedDebtAmount).toLocaleString()} in existing obligations stays permanently preserved on the outgoing member.`
            : 'Documented replacement saved in permanent group audit history.',
        });
        setAgreementNote('');
        setPreviousContributionsSettlement('');
        setPostPayoutScope('future_rounds_only');
        setAcceptPostPayoutTransfer(false);
        setOpen(false);
        router.refresh();
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <UserCog className="h-3.5 w-3.5 mr-1.5" />
          Replace Member
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Documented Member Replacement</DialogTitle>
          <DialogDescription>
            Transfer open obligations to a replacement member without deleting past payments or payouts.
          </DialogDescription>
        </DialogHeader>
        {unslottedMembers.length === 0 ? (
          <div className="space-y-3 text-sm">
            <p className="rounded-md border bg-muted/40 p-3 text-muted-foreground">
              Every current member of this group already holds a slot in this cycle. Invite or add
              the new replacement member to the group first via <strong>Add Members</strong>, then
              return here to transfer open obligations.
            </p>
            <DialogFooter>
              <Button asChild size="sm">
                <Link href={`/groups/${groupId}/add-members`}>
                  <UserPlus className="h-4 w-4 mr-1.5" />
                  Add Replacement Member
                </Link>
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Outgoing Participant</Label>
              <Select
                value={outgoingUserId}
                onValueChange={(val) => {
                  setOutgoingUserId(val);
                  setAcceptPostPayoutTransfer(false);
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select leaving member" />
                </SelectTrigger>
                <SelectContent>
                  {slots.map((s) => {
                    const m = memberMap.get(s.user_id);
                    const owed = remainingByUser.get(s.user_id) || 0;
                    return (
                      <SelectItem key={s.user_id} value={s.user_id}>
                        #{s.slot_order} {m?.display_name || 'Member'} (
                        {s.has_collected ? `Collected · ₦${owed.toLocaleString()} owed` : 'Scheduled'})
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>

            {selectedSlot && !isSituationB && (
              <div className="rounded-md border border-primary/30 bg-primary/5 p-3 text-xs space-y-2">
                <p className="font-semibold text-primary">
                  Situation A: Outgoing Member Has Not Collected Yet
                </p>
                <p className="text-muted-foreground">
                  Prior contributions paid: <strong>₦{outgoingPaid.toLocaleString()}</strong>. The uncollected payout slot transfers to the replacement member, subject to group agreement on settling prior contributions.
                </p>
                {requiresSituationASettlement && (
                  <div className="space-y-1">
                    <Label htmlFor="prior-settlement" className="text-xs">
                      How Prior ₦{outgoingPaid.toLocaleString()} Contributions Will Be Settled (Required)
                    </Label>
                    <Input
                      id="prior-settlement"
                      placeholder="e.g. Refunded upon cycle close / credited by replacement directly"
                      value={previousContributionsSettlement}
                      onChange={(e) => setPreviousContributionsSettlement(e.target.value)}
                      required
                      minLength={8}
                    />
                  </div>
                )}
              </div>
            )}

            {requiresPostPayoutAck && (
              <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive space-y-2.5">
                <p className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0" />
                  Situation B: Outgoing Member Already Collected
                </p>
                <p>
                  Replacing this member does <strong>not</strong> erase their existing ₦
                  {outgoingRemaining.toLocaleString()} obligations. Records remain preserved for group administrators.
                </p>
                <div className="space-y-1">
                  <Label className="text-xs text-destructive">Replacement Obligation Scope</Label>
                  <Select
                    value={postPayoutScope}
                    onValueChange={(v) => setPostPayoutScope(v as typeof postPayoutScope)}
                  >
                    <SelectTrigger className="h-8 text-xs bg-background text-foreground">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="future_rounds_only">
                        Future Rounds Only — Existing arrears stay permanently on outgoing member (Recommended)
                      </SelectItem>
                      <SelectItem value="agreed_full_transfer">
                        Agreed Transfer — Replacement assumes open unpaid rounds via signed settlement
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-start gap-2 pt-1">
                  <Checkbox
                    id="post-payout-transfer-ack"
                    checked={acceptPostPayoutTransfer}
                    onCheckedChange={(checked) => setAcceptPostPayoutTransfer(checked === true)}
                    className="mt-0.5"
                  />
                  <Label
                    htmlFor="post-payout-transfer-ack"
                    className="text-xs leading-snug cursor-pointer text-destructive"
                  >
                    {postPayoutScope === 'future_rounds_only'
                      ? 'Confirmed: Replacement accepts clearly defined future rounds only; outgoing member remains responsible for existing unpaid/defaulted obligations.'
                      : `Confirmed: Valid settlement agreement exists where replacement assumes all ₦${outgoingRemaining.toLocaleString()} in remaining unpaid rounds.`}
                  </Label>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <Label>Replacement Group Member</Label>
              <Select value={replacementUserId} onValueChange={setReplacementUserId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select replacement member" />
                </SelectTrigger>
                <SelectContent>
                  {unslottedMembers.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.display_name || 'Member'}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="replacement-agreement">Documented Agreement (Required)</Label>
              <Input
                id="replacement-agreement"
                placeholder="e.g. Written consent signed by both parties; Michael assumes Rounds 3–10"
                value={agreementNote}
                onChange={(e) => setAgreementNote(e.target.value)}
                minLength={10}
                required
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={
                  isPending ||
                  !outgoingUserId ||
                  !replacementUserId ||
                  (requiresPostPayoutAck && !acceptPostPayoutTransfer) ||
                  (requiresSituationASettlement && previousContributionsSettlement.trim().length < 8)
                }
              >
                {isPending && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
                Record Replacement
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function MemberReliabilityDialog({
  memberName,
  isSelf,
  record,
}: {
  memberName: string;
  isSelf: boolean;
  record?: MemberReliabilityRecord;
}) {
  const stats: MemberReliabilityRecord = record || {
    userId: '',
    completedCycles: 0,
    totalContributions: 0,
    onTimePayments: 0,
    latePayments: 0,
    unresolvedDefaults: 0,
    defaultedCycles: 0,
    currentOutstanding: 0,
    label: 'New Member',
  };

  const badgeClass =
    stats.label === 'Completed Contributor' || stats.label === 'Consistent Contributor'
      ? 'text-primary border-primary/30 bg-primary/5'
      : stats.label === 'Active Contributor'
      ? 'border-blue-500/40 bg-blue-50 text-blue-700'
      : stats.label === 'Has Unresolved Contributions'
      ? 'border-amber-500/40 bg-amber-50 text-amber-800'
      : '';

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium transition-opacity hover:opacity-80 ${
            badgeClass || 'bg-muted/60 text-muted-foreground'
          }`}
          title="View verified transaction contribution record"
        >
          {stats.label}
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {isSelf ? 'Your' : `${memberName} –`} Contribution Record
          </DialogTitle>
          <DialogDescription>
            Factual rotational contribution history derived strictly from verified transactions across SabiSpend.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-lg border bg-muted/20 px-3.5 py-2.5 text-sm">
            <span className="font-semibold">{isSelf ? 'You' : memberName}</span>
            <Badge variant="outline" className={badgeClass}>
              {stats.label}
            </Badge>
          </div>

          <div className="rounded-md border overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-xs uppercase text-muted-foreground border-b">
                <tr className="text-left">
                  <th className="py-2 px-3">Metric</th>
                  <th className="py-2 px-3 text-right">Record</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                <tr>
                  <td className="py-2 px-3 text-muted-foreground">
                    Completed Contribution Cycles
                  </td>
                  <td className="py-2 px-3 text-right font-semibold">{stats.completedCycles}</td>
                </tr>
                <tr>
                  <td className="py-2 px-3 text-muted-foreground">Total Contributions</td>
                  <td className="py-2 px-3 text-right font-semibold text-primary">
                    ₦{stats.totalContributions.toLocaleString()}
                  </td>
                </tr>
                <tr>
                  <td className="py-2 px-3 text-muted-foreground">On-time Payments</td>
                  <td className="py-2 px-3 text-right font-semibold">{stats.onTimePayments}</td>
                </tr>
                <tr>
                  <td className="py-2 px-3 text-muted-foreground">Late Payments</td>
                  <td className="py-2 px-3 text-right font-semibold">{stats.latePayments}</td>
                </tr>
                <tr>
                  <td className="py-2 px-3 text-muted-foreground">Unresolved Defaults</td>
                  <td className="py-2 px-3 text-right font-semibold">
                    {stats.unresolvedDefaults ?? stats.defaultedCycles}
                  </td>
                </tr>
                <tr>
                  <td className="py-2 px-3 text-muted-foreground">Current Outstanding</td>
                  <td className="py-2 px-3 text-right font-semibold">
                    ₦{stats.currentOutstanding.toLocaleString()}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <p className="text-[11px] text-muted-foreground rounded-md border bg-muted/20 p-2.5">
            Factual payment behaviour based strictly on verified transactions — never Admin opinions
            or subjective labels. Participants with no prior history are neutrally identified as New
            Member.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function GuarantorDialog({
  groupId,
  groupName,
  slot,
  memberName,
  isSelf,
  isAdmin,
  triggerLabel,
}: {
  groupId: string;
  groupName: string;
  slot: RotationalSlot;
  memberName: string;
  isSelf: boolean;
  isAdmin: boolean;
  triggerLabel?: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = React.useState(false);
  const [guarantorName, setGuarantorName] = React.useState(slot.guarantor_name || '');
  const [guarantorContact, setGuarantorContact] = React.useState(slot.guarantor_contact || '');
  const [isPending, startTransition] = React.useTransition();

  React.useEffect(() => {
    setGuarantorName(slot.guarantor_name || '');
    setGuarantorContact(slot.guarantor_contact || '');
  }, [slot.guarantor_name, slot.guarantor_contact, open]);

  const canEdit = isSelf || isAdmin;
  const hasGuarantor = Boolean(slot.guarantor_name && slot.guarantor_status !== 'none');
  const confirmUrl =
    slot.guarantor_token && typeof window !== 'undefined'
      ? `${window.location.origin}/guarantor/${slot.guarantor_token}`
      : slot.guarantor_token
      ? `/guarantor/${slot.guarantor_token}`
      : '';

  const handleNominate = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await nominateRotationalGuarantor({
        groupId,
        slotId: slot.id,
        guarantorName,
        guarantorContact,
      });
      if (res.error) {
        toast({ variant: 'destructive', title: 'Could not save guarantor', description: res.error });
      } else {
        toast({
          title: 'Guarantor Nominated',
          description: 'Share the confirmation link so the guarantor can review and accept the terms.',
        });
        router.refresh();
      }
    });
  };

  const handleAdminVerify = (decision: 'confirm' | 'decline' | 'remove') => {
    startTransition(async () => {
      const res = await verifyGuarantorManually({ groupId, slotId: slot.id, decision });
      if (res.error) {
        toast({ variant: 'destructive', title: 'Action failed', description: res.error });
      } else {
        toast({
          title:
            decision === 'remove'
              ? 'Guarantor Removed'
              : decision === 'confirm'
              ? 'Guarantor Confirmed'
              : 'Guarantor Declined',
        });
        if (decision === 'remove') setOpen(false);
        router.refresh();
      }
    });
  };

  const handleCopyLink = async () => {
    if (!confirmUrl) return;
    try {
      await navigator.clipboard.writeText(confirmUrl);
      toast({ title: 'Link Copied', description: 'Share this link with the guarantor.' });
    } catch {
      toast({ variant: 'destructive', title: 'Copy failed' });
    }
  };

  const waInviteMessage = `Hello ${
    slot.guarantor_name || guarantorName
  }, ${memberName} nominated you as an optional guarantor for Position #${
    slot.slot_order
  } in "${groupName}" on SabiSpend. Review & confirm the documented terms here: ${confirmUrl}`;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs">
          <UserCheck className="h-3.5 w-3.5 mr-1" />
          {triggerLabel || (hasGuarantor ? 'Guarantor' : 'Add Guarantor')}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Optional Guarantor — {isSelf ? 'You' : memberName}</DialogTitle>
          <DialogDescription>
            Optional trust safeguard for Position #{slot.slot_order}. Everyone in the group can see
            confirmed guarantor records.
          </DialogDescription>
        </DialogHeader>

        {hasGuarantor && (
          <div className="rounded-lg border bg-muted/20 p-3 text-xs space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold">Recorded Guarantor Details</span>
              <Badge
                variant={
                  slot.guarantor_status === 'confirmed'
                    ? 'outline'
                    : slot.guarantor_status === 'declined'
                    ? 'destructive'
                    : 'secondary'
                }
                className={
                  slot.guarantor_status === 'confirmed' ? 'text-primary border-primary/30' : ''
                }
              >
                {slot.guarantor_status === 'confirmed'
                  ? 'Confirmed'
                  : slot.guarantor_status === 'declined'
                  ? 'Declined'
                  : 'Pending Confirmation'}
              </Badge>
            </div>
            <p>
              <strong>Member:</strong> {memberName}
            </p>
            <p>
              <strong>Guarantor:</strong> {slot.guarantor_name}
            </p>
            <p>
              <strong>Contact:</strong> {slot.guarantor_contact}
            </p>
            <p>
              <strong>Date of Agreement:</strong>{' '}
              {slot.guarantor_confirmed_at
                ? new Date(slot.guarantor_confirmed_at).toLocaleDateString()
                : 'Awaiting confirmation'}
            </p>

            {slot.guarantor_token && slot.guarantor_status === 'pending_confirmation' && (
              <div className="pt-2 border-t space-y-2">
                <p className="text-muted-foreground">
                  Send this confirmation link directly to {slot.guarantor_name}:
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={handleCopyLink}>
                    <Copy className="h-3 w-3 mr-1" />
                    Copy Confirmation Link
                  </Button>
                  <Button asChild size="sm" className="h-7 text-xs">
                    <a
                      href={buildWhatsAppUrl(slot.guarantor_contact, waInviteMessage)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <Send className="h-3 w-3 mr-1" />
                      Send on WhatsApp
                    </a>
                  </Button>
                </div>
              </div>
            )}

            {isAdmin && (
              <div className="pt-2 border-t flex flex-wrap gap-1.5">
                {slot.guarantor_status !== 'confirmed' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    disabled={isPending}
                    onClick={() => handleAdminVerify('confirm')}
                  >
                    Mark Confirmed
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs text-destructive"
                  disabled={isPending}
                  onClick={() => handleAdminVerify('remove')}
                >
                  Remove
                </Button>
              </div>
            )}
          </div>
        )}

        {canEdit && (
          <form onSubmit={handleNominate} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="guarantor-name">Guarantor&apos;s Full Name</Label>
              <Input
                id="guarantor-name"
                placeholder="e.g. Mrs. Bisi Adeyemi"
                value={guarantorName}
                onChange={(e) => setGuarantorName(e.target.value)}
                required
                minLength={2}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="guarantor-contact">Guarantor&apos;s WhatsApp / Phone or Email</Label>
              <Input
                id="guarantor-contact"
                placeholder="e.g. +2348012345678 or bisi@example.com"
                value={guarantorContact}
                onChange={(e) => setGuarantorContact(e.target.value)}
                required
                minLength={5}
              />
            </div>
            <p className="text-[11px] text-muted-foreground rounded bg-amber-50 border border-amber-500/30 p-2 text-amber-950">
              Note: Digital confirmation alone does not automatically create an enforceable
              financial guarantee. Agree clear legal terms and group enforcement steps where needed.
            </p>
            <DialogFooter>
              <Button type="submit" size="sm" disabled={isPending}>
                {isPending && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
                {hasGuarantor ? 'Update & Regenerate Link' : 'Nominate Optional Guarantor'}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function MemberSponsorDialog({
  groupId,
  slot,
  memberName,
  members,
  memberMap,
  isAdmin,
}: {
  groupId: string;
  slot: RotationalSlot;
  memberName: string;
  members: RotationalMember[];
  memberMap: Map<string, RotationalMember>;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = React.useState(false);
  const [sponsorUserId, setSponsorUserId] = React.useState(slot.sponsor_user_id || '');
  const [isPending, startTransition] = React.useTransition();

  React.useEffect(() => {
    setSponsorUserId(slot.sponsor_user_id || '');
  }, [slot.sponsor_user_id, open]);

  const eligibleSponsors = React.useMemo(
    () => members.filter((m) => m.id !== slot.user_id),
    [members, slot.user_id]
  );

  const currentSponsor = slot.sponsor_user_id ? memberMap.get(slot.sponsor_user_id) : null;
  const hasSponsor = Boolean(slot.sponsor_user_id && slot.sponsor_status !== 'none');

  const handleRequest = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await requestMemberSponsor({
        groupId,
        slotId: slot.id,
        sponsorUserId,
      });
      if (res.error) {
        toast({ variant: 'destructive', title: 'Could not request sponsor', description: res.error });
        return;
      }
      toast({
        title: 'Sponsor Request Sent',
        description: 'The selected trusted member can now confirm sponsorship from their dashboard.',
      });
      setOpen(false);
      router.refresh();
    });
  };

  const handleRemove = () => {
    startTransition(async () => {
      const res = await respondToMemberSponsor({
        groupId,
        slotId: slot.id,
        decision: 'remove',
      });
      if (res.error) {
        toast({ variant: 'destructive', title: 'Action failed', description: res.error });
        return;
      }
      toast({ title: 'Sponsor Removed' });
      setOpen(false);
      router.refresh();
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs">
          <Handshake className="h-3 w-3 mr-1" />
          {hasSponsor
            ? slot.sponsor_status === 'confirmed'
              ? 'Sponsor ✓'
              : slot.sponsor_status === 'declined'
              ? 'Sponsor Declined'
              : 'Sponsor Pending'
            : 'Request Sponsor'}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Optional Member Sponsor — {memberName}</DialogTitle>
          <DialogDescription>
            Social-trust endorsement from an existing trusted group member — helps groups make informed membership decisions without forcing extra money.
          </DialogDescription>
        </DialogHeader>

        {hasSponsor && currentSponsor && (
          <div className="rounded-md border bg-muted/20 p-3 text-xs space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold">Endorsement Status</span>
              <Badge
                variant={
                  slot.sponsor_status === 'confirmed'
                    ? 'outline'
                    : slot.sponsor_status === 'declined'
                    ? 'destructive'
                    : 'secondary'
                }
                className={
                  slot.sponsor_status === 'confirmed' ? 'text-primary border-primary/30' : ''
                }
              >
                {slot.sponsor_status === 'confirmed'
                  ? 'Confirmed'
                  : slot.sponsor_status === 'declined'
                  ? 'Declined'
                  : 'Requested'}
              </Badge>
            </div>
            <p>
              <strong>Sponsor:</strong> {currentSponsor.display_name || 'Group Member'}
            </p>
            {slot.sponsor_confirmed_at && (
              <p>
                <strong>Confirmed On:</strong>{' '}
                {new Date(slot.sponsor_confirmed_at).toLocaleDateString()}
              </p>
            )}
            {isAdmin && (
              <div className="pt-1 border-t">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs text-destructive"
                  disabled={isPending}
                  onClick={handleRemove}
                >
                  Remove Sponsor
                </Button>
              </div>
            )}
          </div>
        )}

        <div className="rounded-md border border-amber-500/30 bg-amber-50 p-2.5 text-[11px] text-amber-950">
          <strong>No Automatic Financial Liability:</strong> Sponsoring a member confirms{' '}
          <em>&quot;I know this member and support their participation in this contribution cycle.&quot;</em>{' '}
          It does not make the sponsor financially liable. Any genuine guarantor liability must be separately agreed and legally documented.
        </div>

        {isAdmin && (
          <form onSubmit={handleRequest} className="space-y-3">
            <div className="space-y-1.5">
              <Label>Select Trusted Existing Member as Sponsor</Label>
              <Select value={sponsorUserId} onValueChange={setSponsorUserId}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose a group member" />
                </SelectTrigger>
                <SelectContent>
                  {eligibleSponsors.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.display_name || 'Group Member'}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <Button type="submit" size="sm" disabled={isPending || !sponsorUserId}>
                {isPending && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
                {hasSponsor ? 'Change Requested Sponsor' : 'Request Sponsor Confirmation'}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function PendingSponsorRequestsBanner({
  groupId,
  requests,
  memberMap,
}: {
  groupId: string;
  requests: RotationalSlot[];
  memberMap: Map<string, RotationalMember>;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [checkedMap, setCheckedMap] = React.useState<Record<string, boolean>>({});
  const [busySlotId, setBusySlotId] = React.useState<string | null>(null);

  if (requests.length === 0) return null;

  const handleRespond = async (slotId: string, decision: 'confirm' | 'decline') => {
    setBusySlotId(slotId);
    const res = await respondToMemberSponsor({
      groupId,
      slotId,
      decision,
      acceptedStatement: decision === 'confirm' ? Boolean(checkedMap[slotId]) : undefined,
    });
    setBusySlotId(null);

    if (res.error) {
      toast({ variant: 'destructive', title: 'Action failed', description: res.error });
      return;
    }

    toast({
      title: decision === 'confirm' ? 'Sponsorship Confirmed' : 'Sponsor Request Declined',
      description:
        decision === 'confirm'
          ? 'Your social-trust endorsement has been recorded (without automatic financial liability).'
          : 'You declined this sponsorship request.',
    });
    router.refresh();
  };

  return (
    <Card className="border-primary/30 bg-primary/5">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <Handshake className="h-4 w-4 text-primary" />
          Member Sponsor Requests ({requests.length})
        </CardTitle>
        <CardDescription>
          The Admin asked you to endorse a member joining this cycle. Confirming indicates social trust and does not automatically make you financially liable.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-xs">
        {requests.map((slot) => {
          const member = memberMap.get(slot.user_id);
          const isChecked = Boolean(checkedMap[slot.id]);
          const isBusy = busySlotId === slot.id;
          return (
            <div key={slot.id} className="rounded-md border bg-background p-3 space-y-2.5">
              <p className="text-sm font-medium">
                Sponsor Request for{' '}
                <strong>{member?.display_name || 'Group Member'}</strong> (Position #{slot.slot_order})
              </p>
              <div className="flex items-start gap-2">
                <Checkbox
                  id={`sponsor-confirm-${slot.id}`}
                  checked={isChecked}
                  onCheckedChange={(val) =>
                    setCheckedMap((prev) => ({ ...prev, [slot.id]: val === true }))
                  }
                  className="mt-0.5"
                />
                <Label
                  htmlFor={`sponsor-confirm-${slot.id}`}
                  className="text-xs leading-relaxed cursor-pointer"
                >
                  &quot;I know this member and support their participation in this contribution cycle.&quot;{' '}
                  <span className="text-muted-foreground">
                    (This does not automatically make me financially liable.)
                  </span>
                </Label>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  className="h-7 text-xs"
                  disabled={isBusy || !isChecked}
                  onClick={() => handleRespond(slot.id, 'confirm')}
                >
                  {isBusy && <Loader2 className="h-3 w-3 mr-1 animate-spin" />}
                  Confirm Sponsorship
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  disabled={isBusy}
                  onClick={() => handleRespond(slot.id, 'decline')}
                >
                  Decline
                </Button>
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

function ApplyDepositDefaultDialog({
  groupId,
  slot,
  memberName,
  availableDeposit,
  unpaidContribs,
  rounds,
  frequencyNoun,
}: {
  groupId: string;
  slot: RotationalSlot;
  memberName: string;
  availableDeposit: number;
  unpaidContribs: RotationalContribution[];
  rounds: RotationalRound[];
  frequencyNoun: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = React.useState(false);
  const [contributionId, setContributionId] = React.useState(unpaidContribs[0]?.id || '');
  const [reason, setReason] = React.useState('');
  const [isPending, startTransition] = React.useTransition();

  React.useEffect(() => {
    if (open && unpaidContribs.length > 0) {
      setContributionId(unpaidContribs[0].id);
    }
  }, [open, unpaidContribs]);

  const roundMap = new Map(rounds.map((r) => [r.id, r]));

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await applyCommitmentDepositToDefault({
        groupId,
        slotId: slot.id,
        contributionId,
        reason,
      });
      if (res.error) {
        toast({ variant: 'destructive', title: 'Action failed', description: res.error });
      } else {
        toast({
          title: 'Deposit Applied to Default',
          description: `Applied ₦${Number(res.appliedAmount || 0).toLocaleString()} from ${memberName}'s commitment deposit.`,
        });
        setReason('');
        setOpen(false);
        router.refresh();
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs">
          Apply to Default
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Apply Commitment Deposit — {memberName}</DialogTitle>
          <DialogDescription>
            Available security deposit: <strong>₦{availableDeposit.toLocaleString()}</strong>. Select
            the overdue/unpaid round obligation to offset. This creates an audited recovery entry
            and keeps the round ledger transparent.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleApply} className="space-y-4">
          <div className="space-y-1.5">
            <Label>Unpaid Contribution Round</Label>
            <Select value={contributionId} onValueChange={setContributionId}>
              <SelectTrigger>
                <SelectValue placeholder="Select round obligation" />
              </SelectTrigger>
              <SelectContent>
                {unpaidContribs.map((c) => {
                  const r = roundMap.get(c.round_id);
                  const rem = Math.max(0, Number(c.amount_due) - Number(c.amount_paid || 0));
                  return (
                    <SelectItem key={c.id} value={c.id}>
                      {frequencyNoun} {r?.round_number ?? '?'} — ₦{rem.toLocaleString()} remaining
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="default-reason">Default Recovery Note (Optional)</Label>
            <Input
              id="default-reason"
              placeholder="e.g. Missed Round 2 deadline after warning"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isPending || !contributionId}>
              {isPending && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
              Apply Deposit Buffer
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function deriveContributionObligation(
  contrib: RotationalContribution,
  pendingClaims: RotationalPaymentClaim[],
  deadlineDate: string,
  todayISO: string,
  gracePeriodDays = 3,
  defaultRecord?: RotationalDefaultRecord,
  cycleLateFeeAmount = 0
) {
  const paidAmount = Number(contrib.amount_paid || 0);
  const amountDue = Number(contrib.amount_due || 0);
  const remaining = Math.max(0, amountDue - paidAmount);
  const isConfirmed =
    contrib.status === 'confirmed' || contrib.status === 'paid' || remaining <= 0.01;
  const hasPendingClaim =
    pendingClaims.length > 0 ||
    contrib.status === 'verification_pending' ||
    contrib.status === 'payment_submitted';
  const isPartiallyPaid = !isConfirmed && paidAmount > 0;
  const isPastDeadline = Boolean(deadlineDate && todayISO > deadlineDate);
  const isOverdue = !isConfirmed && !hasPendingClaim && isPastDeadline;

  let daysPastDeadline = 0;
  if (isPastDeadline && deadlineDate) {
    const deadlineMs = Date.parse(`${deadlineDate.split('T')[0]}T00:00:00Z`);
    const todayMs = Date.parse(`${todayISO}T00:00:00Z`);
    if (!Number.isNaN(deadlineMs) && !Number.isNaN(todayMs)) {
      daysPastDeadline = Math.max(0, Math.round((todayMs - deadlineMs) / 86400000));
    }
  }
  const safeGrace = Math.max(0, gracePeriodDays);
  const inGracePeriod = isOverdue && daysPastDeadline <= safeGrace;
  const graceDaysLeft = inGracePeriod ? Math.max(0, safeGrace - daysPastDeadline) : 0;
  const isEscalationReady = isOverdue && daysPastDeadline > safeGrace;

  const defaultStage = deriveDefaultStage({
    remainingAmount: isConfirmed ? 0 : remaining,
    daysPastDeadline,
    gracePeriodDays: safeGrace,
    isPastDeadline,
    defaultStatus: defaultRecord?.status,
  });

  // Flat, non-compounding penalty kept strictly separate from original debt
  const lateFee =
    !isConfirmed && remaining > 0.01 && defaultStage.lateFeeApplies
      ? Math.max(0, Number(defaultRecord?.late_fee_applied ?? cycleLateFeeAmount))
      : 0;

  const statusLabel: 'Paid' | 'Verification Pending' | 'Overdue' | 'Partially Paid' | 'Pending' =
    isConfirmed
      ? 'Paid'
      : hasPendingClaim
      ? 'Verification Pending'
      : isOverdue
      ? 'Overdue'
      : isPartiallyPaid
      ? 'Partially Paid'
      : 'Pending';

  return {
    paidAmount,
    amountDue,
    remaining,
    lateFee,
    defaultStage,
    isConfirmed,
    hasPendingClaim,
    isPartiallyPaid,
    isOverdue,
    daysPastDeadline,
    inGracePeriod,
    graceDaysLeft,
    isEscalationReady,
    defaultRecord,
    statusLabel,
  };
}

function RecordDefaultDialog({
  groupId,
  contributionId,
  memberName,
  roundLabel,
  amountOwed,
  lateFeeAmount = 0,
  graceDays,
  existingDefault,
}: {
  groupId: string;
  contributionId: string;
  memberName: string;
  roundLabel: string;
  amountOwed: number;
  lateFeeAmount?: number;
  graceDays: number;
  existingDefault?: RotationalDefaultRecord;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = React.useState(false);
  const [notes, setNotes] = React.useState(existingDefault?.notes || '');
  const [selectedStageStatus, setSelectedStageStatus] = React.useState<
    'defaulted' | 'group_notified' | 'dispute_resolution' | 'formal_recovery' | 'resolved'
  >(() => {
    const cur = existingDefault?.status;
    if (cur === 'group_notified' || cur === 'dispute_resolution' || cur === 'formal_recovery' || cur === 'resolved') {
      return cur;
    }
    if (cur === 'recovery_in_progress') return 'dispute_resolution';
    return 'group_notified';
  });
  const [isPending, startTransition] = React.useTransition();

  const appliedFee = Math.max(0, Number(existingDefault?.late_fee_applied ?? lateFeeAmount));

  const handleEscalate = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = existingDefault
        ? await updateDefaultResolution({
            groupId,
            defaultId: existingDefault.id,
            status: selectedStageStatus,
            notes,
          })
        : await recordRotationalDefault({
            groupId,
            contributionId,
            notes,
          });
      if (res.error) {
        toast({ variant: 'destructive', title: 'Action failed', description: res.error });
      } else {
        toast({
          title: existingDefault ? 'Default Stage Updated' : 'Stage 3 · Default Recorded',
          description: existingDefault
            ? `Updated default status (${selectedStageStatus.replace(/_/g, ' ')}) for ${memberName}.`
            : `Recorded ₦${amountOwed.toLocaleString()} original contribution debt for ${memberName} (${roundLabel}). Obligations remain permanently active.`,
        });
        setOpen(false);
        router.refresh();
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="destructive" size="sm" className="h-7 px-2.5 text-xs">
          {existingDefault ? 'Advance Stage / Manage' : 'Mark Defaulted (Stage 3)'}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {existingDefault ? 'Default Enforcement Stages' : 'Mark Contribution Defaulted'} — {memberName}
          </DialogTitle>
          <DialogDescription>
            {roundLabel} · Grace period: {graceDays} day(s). Recording or advancing a default keeps all obligations open without removing the member or erasing subsequent rounds.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleEscalate} className="space-y-4">
          <div className="rounded-md border bg-muted/30 p-3 text-xs space-y-1">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Original Contribution Debt:</span>
              <span className="font-semibold">₦{amountOwed.toLocaleString()}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Agreed Flat Late Fee (Non-Compounding):</span>
              <span className="font-semibold">₦{appliedFee.toLocaleString()}</span>
            </div>
            {appliedFee > 0 && (
              <div className="flex justify-between pt-1 border-t">
                <span className="font-medium text-foreground">Total Settlement Reference:</span>
                <span className="font-bold text-destructive">
                  ₦{(amountOwed + appliedFee).toLocaleString()}
                </span>
              </div>
            )}
          </div>

          {existingDefault && (
            <div className="space-y-1.5">
              <Label>Default Enforcement Stage</Label>
              <Select
                value={selectedStageStatus}
                onValueChange={(v) => setSelectedStageStatus(v as typeof selectedStageStatus)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="defaulted">Stage 3 · Grace Expired (Defaulted)</SelectItem>
                  <SelectItem value="group_notified">Stage 4 · Notify Admin &amp; Group</SelectItem>
                  <SelectItem value="dispute_resolution">
                    Stage 5 · Group Dispute Resolution
                  </SelectItem>
                  <SelectItem value="formal_recovery">
                    Stage 6 · Refusal — Formal Recovery Status
                  </SelectItem>
                  <SelectItem value="resolved">Resolved / Debt Recovered</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="default-escalation-notes">Resolution / Dispute Procedure Notes</Label>
            <Input
              id="default-escalation-notes"
              placeholder="e.g. Missed 3-day grace period; notified group & initiated formal recovery"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive" disabled={isPending}>
              {isPending && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
              {existingDefault ? 'Update Default Stage' : 'Record Default (Stage 3)'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function GrantExtensionDialog({
  groupId,
  contributionId,
  memberName,
  roundLabel,
}: {
  groupId: string;
  contributionId: string;
  memberName: string;
  roundLabel: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = React.useState(false);
  const [extraDays, setExtraDays] = React.useState('3');
  const [reason, setReason] = React.useState('');
  const [isPending, startTransition] = React.useTransition();

  const handleGrant = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await grantContributionGraceExtension({
        groupId,
        contributionId,
        extraDays: parseInt(extraDays || '3', 10) || 3,
        reason,
      });
      if (res?.error) {
        toast({ variant: 'destructive', title: 'Could not grant extension', description: res.error });
        return;
      }
      toast({
        title: 'Extension Granted',
        description: `Extended ${memberName}'s ${roundLabel} payment window until ${res?.extendedDeadline || 'updated deadline'}.`,
      });
      setOpen(false);
      router.refresh();
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs">
          <Clock className="h-3 w-3 mr-1" />
          Grant Extension
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleGrant} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Grant Payment Extension — {memberName}</DialogTitle>
            <DialogDescription>
              Grant additional grace days for {roundLabel} and record this extension in the group audit trail.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Additional Grace Days</Label>
              <Select value={extraDays} onValueChange={setExtraDays}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">+1 day</SelectItem>
                  <SelectItem value="2">+2 days</SelectItem>
                  <SelectItem value="3">+3 days</SelectItem>
                  <SelectItem value="5">+5 days</SelectItem>
                  <SelectItem value="7">+7 days</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Reason / Note (optional)</Label>
              <Input
                placeholder="e.g. Member requested 3-day bank transfer clearance window"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
              Confirm Extension
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function MemberObligationDialog({
  member,
  isSelf,
  slot,
  frequency,
  frequencyNoun,
  rounds,
  contributions,
  paymentClaims,
  todayISO,
  onSelectRound,
}: {
  member: RotationalMember;
  isSelf: boolean;
  slot: RotationalSlot;
  frequency: RotationalFrequency;
  frequencyNoun: string;
  rounds: RotationalRound[];
  contributions: RotationalContribution[];
  paymentClaims: RotationalPaymentClaim[];
  todayISO: string;
  onSelectRound: (roundNumber: number) => void;
}) {
  const [open, setOpen] = React.useState(false);

  const contribByRoundId = new Map(contributions.map((c) => [c.round_id, c]));
  const rows = rounds.map((round) => {
    const contrib = contribByRoundId.get(round.id);
    const pendingClaims = contrib
      ? paymentClaims.filter(
          (c) => c.contribution_id === contrib.id && c.status === 'verification_pending'
        )
      : [];
    const deadline = round.contribution_deadline || round.due_date;
    const derived = contrib
      ? deriveContributionObligation(contrib, pendingClaims, deadline, todayISO)
      : {
          paidAmount: 0,
          amountDue: Number(round.expected_total || 0),
          remaining: 0,
          isConfirmed: false,
          hasPendingClaim: false,
          isPartiallyPaid: false,
          isOverdue: false,
          statusLabel: 'Pending' as const,
        };

    return {
      round,
      periodLabel: formatPeriodHeading(round.due_date, frequency),
      ...derived,
    };
  });

  const totalExpected = rows.reduce((s, r) => s + r.amountDue, 0);
  const totalPaid = rows.reduce((s, r) => s + r.paidAmount, 0);
  const totalRemaining = rows.reduce((s, r) => s + r.remaining, 0);
  const overdueCount = rows.filter((r) => r.isOverdue).length;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs">
          History
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {isSelf ? 'Your' : `${member.display_name || 'Member'}'s`} Contribution History
          </DialogTitle>
          <DialogDescription>
            Collection slot #{slot.slot_order} ({slot.has_collected ? 'Already Collected' : 'Scheduled'}) ·
            Remaining obligation: ₦{totalRemaining.toLocaleString()} of ₦{totalExpected.toLocaleString()}
          </DialogDescription>
        </DialogHeader>

        {slot.has_collected && totalRemaining > 0 && (
          <div className="rounded-md border border-amber-500/40 bg-amber-50 p-3 text-xs text-amber-900">
            <strong>Obligation Active After Payout:</strong>{' '}
            {isSelf ? 'You have' : `${member.display_name || 'This member'} has`} already received
            the Round {slot.slot_order} payout, and must still contribute ₦
            {totalRemaining.toLocaleString()} across remaining rounds.
            {overdueCount > 0 ? ` Currently ${overdueCount} round(s) overdue.` : ''}
          </div>
        )}

        <div className="grid grid-cols-3 gap-2 rounded-lg border bg-muted/20 p-3 text-xs">
          <div>
            <p className="text-muted-foreground">Total Obligated</p>
            <p className="font-semibold text-sm">₦{totalExpected.toLocaleString()}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Total Paid</p>
            <p className="font-semibold text-sm text-primary">₦{totalPaid.toLocaleString()}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Remaining</p>
            <p className="font-semibold text-sm">₦{totalRemaining.toLocaleString()}</p>
          </div>
        </div>

        <div className="max-h-72 overflow-y-auto rounded-md border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-muted/70 text-xs uppercase text-muted-foreground border-b">
              <tr className="text-left">
                <th className="py-2 px-3">{frequencyNoun}</th>
                <th className="py-2 px-3">Expected</th>
                <th className="py-2 px-3">Paid</th>
                <th className="py-2 px-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((row) => (
                <tr
                  key={row.round.id}
                  onClick={() => {
                    onSelectRound(row.round.round_number);
                    setOpen(false);
                  }}
                  className="cursor-pointer hover:bg-muted/40 transition-colors"
                >
                  <td className="py-2 px-3">
                    <div className="font-medium">{row.periodLabel}</div>
                    <div className="text-xs text-muted-foreground">
                      {frequencyNoun} {row.round.round_number}
                      {row.round.round_number === slot.slot_order ? ' (Collection Round)' : ''}
                    </div>
                  </td>
                  <td className="py-2 px-3">₦{row.amountDue.toLocaleString()}</td>
                  <td className="py-2 px-3">₦{row.paidAmount.toLocaleString()}</td>
                  <td className="py-2 px-3">
                    <Badge
                      variant={
                        row.statusLabel === 'Overdue'
                          ? 'destructive'
                          : row.statusLabel === 'Paid'
                          ? 'outline'
                          : 'secondary'
                      }
                      className={
                        row.statusLabel === 'Paid'
                          ? 'text-primary border-primary/30'
                          : row.statusLabel === 'Partially Paid'
                          ? 'bg-amber-100 text-amber-800 border-amber-300'
                          : row.statusLabel === 'Verification Pending'
                          ? 'bg-blue-50 text-blue-700 border-blue-300'
                          : ''
                      }
                    >
                      {row.statusLabel}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function RotationalGroupView({
  groupId,
  groupName,
  currentUserId,
  senderPhoneNumber,
  isAdmin,
  members,
  cycle,
  slots,
  rounds,
  contributions,
  paymentClaims = [],
  orderHistory = [],
  defaults = [],
  reliabilityRecords = {},
  riskSummary,
  myPayoutAccount = null,
  myPayoutAccounts = [],
  registeredPayoutUserIds = [],
  turnPayoutAccount = null,
  payoutAccountAccessLogs = [],
  payoutAccessLogs = [],
  commitmentDeclarations = [],
  defaultResolutions = [],
  pendingPayoutOtpRequests = [],
}: {
  groupId: string;
  groupName: string;
  currentUserId: string;
  senderPhoneNumber?: string | null;
  isAdmin: boolean;
  members: RotationalMember[];
  cycle: RotationalCycle;
  slots: RotationalSlot[];
  rounds: RotationalRound[];
  contributions: RotationalContribution[];
  paymentClaims?: RotationalPaymentClaim[];
  orderHistory?: RotationalOrderChange[];
  defaults?: RotationalDefaultRecord[];
  reliabilityRecords?: Record<string, MemberReliabilityRecord>;
  riskSummary?: { withCompletedHistory: number; withoutHistory: number };
  myPayoutAccount?: MemberPayoutAccount | null;
  myPayoutAccounts?: MemberPayoutAccount[];
  registeredPayoutUserIds?: string[];
  turnPayoutAccount?: MemberPayoutAccount | null;
  payoutAccountAccessLogs?: PayoutAccountAccessLog[];
  payoutAccessLogs?: StandardPayoutAccessLog[];
  commitmentDeclarations?: MemberCommitmentDeclaration[];
  defaultResolutions?: DefaultResolutionRecord[];
  pendingPayoutOtpRequests?: PendingPayoutOtpRequest[];
}) {
  const [activeDashboardSection, setActiveDashboardSection] = React.useState<
    'overview' | 'payouts' | 'defaults'
  >('overview');
  const [revealedOwnAccount, setRevealedOwnAccount] = React.useState<MemberPayoutAccount | null>(null);
  const [isRevealingOwnAccount, startRevealOwnAccountTransition] = React.useTransition();
  const [isDispatchingOtp, startDispatchOtpTransition] = React.useTransition();
  const router = useRouter();
  const { toast } = useToast();
  const [isSavingOrder, startSaveTransition] = React.useTransition();
  const [isConfirming, startConfirmTransition] = React.useTransition();
  const [isStarting, startCycleTransition] = React.useTransition();
  const [isClosingCycle, startCloseTransition] = React.useTransition();
  const [isDepositPending, startDepositTransition] = React.useTransition();
  const [isUpdatingEarlyRule, startEarlyRuleTransition] = React.useTransition();
  const [isRevealingPayout, startRevealTransition] = React.useTransition();
  const [dragIndex, setDragIndex] = React.useState<number | null>(null);
  const [agreedToObligation, setAgreedToObligation] = React.useState(false);
  const [acceptedCommitmentDeclaration, setAcceptedCommitmentDeclaration] = React.useState(false);
  const [revealedRoundAccount, setRevealedRoundAccount] = React.useState<{
    roundId: string;
    account: MemberPayoutAccount;
  } | null>(null);
  const [earlyPolicyDraft, setEarlyPolicyDraft] = React.useState<EarlySlotPolicy>(
    cycle.early_slot_policy || 'open_to_all'
  );
  const [earlyCutoffDraft, setEarlyCutoffDraft] = React.useState<number>(
    normalizeEarlySlotCutoff(cycle.early_slot_cutoff, Number(cycle.target_members || members.length || 10))
  );

  React.useEffect(() => {
    setEarlyPolicyDraft(cycle.early_slot_policy || 'open_to_all');
    setEarlyCutoffDraft(
      normalizeEarlySlotCutoff(
        cycle.early_slot_cutoff,
        Number(cycle.target_members || members.length || 10)
      )
    );
  }, [cycle.early_slot_policy, cycle.early_slot_cutoff, cycle.target_members, members.length]);

  const depositExpectedAmount = Math.max(0, Number(cycle.commitment_deposit_amount || 0));
  const registeredPayoutSet = React.useMemo(
    () => new Set(registeredPayoutUserIds),
    [registeredPayoutUserIds]
  );
  const mySponsorRequests = React.useMemo(
    () =>
      slots.filter(
        (s) => s.sponsor_user_id === currentUserId && s.sponsor_status === 'requested'
      ),
    [slots, currentUserId]
  );
  const declarationByUserId = React.useMemo(() => {
    const map = new Map<string, MemberCommitmentDeclaration>();
    slots.forEach((s) => {
      if (s.confirmed && s.confirmed_at) {
        map.set(s.user_id, {
          cycle_id: cycle.id,
          user_id: s.user_id,
          agreed_amount: Number(cycle.contribution_amount || 0),
          collection_position: s.slot_order,
          agreement_version: s.agreement_version || CONTRIBUTION_AGREEMENT_VERSION,
          accepted_at: s.confirmed_at,
        });
      }
    });
    commitmentDeclarations.forEach((decl) => {
      map.set(decl.user_id, decl);
    });
    return map;
  }, [commitmentDeclarations, slots, cycle.id, cycle.contribution_amount]);
  const canViewIndividualHistory = cycle.history_visibility !== 'hidden';
  const computedWithHistory = members.filter(
    (m) => (reliabilityRecords[m.id]?.completedCycles || 0) > 0
  ).length;
  const resolvedRiskSummary = riskSummary || {
    withCompletedHistory: computedWithHistory,
    withoutHistory: Math.max(0, members.length - computedWithHistory),
  };

  const memberMap = React.useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members]
  );

  const initialOrderedIds = React.useMemo(() => {
    if (slots.length > 0) {
      const slotIds = slots.map((s) => s.user_id).filter((id) => memberMap.has(id));
      const missing = members.map((m) => m.id).filter((id) => !slotIds.includes(id));
      return [...slotIds, ...missing];
    }
    return members.map((m) => m.id);
  }, [slots, members, memberMap]);

  const [orderedIds, setOrderedIds] = React.useState<string[]>(initialOrderedIds);

  React.useEffect(() => {
    setOrderedIds(initialOrderedIds);
  }, [initialOrderedIds]);

  const [selectedRoundNumber, setSelectedRoundNumber] = React.useState<number>(
    cycle.current_round || 1
  );

  React.useEffect(() => {
    setSelectedRoundNumber(cycle.current_round || 1);
  }, [cycle.current_round]);

  const frequencyNoun = getFrequencyNoun(cycle.frequency);
  const frequencyLabel = getFrequencyLabel(cycle.frequency, cycle.custom_interval_days);
  const contributionAmount = Number(cycle.contribution_amount);

  const moveOrder = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= orderedIds.length) return;
    const next = [...orderedIds];
    [next[index], next[target]] = [next[target], next[index]];
    setOrderedIds(next);
  };

  const assignPosition = (fromIndex: number, targetPositionOneBased: number) => {
    const toIndex = targetPositionOneBased - 1;
    if (toIndex < 0 || toIndex >= orderedIds.length || fromIndex === toIndex) return;
    const next = [...orderedIds];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    setOrderedIds(next);
  };

  const randomizeOrder = () => {
    const next = [...orderedIds];
    for (let i = next.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [next[i], next[j]] = [next[j], next[i]];
    }
    setOrderedIds(next);
  };

  const handleSaveOrder = () => {
    startSaveTransition(async () => {
      const res = await saveRotationalOrder(groupId, orderedIds);
      if (res.error) {
        toast({ variant: 'destructive', title: 'Could not save order', description: res.error });
      } else {
        toast({
          title: 'Collection Order Saved',
          description: 'Members can now review and confirm their assigned positions.',
        });
        router.refresh();
      }
    });
  };

  const handleConfirmPosition = () => {
    if (!agreedToObligation || !acceptedCommitmentDeclaration) {
      toast({
        variant: 'destructive',
        title: 'Commitment declaration required',
        description:
          'Please accept both the Rotational Contribution Commitment declaration and all participation terms before confirming.',
      });
      return;
    }

    startConfirmTransition(async () => {
      const res = await confirmRotationalSlot(
        groupId,
        agreedToObligation,
        CONTRIBUTION_AGREEMENT_VERSION,
        acceptedCommitmentDeclaration
      );
      if (res.error) {
        toast({ variant: 'destructive', title: 'Confirmation failed', description: res.error });
      } else {
        toast({
          title: 'Commitment Declaration Recorded',
          description: 'Your Rotational Contribution Commitment and position have been confirmed.',
        });
        router.refresh();
      }
    });
  };

  const handleStartCycle = () => {
    startCycleTransition(async () => {
      const res = await startRotationalCycle(groupId);
      if (res.error) {
        toast({ variant: 'destructive', title: 'Cannot activate cycle', description: res.error });
      } else {
        toast({
          title: 'Contribution Cycle Activated!',
          description: `Generated ${orderedIds.length} rounds (${getDurationLabel(orderedIds.length, cycle.frequency, cycle.custom_interval_days)}).`,
        });
        router.refresh();
      }
    });
  };

  const handleSaveEarlyPolicy = () => {
    startEarlyRuleTransition(async () => {
      const res = await updateEarlySlotPolicy({
        groupId,
        earlySlotPolicy: earlyPolicyDraft,
        earlySlotCutoff: earlyCutoffDraft,
      });
      if (res.error) {
        toast({ variant: 'destructive', title: 'Could not update rule', description: res.error });
      } else {
        toast({
          title: 'Early Collection Rule Saved',
          description: 'Updated eligibility requirements for early collection positions.',
        });
        router.refresh();
      }
    });
  };

  const handleRevealRoundAccount = (roundId: string) => {
    startRevealTransition(async () => {
      const res = await accessActiveRoundPayoutAccount({ groupId, roundId });
      if (res?.error) {
        toast({
          variant: 'destructive',
          title: 'Cannot access payout details',
          description: res.error,
        });
        return;
      }
      if (res?.account) {
        setRevealedRoundAccount({
          roundId,
          account: res.account as MemberPayoutAccount,
        });
        toast({
          title: 'Payout Details Unlocked',
          description: 'Access recorded in the Payout Account Visibility Log.',
        });
        router.refresh();
      }
    });
  };

  const handleDepositAction = (
    slotId: string,
    mode: 'submit' | 'verify_held',
    amount?: number
  ) => {
    startDepositTransition(async () => {
      const res = await recordCommitmentDeposit({
        groupId,
        slotId,
        mode,
        amount,
      });
      if (res.error) {
        toast({ variant: 'destructive', title: 'Deposit update failed', description: res.error });
      } else {
        toast({
          title: mode === 'submit' ? 'Deposit Confirmation Submitted' : 'Commitment Deposit Verified',
          description:
            mode === 'submit'
              ? 'Your commitment deposit submission is awaiting Admin verification.'
              : 'Commitment deposit marked as Held in group security buffer.',
        });
        router.refresh();
      }
    });
  };

  const handleRefundDeposits = (slotId?: string) => {
    startDepositTransition(async () => {
      const res = await refundCommitmentDeposits({ groupId, slotId });
      if (res.error) {
        toast({ variant: 'destructive', title: 'Could not return deposits', description: res.error });
      } else {
        toast({
          title: 'Commitment Deposit Returned',
          description: slotId
            ? 'Returned held deposit to member.'
            : `Returned held deposits for ${res.refundedCount} member(s).`,
        });
        router.refresh();
      }
    });
  };

  // Draft Setup View (Steps 2, 3 & 4)
  if (cycle.status === 'draft') {
    const memberCount = members.length;
    const requiredMembers = Math.max(2, Number(cycle.target_members || memberCount || 2));
    const totalRoundsPreview = Math.max(memberCount, requiredMembers);
    const poolPerRound = contributionAmount * totalRoundsPreview;

    const savedOrderString = slots.map((s) => s.user_id).join(',');
    const currentOrderString = orderedIds.join(',');
    const orderSaved = slots.length === memberCount && savedOrderString === currentOrderString;
    const confirmedCount = slots.filter((s) => s.confirmed).length;
    const allConfirmed = orderSaved && slots.length >= requiredMembers && confirmedCount === slots.length;
    const depositsHeldCount =
      depositExpectedAmount > 0
        ? slots.filter(
            (s) =>
              s.deposit_status === 'held' &&
              Number(s.deposit_paid || 0) >= depositExpectedAmount - 0.01
          ).length
        : slots.length;
    const allDepositsHeld =
      depositExpectedAmount <= 0 || (slots.length > 0 && depositsHeldCount === slots.length);
    const guarantorsConfirmedCount = slots.filter(
      (s) => s.guarantor_status === 'confirmed'
    ).length;
    const allGuarantorsConfirmed =
      !cycle.require_guarantor || (slots.length > 0 && guarantorsConfirmedCount === slots.length);
    const earlyPolicyInfo = getEarlySlotPolicyInfo(
      cycle.early_slot_policy,
      cycle.early_slot_cutoff,
      totalRoundsPreview
    );
    const earlyEligibilityIssues = slots.filter((s) => {
      const rec = reliabilityRecords[s.user_id];
      const check = evaluateEarlySlotEligibility({
        policy: earlyPolicyInfo.policy,
        cutoff: earlyPolicyInfo.cutoff,
        totalMembers: totalRoundsPreview,
        slotOrder: s.slot_order,
        completedCycles: rec?.completedCycles ?? 0,
        defaultedCycles: rec?.defaultedCycles ?? 0,
        guarantorStatus: s.guarantor_status,
      });
      return !check.eligible;
    });
    const allEarlyEligible = earlyEligibilityIssues.length === 0;
    const protectionSummary = getProtectionSummary(cycle);
    const mySlot = slots.find((s) => s.user_id === currentUserId);
    const myProjectedDates = mySlot
      ? computeRoundDates({
          startDateISO: cycle.start_date,
          roundNumber: mySlot.slot_order,
          frequency: cycle.frequency,
          customIntervalDays: cycle.custom_interval_days,
          deadlineDay: cycle.deadline_day,
          payoutDay: cycle.payout_day,
          payoutOffsetDays: cycle.payout_offset_days,
        })
      : null;

    const slotByUserId = new Map(slots.map((s) => [s.user_id, s]));

    return (
      <div className="space-y-6">
        {cycle.description && (
          <p className="text-muted-foreground">{cycle.description}</p>
        )}

        <div className="grid gap-4 sm:grid-cols-4">
          <Card>
            <CardContent className="pt-6">
              <p className="text-xs text-muted-foreground">Members Joined (Step 2)</p>
              <p className="text-2xl font-bold">
                {memberCount} / {requiredMembers}
              </p>
              <p className="text-xs text-muted-foreground">
                {memberCount >= requiredMembers ? 'All members joined' : 'Open for invites'}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-6">
              <p className="text-xs text-muted-foreground">Contribution</p>
              <p className="text-2xl font-bold">₦{contributionAmount.toLocaleString()}</p>
              <p className="text-xs text-muted-foreground">{frequencyLabel}</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-6">
              <p className="text-xs text-muted-foreground">Pool Per {frequencyNoun}</p>
              <p className="text-2xl font-bold text-primary">₦{poolPerRound.toLocaleString()}</p>
              <p className="text-xs text-muted-foreground">{totalRoundsPreview} rounds</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-6">
              <p className="text-xs text-muted-foreground">Member Confirmations</p>
              <p className="text-2xl font-bold">
                {confirmedCount} / {slots.length || requiredMembers}
              </p>
              <p className="text-xs text-muted-foreground">Required before start</p>
            </CardContent>
          </Card>
        </div>

        {memberCount < requiredMembers && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-50 p-4 text-sm text-amber-900">
            <span>
              <strong>Step 2 in progress:</strong> {memberCount} of {requiredMembers} members have joined. Invite the remaining {requiredMembers - memberCount} member(s) before activating the cycle.
            </span>
            {isAdmin && (
              <Button asChild size="sm" variant="outline">
                <Link href={`/groups/${groupId}/add-members`}>
                  <UserPlus className="h-4 w-4 mr-1.5" />
                  Invite Members
                </Link>
              </Button>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card px-4 py-3 text-xs sm:text-sm">
          <div className="flex items-start gap-2.5">
            <Landmark className="h-4 w-4 text-primary flex-shrink-0 mt-0.5" />
            <div>
              <p className="font-medium text-foreground">
                {myPayoutAccount
                  ? `Payout Account Registered: ${myPayoutAccount.bank_name} (${maskAccountNumber(myPayoutAccount.account_number)})`
                  : 'Private Payout Account (Guest & Member Ready)'}
              </p>
              <p className="text-xs text-muted-foreground">
                {myPayoutAccount
                  ? 'Your bank details are private and will only be revealed on your scheduled collection turn.'
                  : 'Register where you want to receive your payout without creating a full account. Only revealed on your scheduled turn.'}
              </p>
            </div>
          </div>
          <RegisterPayoutAccountDialog
            groupId={groupId}
            existingAccount={myPayoutAccount}
            registeredPhoneNumber={senderPhoneNumber}
          />
        </div>

        <PendingSponsorRequestsBanner
          groupId={groupId}
          requests={mySponsorRequests}
          memberMap={memberMap}
        />

        {/* Step 3: Set Collection Order */}
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-primary mb-1">
                  Step 3 of 4
                </p>
                <CardTitle>Set Collection Order</CardTitle>
                <CardDescription>
                  Drag and drop, select a position number, or randomize to decide who collects 1st, 2nd, 3rd...
                </CardDescription>
              </div>
              {isAdmin && orderedIds.length > 1 && (
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={randomizeOrder}>
                    <Shuffle className="h-4 w-4 mr-1.5" />
                    Randomize
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleSaveOrder}
                    disabled={isSavingOrder || orderSaved}
                  >
                    {isSavingOrder ? (
                      <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                    ) : (
                      <Save className="h-4 w-4 mr-1.5" />
                    )}
                    {orderSaved ? 'Order Saved' : 'Save Order'}
                  </Button>
                </div>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="rounded-lg border border-amber-500/40 bg-amber-50 p-3 text-xs text-amber-900 flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" />
              <span>
                <strong>Important Position Warning:</strong> Members scheduled in early rounds (#1,
                #2, #3...) receive their pool early, but their contribution obligations continue for
                all {totalRoundsPreview} rounds. Collecting early never cancels remaining
                contributions.
              </span>
            </div>

            {isAdmin && (
              <div className="rounded-lg border bg-muted/20 p-3 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-sm">Early Collection Position Eligibility</p>
                    <p className="text-muted-foreground">
                      Let early positions (#1–#N) be open to all or require extra group conditions without forcing later collectors into extra steps.
                    </p>
                  </div>
                  <Badge variant="outline">{earlyPolicyInfo.shortLabel}</Badge>
                </div>
                <div className="flex flex-wrap items-end gap-2">
                  <div className="flex-1 min-w-[220px] space-y-1">
                    <Label className="text-[11px]">Early Position Rule</Label>
                    <Select
                      value={earlyPolicyDraft}
                      onValueChange={(v) => setEarlyPolicyDraft(v as EarlySlotPolicy)}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {EARLY_SLOT_POLICY_OPTIONS.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {earlyPolicyDraft !== 'open_to_all' && (
                    <div className="w-28 space-y-1">
                      <Label className="text-[11px]">Rounds (#1 to)</Label>
                      <Input
                        type="number"
                        min={1}
                        max={Math.max(1, totalRoundsPreview - 1)}
                        value={earlyCutoffDraft}
                        onChange={(e) =>
                          setEarlyCutoffDraft(
                            Math.max(1, parseInt(e.target.value || '1', 10) || 1)
                          )
                        }
                        className="h-8 text-xs"
                      />
                    </div>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs"
                    disabled={isUpdatingEarlyRule}
                    onClick={handleSaveEarlyPolicy}
                  >
                    {isUpdatingEarlyRule && <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />}
                    Apply Rule
                  </Button>
                </div>
              </div>
            )}

            <ul className="space-y-2">
              {orderedIds.map((memberId, index) => {
                const member = memberMap.get(memberId);
                if (!member) return null;
                const slot = slotByUserId.get(memberId);
                const memberReliability = reliabilityRecords[memberId];
                const earlyCheck = evaluateEarlySlotEligibility({
                  policy: earlyPolicyInfo.policy,
                  cutoff: earlyPolicyInfo.cutoff,
                  totalMembers: totalRoundsPreview,
                  slotOrder: index + 1,
                  completedCycles: memberReliability?.completedCycles ?? 0,
                  defaultedCycles: memberReliability?.defaultedCycles ?? 0,
                  guarantorStatus: slot?.guarantor_status,
                });
                return (
                  <li
                    key={memberId}
                    draggable={isAdmin}
                    onDragStart={() => setDragIndex(index)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragIndex !== null && dragIndex !== index) {
                        assignPosition(dragIndex, index + 1);
                      }
                      setDragIndex(null);
                    }}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-background p-3 ${
                      isAdmin ? 'cursor-grab active:cursor-grabbing' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      {isAdmin && <GripVertical className="h-4 w-4 text-muted-foreground" />}
                      <Badge variant="outline" className="font-mono">
                        #{index + 1}
                      </Badge>
                      <Avatar className="h-8 w-8">
                        <AvatarImage src={member.avatar_url || undefined} />
                        <AvatarFallback>{getInitials(member.display_name)}</AvatarFallback>
                      </Avatar>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-medium">
                            {member.id === currentUserId ? 'You' : member.display_name || 'Group Member'}
                          </p>
                          {canViewIndividualHistory && (
                            <MemberReliabilityDialog
                              memberName={member.display_name || 'Group Member'}
                              isSelf={member.id === currentUserId}
                              record={reliabilityRecords[member.id]}
                            />
                          )}
                          {earlyPolicyInfo.policy !== 'open_to_all' && earlyCheck.isEarlySlot && (
                            <Badge
                              variant="outline"
                              className={
                                earlyCheck.eligible
                                  ? 'text-primary border-primary/30 text-[10px]'
                                  : 'border-amber-500/40 text-amber-800 text-[10px]'
                              }
                            >
                              {earlyCheck.eligible
                                ? 'Early-Slot Qualified'
                                : earlyCheck.needsGuarantorToQualify
                                  ? 'Needs Guarantor / History'
                                  : 'Move to Later Slot'}
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          Collection: ₦{(contributionAmount * memberCount).toLocaleString()} · Bank:{' '}
                          {registeredPayoutSet.has(memberId) ? 'Registered (Hidden)' : 'Hidden'}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {orderSaved && slot && (
                        <>
                          <Badge
                            variant={slot.confirmed ? 'outline' : 'secondary'}
                            className={slot.confirmed ? 'text-primary border-primary/30' : ''}
                          >
                            {slot.confirmed ? 'Confirmed' : 'Awaiting Confirmation'}
                          </Badge>
                          {slot.guarantor_name && slot.guarantor_status !== 'none' && (
                            <Badge
                              variant="outline"
                              className={
                                slot.guarantor_status === 'confirmed'
                                  ? 'text-primary border-primary/30'
                                  : slot.guarantor_status === 'declined'
                                  ? 'text-destructive border-destructive/40'
                                  : 'border-amber-500/40 text-amber-800'
                              }
                            >
                              Guarantor: {slot.guarantor_name} (
                              {slot.guarantor_status === 'confirmed'
                                ? 'Confirmed'
                                : slot.guarantor_status === 'declined'
                                ? 'Declined'
                                : 'Pending'}
                              )
                            </Badge>
                          )}
                          {(isAdmin || memberId === currentUserId) && (
                            <GuarantorDialog
                              groupId={groupId}
                              groupName={groupName}
                              slot={slot}
                              memberName={member.display_name || 'Member'}
                              isSelf={memberId === currentUserId}
                              isAdmin={isAdmin}
                            />
                          )}
                          {slot.sponsor_user_id && slot.sponsor_status !== 'none' && (
                            <Badge
                              variant="outline"
                              className={
                                slot.sponsor_status === 'confirmed'
                                  ? 'text-primary border-primary/30'
                                  : slot.sponsor_status === 'declined'
                                  ? 'text-destructive border-destructive/40'
                                  : 'border-amber-500/40 text-amber-800'
                              }
                            >
                              Sponsor: {memberMap.get(slot.sponsor_user_id)?.display_name || 'Member'} (
                              {slot.sponsor_status === 'confirmed'
                                ? 'Confirmed'
                                : slot.sponsor_status === 'declined'
                                ? 'Declined'
                                : 'Requested'}
                              )
                            </Badge>
                          )}
                          {(isAdmin ||
                            (slot.sponsor_user_id && slot.sponsor_status !== 'none')) && (
                            <MemberSponsorDialog
                              groupId={groupId}
                              slot={slot}
                              memberName={member.display_name || 'Member'}
                              members={members}
                              memberMap={memberMap}
                              isAdmin={isAdmin}
                            />
                          )}
                        </>
                      )}
                      {isAdmin && (
                        <>
                          <Select
                            value={String(index + 1)}
                            onValueChange={(val) => assignPosition(index, parseInt(val, 10))}
                          >
                            <SelectTrigger className="w-24 h-8 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {orderedIds.map((_, posIdx) => (
                                <SelectItem key={posIdx + 1} value={String(posIdx + 1)}>
                                  Pos #{posIdx + 1}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => moveOrder(index, -1)}
                            disabled={index === 0}
                          >
                            <ArrowUp className="h-4 w-4" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => moveOrder(index, 1)}
                            disabled={index === orderedIds.length - 1}
                          >
                            <ArrowDown className="h-4 w-4" />
                          </Button>
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>

        {/* Step 4: Review Contribution Agreement & Confirm */}
        <Card>
          <CardHeader>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary mb-1">
              Step 4 of 4
            </p>
            <CardTitle>{groupName} – Contribution Agreement</CardTitle>
            <CardDescription>
              All members review their position, deadlines, and total commitment before the Admin activates the cycle.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid sm:grid-cols-2 gap-3 rounded-lg border bg-muted/20 p-4 text-sm">
              <div>
                <span className="text-muted-foreground">Total members:</span>{' '}
                <strong>{requiredMembers}</strong>
              </div>
              <div>
                <span className="text-muted-foreground">Individual contribution:</span>{' '}
                <strong>₦{contributionAmount.toLocaleString()}</strong>
              </div>
              <div>
                <span className="text-muted-foreground">Pool per {frequencyNoun.toLowerCase()}:</span>{' '}
                <strong className="text-primary">₦{poolPerRound.toLocaleString()}</strong>
              </div>
              <div>
                <span className="text-muted-foreground">Frequency:</span>{' '}
                <strong>{frequencyLabel}</strong>
              </div>
              {cycle.deadline_day && (
                <div>
                  <span className="text-muted-foreground">Contribution deadline:</span>{' '}
                  <strong>Day {cycle.deadline_day} of period</strong>
                </div>
              )}
              {cycle.payout_day ? (
                <div>
                  <span className="text-muted-foreground">Payout date:</span>{' '}
                  <strong>Day {cycle.payout_day} of period</strong>
                </div>
              ) : (
                <div>
                  <span className="text-muted-foreground">Payout timing:</span>{' '}
                  <strong>{cycle.payout_offset_days ?? 2} day(s) after deadline</strong>
                </div>
              )}
              <div>
                <span className="text-muted-foreground">Total rounds:</span>{' '}
                <strong>{totalRoundsPreview}</strong>
              </div>
              <div>
                <span className="text-muted-foreground">Total duration:</span>{' '}
                <strong>
                  {getDurationLabel(totalRoundsPreview, cycle.frequency, cycle.custom_interval_days)}
                </strong>
              </div>
              {depositExpectedAmount > 0 && (
                <>
                  <div>
                    <span className="text-muted-foreground">Commitment Deposit (Buffer):</span>{' '}
                    <strong>₦{depositExpectedAmount.toLocaleString()}</strong>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Initial Payment Required:</span>{' '}
                    <strong className="text-primary">
                      ₦{(contributionAmount + depositExpectedAmount).toLocaleString()}
                    </strong>
                  </div>
                </>
              )}
              <div className="sm:col-span-2 pt-1 border-t">
                <span className="text-muted-foreground">Protection Arrangement:</span>{' '}
                <strong>{protectionSummary.title}</strong>
                <p className="text-xs text-muted-foreground mt-0.5">{protectionSummary.description}</p>
              </div>
            </div>

            <div className="rounded-md border overflow-hidden bg-background">
              <div className="bg-muted/40 px-3 py-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground border-b flex flex-wrap items-center justify-between gap-2">
                <span>{groupName} – Contribution Overview &amp; Risk Visibility</span>
                <span>
                  {cycle.history_visibility === 'hidden'
                    ? 'Aggregate Privacy Mode'
                    : cycle.history_visibility === 'cycle_only'
                    ? 'This Cycle Only'
                    : 'Consented History Only'}
                </span>
              </div>
              <table className="w-full text-xs sm:text-sm">
                <tbody className="divide-y">
                  <tr>
                    <td className="py-2 px-3 text-muted-foreground">Members</td>
                    <td className="py-2 px-3 text-right font-semibold">{totalRoundsPreview}</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-muted-foreground">{frequencyNoun} Contribution</td>
                    <td className="py-2 px-3 text-right font-semibold">
                      ₦{contributionAmount.toLocaleString()}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-muted-foreground">{frequencyNoun} Payout</td>
                    <td className="py-2 px-3 text-right font-semibold text-primary">
                      ₦{poolPerRound.toLocaleString()}
                    </td>
                  </tr>
                  {mySlot && myProjectedDates && (
                    <>
                      <tr>
                        <td className="py-2 px-3 text-muted-foreground">Your Position</td>
                        <td className="py-2 px-3 text-right font-semibold">
                          {formatOrdinal(mySlot.slot_order)}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 text-muted-foreground">
                          Your Collection {frequencyNoun}
                        </td>
                        <td className="py-2 px-3 text-right font-semibold">
                          {formatPeriodHeading(myProjectedDates.payoutDate, cycle.frequency)}
                        </td>
                      </tr>
                    </>
                  )}
                  <tr>
                    <td className="py-2 px-3 text-muted-foreground">Total Commitment</td>
                    <td className="py-2 px-3 text-right font-semibold">
                      ₦{(contributionAmount * totalRoundsPreview).toLocaleString()}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-muted-foreground">
                      Members with Completed Payment History
                    </td>
                    <td className="py-2 px-3 text-right font-semibold text-primary">
                      {resolvedRiskSummary.withCompletedHistory}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-muted-foreground">
                      Members with No Previous History
                    </td>
                    <td className="py-2 px-3 text-right font-semibold">
                      {resolvedRiskSummary.withoutHistory}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-muted-foreground">Protection Arrangement</td>
                    <td className="py-2 px-3 text-right font-semibold">
                      {protectionSummary.title}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-muted-foreground">Early Collection Rule</td>
                    <td className="py-2 px-3 text-right font-semibold">
                      {earlyPolicyInfo.shortLabel}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-muted-foreground">Default &amp; Shortfall Rule</td>
                    <td className="py-2 px-3 text-right font-semibold">
                      {getDefaultPolicyDescription(cycle.default_round_policy).title}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-muted-foreground">Grace Period &amp; Flat Late Fee</td>
                    <td className="py-2 px-3 text-right font-semibold">
                      {Math.max(0, Number(cycle.grace_period_days ?? 3))} day(s) ·{' '}
                      {Number(cycle.late_fee_amount || 0) > 0
                        ? `₦${Number(cycle.late_fee_amount).toLocaleString()} flat (non-compounding)`
                        : 'No late fee'}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-muted-foreground">Resolution Timeline</td>
                    <td className="py-2 px-3 text-right font-semibold">
                      {buildResolutionTimeline({
                        gracePeriodDays: cycle.grace_period_days,
                        contactWindowDays: cycle.contact_window_days,
                      })
                        .milestones.map((m) => `${m.periodLabel}: ${m.action}`)
                        .slice(0, 3)
                        .join(' → ')}
                    </td>
                  </tr>
                </tbody>
              </table>
              <div className="px-3 py-2.5 text-[11px] bg-muted/30 border-t space-y-1">
                <p className="font-semibold text-foreground">
                  Three Rotational Principles: Commitment · Transparency · Protection
                </p>
                <p className="text-muted-foreground">
                  1. <strong>Commitment:</strong> Members accept terms (including Post-Collection Commitment) before activation. 2. <strong>Transparency:</strong> Payment progress &amp; consented reliability are visible to the group. 3. <strong>Protection:</strong> Group-agreed rules govern early slots, defaults, and shortfalls (locked against secret changes after joining). SabiSpend tracks records and workflows but does not guarantee funds against member default.
                </p>
              </div>
              <div className="px-3 py-2.5 text-[11px] bg-background border-t space-y-1.5">
                <p className="font-semibold text-foreground">
                  SabiSpend Standard Group Governance Rules &amp; Integrity Guard
                </p>
                <div className="grid sm:grid-cols-2 gap-x-4 gap-y-1 text-muted-foreground">
                  <span>• <strong>Reserve fund:</strong> Not required</span>
                  <span>• <strong>Full collection before payout:</strong> Mandatory</span>
                  <span>• <strong>Grace period:</strong> {Math.max(0, Number(cycle.grace_period_days ?? 3))} day(s) (3 days default)</span>
                  <span>• <strong>Late payment &amp; default:</strong> Automatically recorded</span>
                  <span>• <strong>Post-collection obligations:</strong> Mandatory</span>
                  <span>• <strong>Collection order:</strong> Fixed after activation</span>
                  <span>• <strong>Defaulting member removal:</strong> Cannot erase debts</span>
                  <span>• <strong>Future rounds / Shortfall:</strong> Rounds open; payout blocked</span>
                  <span>• <strong>Member replacement:</strong> Documented agreement required</span>
                  <span>• <strong>History visibility:</strong> Per group privacy rules</span>
                </div>
                <p className="text-[11px] font-medium text-amber-900 bg-amber-50 border border-amber-500/30 rounded px-2 py-1.5">
                  Non-Negotiable Integrity Rule: No Admin (including the group creator) can manually mark an unpaid contribution as paid or authorize an underfunded payout without a properly documented and funded exception.
                </p>
                <div className="rounded border bg-muted/20 p-2 text-[11px] space-y-1">
                  <p className="font-semibold text-foreground">
                    Guiding Principle: &quot;Collect your turn, honour your commitment.&quot;
                  </p>
                  <p className="text-muted-foreground">
                    Built on <strong>Commitment Agreement</strong>, <strong>Payment Discipline</strong>, <strong>Contribution Reputation</strong>, and <strong>Default Management</strong> — with full funding before payout, continuous subsequent rounds, and factual notifications restricted to authorised group participants (no reserve fund or public humiliation). Note: Digital agreements and reputation records discourage default but are not substitutes for enforceable security or actual funds.
                  </p>
                </div>
              </div>
              {mySlot && mySlot.slot_order > Math.ceil(totalRoundsPreview / 2) && (
                <p className="px-3 py-2 text-xs bg-amber-50/70 text-amber-950 border-t">
                  <strong>Late-Position Exposure ({formatOrdinal(mySlot.slot_order)} of {totalRoundsPreview}):</strong>{' '}
                  You will contribute ₦
                  {((mySlot.slot_order - 1) * contributionAmount).toLocaleString()} across{' '}
                  {mySlot.slot_order - 1} round(s) before your payout turn. Review the protection
                  arrangement and member reliability mix above before confirming.
                </p>
              )}
              <p className="px-3 py-2 text-[11px] text-muted-foreground bg-muted/20 border-t">
                Privacy notice: Unrelated group names and private transaction records are never shared.
                Only consented reliability metrics permitted by this group&apos;s privacy settings are shown.
              </p>
            </div>

            {depositExpectedAmount > 0 && orderSaved && (
              <div className="rounded-lg border bg-muted/20 p-4 space-y-3">
                <div>
                  <p className="font-semibold text-sm flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-primary" />
                    Commitment Deposit Security Check (₦{depositExpectedAmount.toLocaleString()}/member)
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Held separately from round contributions as limited partial security against defaults.
                    Returned cleanly once all cycle obligations complete. ({depositsHeldCount}/{slots.length} held)
                  </p>
                </div>
                <ul className="space-y-2 text-xs">
                  {slots.map((s) => {
                    const m = memberMap.get(s.user_id);
                    const isSelf = s.user_id === currentUserId;
                    const isHeld = s.deposit_status === 'held';
                    const isSubmitted = s.deposit_status === 'submitted';
                    return (
                      <li
                        key={s.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded border bg-background px-3 py-2"
                      >
                        <span>
                          <strong>#{s.slot_order}</strong> {isSelf ? 'You' : m?.display_name || 'Member'}
                        </span>
                        <div className="flex items-center gap-2">
                          <Badge
                            variant={isHeld ? 'outline' : 'secondary'}
                            className={isHeld ? 'text-primary border-primary/30' : ''}
                          >
                            {isHeld
                              ? `Held (₦${Number(s.deposit_paid || depositExpectedAmount).toLocaleString()})`
                              : isSubmitted
                              ? 'Verification Pending'
                              : 'Pending'}
                          </Badge>
                          {isSelf && !isHeld && !isSubmitted && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs"
                              disabled={isDepositPending}
                              onClick={() => handleDepositAction(s.id, 'submit')}
                            >
                              I Paid Deposit
                            </Button>
                          )}
                          {isAdmin && !isHeld && (
                            <Button
                              type="button"
                              size="sm"
                              className="h-7 text-xs"
                              disabled={isDepositPending}
                              onClick={() =>
                                handleDepositAction(s.id, 'verify_held', depositExpectedAmount)
                              }
                            >
                              Verify Held
                            </Button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {orderSaved && mySlot && myProjectedDates && (
              <div className="rounded-lg border border-primary/25 bg-primary/5 p-4 space-y-4 text-sm">
                <p className="font-semibold text-foreground">Your Personal Contribution Agreement</p>

                <ContributionAgreementTerms
                  groupName={groupName}
                  contributionAmount={contributionAmount}
                  frequencyNoun={frequencyNoun}
                  frequencyLabel={frequencyLabel}
                  totalMembers={totalRoundsPreview}
                  durationLabel={getDurationLabel(
                    totalRoundsPreview,
                    cycle.frequency,
                    cycle.custom_interval_days
                  )}
                  poolAmount={poolPerRound}
                  assignedPosition={mySlot.slot_order}
                  expectedCollectionLabel={`${formatPeriodHeading(
                    myProjectedDates.payoutDate,
                    cycle.frequency
                  )} (${new Date(myProjectedDates.payoutDate).toLocaleDateString()})`}
                  agreementVersion={mySlot.agreement_version || CONTRIBUTION_AGREEMENT_VERSION}
                  acceptedAt={mySlot.confirmed ? mySlot.confirmed_at : null}
                />

                {!mySlot.confirmed ? (
                  <div className="space-y-3 pt-2 border-t">
                    {mySlot.slot_order <= 3 && (
                      <div className="rounded-md border border-amber-500/40 bg-amber-50 px-3 py-2 text-xs text-amber-950 font-medium">
                        Important for Early Collectors (Position #{mySlot.slot_order}): Because you collect in one of the first 3 rounds, later members rely directly on your Rotational Contribution Commitment across every remaining round.
                      </div>
                    )}
                    <div className="flex items-start gap-2">
                      <Checkbox
                        id="agree-commitment-declaration"
                        checked={acceptedCommitmentDeclaration}
                        onCheckedChange={(checked) =>
                          setAcceptedCommitmentDeclaration(checked === true)
                        }
                        className="mt-0.5"
                      />
                      <Label
                        htmlFor="agree-commitment-declaration"
                        className="text-xs leading-relaxed cursor-pointer"
                      >
                        <strong>Rotational Contribution Commitment Declaration:</strong> I electronically confirm all 5 commitment statements above for Position #{mySlot.slot_order} (₦{contributionAmount.toLocaleString()} per {frequencyNoun.toLowerCase()}, Agreement {CONTRIBUTION_AGREEMENT_VERSION}).
                      </Label>
                    </div>
                    <div className="flex items-start gap-2">
                      <Checkbox
                        id="agree-post-payout"
                        checked={agreedToObligation}
                        onCheckedChange={(checked) => setAgreedToObligation(checked === true)}
                        className="mt-0.5"
                      />
                      <Label
                        htmlFor="agree-post-payout"
                        className="text-xs leading-relaxed cursor-pointer"
                      >
                        By accepting this contribution arrangement ({CONTRIBUTION_AGREEMENT_VERSION}), I agree to all 7 binding group terms above and commit to completing every scheduled round.
                      </Label>
                    </div>
                    <Button
                      size="sm"
                      onClick={handleConfirmPosition}
                      disabled={
                        isConfirming || !agreedToObligation || !acceptedCommitmentDeclaration
                      }
                    >
                      {isConfirming ? (
                        <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4 mr-1.5" />
                      )}
                      Confirm Commitment ({CONTRIBUTION_AGREEMENT_VERSION}) &amp; Accept Position #{mySlot.slot_order}
                    </Button>
                  </div>
                ) : (
                  <p className="text-xs font-medium text-primary pt-1">
                    ✓ Commitment Declaration &amp; Agreement {mySlot.agreement_version || CONTRIBUTION_AGREEMENT_VERSION} accepted electronically
                    {mySlot.confirmed_at
                      ? ` on ${new Date(mySlot.confirmed_at).toLocaleString()}`
                      : ''}
                    {' '}(Position #{mySlot.slot_order} · ₦{contributionAmount.toLocaleString()}).
                  </p>
                )}
              </div>
            )}

            {orderSaved && slots.length > 0 && (
              <div className="rounded-lg border bg-background p-4 space-y-2.5 text-xs">
                <div>
                  <p className="font-semibold text-sm">
                    Member Commitment Declaration Records ({declarationByUserId.size}/{slots.length} signed)
                  </p>
                  <p className="text-muted-foreground">
                    Electronic record of Member ID, Cycle, Agreed Amount, Collection Position, Version, and Acceptance Date recorded before cycle activation.
                  </p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b text-left text-[11px] uppercase text-muted-foreground">
                        <th className="py-1.5 pr-3">Pos</th>
                        <th className="py-1.5 pr-3">Member</th>
                        <th className="py-1.5 pr-3">Agreed Amount</th>
                        <th className="py-1.5 pr-3">Version</th>
                        <th className="py-1.5">Acceptance Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {slots.map((s) => {
                        const member = memberMap.get(s.user_id);
                        const decl = declarationByUserId.get(s.user_id);
                        return (
                          <tr key={s.id}>
                            <td className="py-1.5 pr-3 font-mono">
                              #{decl?.collection_position ?? s.slot_order}
                            </td>
                            <td className="py-1.5 pr-3 font-medium">
                              {s.user_id === currentUserId
                                ? 'You'
                                : member?.display_name || 'Member'}
                              {s.slot_order <= 3 && (
                                <span className="ml-1 text-[10px] text-amber-700 font-normal">
                                  (Early)
                                </span>
                              )}
                            </td>
                            <td className="py-1.5 pr-3">
                              ₦{Number(decl?.agreed_amount ?? contributionAmount).toLocaleString()}
                            </td>
                            <td className="py-1.5 pr-3">
                              {decl?.agreement_version || (s.confirmed ? CONTRIBUTION_AGREEMENT_VERSION : '—')}
                            </td>
                            <td className="py-1.5">
                              {decl?.accepted_at ? (
                                <span className="text-primary font-medium">
                                  {new Date(decl.accepted_at).toLocaleString()}
                                </span>
                              ) : (
                                <span className="text-muted-foreground">Pending acceptance</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {isAdmin && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
                <p className="text-xs text-muted-foreground">
                  {memberCount < requiredMembers
                    ? `Need ${requiredMembers} members to activate (${memberCount} joined).`
                    : !orderSaved
                    ? 'Save the collection order above so members can confirm.'
                    : !allConfirmed
                    ? `Waiting for all members to confirm (${confirmedCount}/${slots.length} confirmed).`
                    : !allDepositsHeld
                    ? `Verify all commitment deposits as held (${depositsHeldCount}/${slots.length} held) before starting.`
                    : !allGuarantorsConfirmed
                    ? `Require confirmed guarantors (${guarantorsConfirmedCount}/${slots.length} confirmed) before starting.`
                    : !allEarlyEligible
                    ? `${earlyEligibilityIssues.length} early position(s) (#1–#${earlyPolicyInfo.cutoff}) must meet the early-collection rule (${earlyPolicyInfo.shortLabel}) before starting.`
                    : 'All members have joined, confirmed, and satisfied setup rules. Ready to activate!'}
                </p>
                <Button
                  onClick={handleStartCycle}
                  disabled={
                    isStarting ||
                    memberCount < requiredMembers ||
                    !orderSaved ||
                    !allConfirmed ||
                    !allDepositsHeld ||
                    !allGuarantorsConfirmed ||
                    !allEarlyEligible
                  }
                >
                  {isStarting ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <Play className="h-4 w-4 mr-2" />
                  )}
                  Start Contribution Cycle
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  // Active / Completed View
  const totalRounds = Number(cycle.total_rounds || rounds.length || members.length);
  const selectedRound =
    rounds.find((r) => r.round_number === selectedRoundNumber) || rounds[0];
  const selectedRoundContribs = selectedRound
    ? contributions.filter((c) => c.round_id === selectedRound.id)
    : [];
  const selectedRoundCollected = selectedRoundContribs.reduce(
    (sum, c) => sum + Number(c.amount_paid || 0),
    0
  );
  const selectedRoundOutstanding = selectedRound
    ? Math.max(0, Number(selectedRound.expected_total) - selectedRoundCollected)
    : 0;
  const selectedRoundPercent =
    selectedRound && Number(selectedRound.expected_total) > 0
      ? Math.min(
          100,
          Math.round((selectedRoundCollected / Number(selectedRound.expected_total)) * 100)
        )
      : 0;
  const selectedRecipient = selectedRound
    ? memberMap.get(selectedRound.recipient_user_id)
    : undefined;
  const selectedRoundLabel = selectedRound
    ? `${frequencyNoun} ${selectedRound.round_number}`
    : '';
  const selectedRoundPeriod = selectedRound
    ? formatPeriodHeading(selectedRound.due_date, cycle.frequency)
    : '';
  const recipientPayoutStatusLabel = !selectedRound
    ? 'Awaiting Collection'
    : selectedRound.payout_status === 'paid_out'
    ? 'Successfully Paid'
    : selectedRound.payout_status === 'ready_for_payout' || selectedRoundOutstanding <= 0.01
    ? 'Ready for Payout'
    : 'Awaiting Collection';

  const todayISO = React.useMemo(() => new Date().toISOString().split('T')[0], []);
  const selectedRoundDeadline = selectedRound
    ? selectedRound.contribution_deadline || selectedRound.due_date
    : '';
  const isPastDeadline = Boolean(selectedRoundDeadline && todayISO > selectedRoundDeadline);
  const isRoundVerifier = Boolean(
    isAdmin || (selectedRound && selectedRound.recipient_user_id === currentUserId)
  );
  const pendingClaimsForRound = selectedRound
    ? paymentClaims.filter(
        (c) => c.round_id === selectedRound.id && c.status === 'verification_pending'
      )
    : [];

  const gracePeriodDays = Math.max(0, Number(cycle.grace_period_days ?? 3));
  const contactWindowDays = Math.max(1, Number(cycle.contact_window_days ?? 3));
  const lateFeeAmount = Math.max(0, Number(cycle.late_fee_amount || 0));
  const defaultPolicyInfo = getDefaultPolicyDescription(cycle.default_round_policy);
  const defaultPolicyLabel = defaultPolicyInfo.title;
  const strictMustBeFullCollection =
    cycle.default_round_policy === 'strict_continuous' ||
    cycle.default_round_policy === 'hold_until_resolved' ||
    (cycle.require_full_collection ?? true);
  const isSelectedShortfallBlocked = Boolean(
    selectedRound &&
      selectedRound.payout_status !== 'paid_out' &&
      isPastDeadline &&
      isStrictPayoutBlocked({
        policy: cycle.default_round_policy,
        requireFullCollection: cycle.require_full_collection,
        expectedTotal: Number(selectedRound.expected_total || 0),
        collectedTotal: selectedRoundCollected,
      })
  );
  const defaultByContributionId = new Map(defaults.map((d) => [d.contribution_id, d]));

  const roundById = new Map(rounds.map((r) => [r.id, r]));
  const contributedByUser = new Map<string, number>();
  const remainingByUser = new Map<string, number>();
  const overdueByUser = new Map<string, { count: number; amount: number }>();

  const overdueWorkflowItems: Array<{
    contribution: RotationalContribution;
    round: RotationalRound;
    member: RotationalMember;
    hasCollected: boolean;
    slot?: RotationalSlot;
    derived: ReturnType<typeof deriveContributionObligation>;
  }> = [];
  const slotMapByUserId = new Map(slots.map((s) => [s.user_id, s]));

  contributions.forEach((c) => {
    const paid = Number(c.amount_paid || 0);
    const due = Number(c.amount_due || 0);
    contributedByUser.set(c.user_id, (contributedByUser.get(c.user_id) || 0) + paid);

    const round = roundById.get(c.round_id);
    const pendingForContrib = paymentClaims.filter(
      (pc) => pc.contribution_id === c.id && pc.status === 'verification_pending'
    );
    const deadline =
      c.extended_deadline || (round ? round.contribution_deadline || round.due_date : '');
    const derived = deriveContributionObligation(
      c,
      pendingForContrib,
      deadline,
      todayISO,
      gracePeriodDays,
      defaultByContributionId.get(c.id),
      lateFeeAmount
    );

    remainingByUser.set(
      c.user_id,
      (remainingByUser.get(c.user_id) || 0) + derived.remaining
    );

    if (derived.isOverdue) {
      const prev = overdueByUser.get(c.user_id) || { count: 0, amount: 0 };
      overdueByUser.set(c.user_id, {
        count: prev.count + 1,
        amount: prev.amount + Math.max(0, due - paid),
      });
      const m = memberMap.get(c.user_id);
      if (m && round) {
        const memberSlot = slotMapByUserId.get(c.user_id);
        overdueWorkflowItems.push({
          contribution: c,
          round,
          member: m,
          hasCollected: Boolean(memberSlot?.has_collected),
          slot: memberSlot,
          derived,
        });
      }
    }
  });

  const myOverdueItems = overdueWorkflowItems.filter((item) => item.member.id === currentUserId);

  const collectedDefaulters = slots
    .filter((s) => s.has_collected && (overdueByUser.get(s.user_id)?.count || 0) > 0)
    .map((s) => ({
      slot: s,
      member: memberMap.get(s.user_id),
      overdue: overdueByUser.get(s.user_id)!,
    }));

  const paidOutCount = rounds.filter((r) => r.payout_status === 'paid_out').length;
  const cycleProgressPercent =
    cycle.status === 'completed'
      ? 100
      : Math.min(
          100,
          Math.round((Math.max(paidOutCount, cycle.current_round) / Math.max(1, totalRounds)) * 100)
        );

  const currentMemberProfile = memberMap.get(currentUserId);
  const mySlot = slots.find((s) => s.user_id === currentUserId);
  const myPayoutRound = rounds.find((r) => r.recipient_user_id === currentUserId);
  const myContributionsList = contributions.filter((c) => c.user_id === currentUserId);
  const myTotalExpected = myContributionsList.reduce(
    (sum, c) => sum + Number(c.amount_due || 0),
    0
  );
  const myTotalContributed = contributedByUser.get(currentUserId) || 0;
  const myTotalRemaining = remainingByUser.get(currentUserId) || 0;
  const myHasReceivedPayout = Boolean(
    mySlot?.has_collected || myPayoutRound?.payout_status === 'paid_out'
  );
  const myPayoutRoundContribs = myPayoutRound
    ? contributions.filter((c) => c.round_id === myPayoutRound.id)
    : [];
  const myPayoutRoundCollected = myPayoutRoundContribs.reduce(
    (sum, c) => sum + Number(c.amount_paid || 0),
    0
  );
  const myPayoutRoundExpected = Number(
    myPayoutRound?.expected_total ?? contributionAmount * totalRounds
  );
  const myPayoutRoundOutstanding = Math.max(0, myPayoutRoundExpected - myPayoutRoundCollected);
  const myPayoutRoundUnpaidCount = myPayoutRoundContribs.filter(
    (c) => Number(c.amount_due || 0) - Number(c.amount_paid || 0) > 0.01
  ).length;
  const isMyPayoutRoundAwaitingResolution = Boolean(
    myPayoutRound &&
      !myHasReceivedPayout &&
      myPayoutRoundOutstanding > 0.01 &&
      (myPayoutRound.round_number <= cycle.current_round ||
        (myPayoutRound.contribution_deadline || myPayoutRound.due_date || '') <= todayISO)
  );

  // B. Live Collection Countdown
  const selectedRecipientDisplayName =
    selectedRecipient?.id === currentUserId
      ? 'You'
      : selectedRecipient?.display_name || 'Recipient';
  const daysUntilSelectedPayout = React.useMemo(() => {
    if (!selectedRound) return null;
    const targetMs = Date.parse(`${selectedRound.due_date.split('T')[0]}T00:00:00Z`);
    const todayMs = Date.parse(`${todayISO}T00:00:00Z`);
    if (Number.isNaN(targetMs) || Number.isNaN(todayMs)) return null;
    return Math.round((targetMs - todayMs) / 86400000);
  }, [selectedRound, todayISO]);

  const countdownMessage = React.useMemo(() => {
    if (!selectedRound || daysUntilSelectedPayout === null) return null;
    if (selectedRound.payout_status === 'paid_out') {
      return `${selectedRecipientDisplayName} has collected the payout for ${selectedRoundLabel}.`;
    }
    if (daysUntilSelectedPayout > 1) {
      return `${selectedRecipientDisplayName} is scheduled to collect in ${daysUntilSelectedPayout} days.`;
    }
    if (daysUntilSelectedPayout === 1) {
      return `${selectedRecipientDisplayName} is scheduled to collect tomorrow.`;
    }
    if (daysUntilSelectedPayout === 0) {
      return `${selectedRecipientDisplayName} is scheduled to collect today.`;
    }
    return `${selectedRecipientDisplayName}'s scheduled collection date was ${Math.abs(
      daysUntilSelectedPayout
    )} day(s) ago.`;
  }, [selectedRound, daysUntilSelectedPayout, selectedRecipientDisplayName, selectedRoundLabel]);

  // A. Outstanding members for automated / deadline reminders (excludes fully paid & pending claims)
  const outstandingReminderItems = React.useMemo(() => {
    if (!selectedRound || selectedRound.payout_status === 'paid_out') return [];
    const deadlineISO = selectedRound.contribution_deadline || selectedRound.due_date;
    const deadlineFormatted = new Date(`${deadlineISO.split('T')[0]}T00:00:00Z`).toLocaleDateString(
      'en-GB',
      { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }
    );
    return selectedRoundContribs
      .map((c) => {
        const m = memberMap.get(c.user_id);
        if (!m || m.id === currentUserId) return null;
        const pendingForContrib = paymentClaims.filter(
          (pc) => pc.contribution_id === c.id && pc.status === 'verification_pending'
        );
        const derived = deriveContributionObligation(c, pendingForContrib, deadlineISO, todayISO);
        if (derived.isConfirmed || derived.hasPendingClaim || derived.remaining <= 0.01) {
          return null;
        }
        const message = derived.isOverdue
          ? `Reminder: Your ${groupName} contribution of ₦${derived.remaining.toLocaleString()} was due on ${deadlineFormatted} and is now overdue.`
          : `Your ${groupName} contribution of ₦${derived.remaining.toLocaleString()} is due on ${deadlineFormatted}.`;
        return {
          contributionId: c.id,
          member: m,
          remaining: derived.remaining,
          isOverdue: derived.isOverdue,
          message,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [selectedRound, selectedRoundContribs, memberMap, currentUserId, paymentClaims, todayISO, groupName]);

  // E. Cycle completion eligibility
  const allRoundsPaidOut = rounds.length > 0 && rounds.every((r) => r.payout_status === 'paid_out');
  const allSlotsCollected = slots.length > 0 && slots.every((s) => s.has_collected);
  const unpaidCycleContribs = contributions.filter(
    (c) => Number(c.amount_paid || 0) < Number(c.amount_due || 0) - 0.01
  );
  const unpaidCycleAmount = unpaidCycleContribs.reduce(
    (sum, c) => sum + Math.max(0, Number(c.amount_due || 0) - Number(c.amount_paid || 0)),
    0
  );
  const pendingCycleClaimsCount = paymentClaims.filter(
    (c) => c.status === 'verification_pending'
  ).length;
  const totalDepositsPaid = slots.reduce((s, slot) => s + Number(slot.deposit_paid || 0), 0);
  const totalDepositsApplied = slots.reduce((s, slot) => s + Number(slot.deposit_applied || 0), 0);
  const totalDepositsRefunded = slots.reduce((s, slot) => s + Number(slot.deposit_refunded || 0), 0);
  const totalDepositsAvailable = slots.reduce(
    (s, slot) =>
      s +
      Math.max(
        0,
        Number(slot.deposit_paid || 0) -
          Number(slot.deposit_applied || 0) -
          Number(slot.deposit_refunded || 0)
      ),
    0
  );

  const isEligibleForCompletion =
    cycle.status === 'active' &&
    allRoundsPaidOut &&
    allSlotsCollected &&
    unpaidCycleContribs.length === 0 &&
    pendingCycleClaimsCount === 0;

  const handleCloseCycle = () => {
    startCloseTransition(async () => {
      const res = await closeRotationalCycle(groupId);
      if (res.error) {
        toast({ variant: 'destructive', title: 'Cannot close cycle', description: res.error });
      } else {
        toast({
          title: 'Contribution Cycle Closed',
          description: `${groupName} is now marked Completed.`,
        });
        router.refresh();
      }
    });
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: 'Copied', description: label });
    } catch {
      toast({ variant: 'destructive', title: 'Copy failed', description: 'Copy manually from text.' });
    }
  };

  return (
    <div className="space-y-6">
      {isEligibleForCompletion && (
        <div className="rounded-lg border border-primary/40 bg-primary/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <p className="font-semibold text-sm text-primary flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4" />
              Eligible for Cycle Completion
            </p>
            <p className="text-xs text-muted-foreground">
              All {totalRounds} members have collected their payouts and 100% of contribution
              obligations have been fulfilled.
              {depositExpectedAmount > 0 && totalDepositsAvailable > 0.01 && (
                <> Return remaining held commitment deposits (₦{totalDepositsAvailable.toLocaleString()}) before closing.</>
              )}
            </p>
          </div>
          {isAdmin && (
            <div className="flex flex-wrap items-center gap-2">
              {depositExpectedAmount > 0 && totalDepositsAvailable > 0.01 && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleRefundDeposits()}
                  disabled={isDepositPending}
                >
                  {isDepositPending ? (
                    <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                  ) : (
                    <RotateCcw className="h-4 w-4 mr-1.5" />
                  )}
                  Return Held Deposits (₦{totalDepositsAvailable.toLocaleString()})
                </Button>
              )}
              <Button
                size="sm"
                onClick={handleCloseCycle}
                disabled={isClosingCycle || (depositExpectedAmount > 0 && totalDepositsAvailable > 0.01)}
              >
                {isClosingCycle ? (
                  <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                ) : (
                  <Lock className="h-4 w-4 mr-1.5" />
                )}
                Close Contribution Cycle
              </Button>
            </div>
          )}
        </div>
      )}

      {cycle.status === 'active' && allRoundsPaidOut && !isEligibleForCompletion && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-50 p-4 text-xs text-amber-900 flex items-start gap-2.5">
          <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" />
          <span>
            <strong>Cycle Completion Pending Obligations:</strong> All round payouts have been
            issued, but the cycle cannot be closed until ₦{unpaidCycleAmount.toLocaleString()} in
            remaining obligations and {pendingCycleClaimsCount} pending verification(s) are resolved.
          </span>
        </div>
      )}

      <PendingSponsorRequestsBanner
        groupId={groupId}
        requests={mySponsorRequests}
        memberMap={memberMap}
      />

      {myOverdueItems.length > 0 && (
        <Card className="border-destructive/50 bg-destructive/5">
          <CardHeader className="pb-3">
            <CardTitle className="text-base sm:text-lg text-destructive flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 flex-shrink-0" />
              Your Contribution Is Overdue
            </CardTitle>
            <CardDescription className="text-destructive/90">
              Your overdue contribution is affecting the group&apos;s scheduled collection. Please make payment to avoid further escalation.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {myOverdueItems.map((item) => {
              const periodLabel = formatPeriodHeading(
                item.round.contribution_deadline || item.round.due_date,
                cycle.frequency
              );
              const totalDueWithFee = item.derived.remaining + item.derived.lateFee;
              const roundRecipient = memberMap.get(item.round.recipient_user_id);
              return (
                <div key={item.contribution.id} className="rounded-lg border bg-background p-3 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-medium text-destructive">
                      Your {periodLabel} ({frequencyNoun} {item.round.round_number}) contribution is overdue. Your outstanding contribution is affecting the group&apos;s scheduled collection.
                    </p>
                    <Badge variant="outline" className="text-[10px] border-destructive/40 text-destructive">
                      {item.derived.defaultStage.badgeLabel}
                    </Badge>
                  </div>
                  <div className="overflow-x-auto rounded border">
                    <table className="w-full text-xs sm:text-sm">
                      <thead className="bg-muted/40 text-[11px] uppercase text-muted-foreground border-b">
                        <tr className="text-left">
                          <th className="py-1.5 px-3">Description</th>
                          <th className="py-1.5 px-3 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        <tr>
                          <td className="py-1.5 px-3 text-muted-foreground">Expected Contribution</td>
                          <td className="py-1.5 px-3 text-right font-medium">
                            ₦{item.derived.amountDue.toLocaleString()}
                          </td>
                        </tr>
                        <tr>
                          <td className="py-1.5 px-3 text-muted-foreground">Paid</td>
                          <td className="py-1.5 px-3 text-right font-medium">
                            ₦{item.derived.paidAmount.toLocaleString()}
                          </td>
                        </tr>
                        <tr>
                          <td className="py-1.5 px-3 text-muted-foreground">Outstanding</td>
                          <td className="py-1.5 px-3 text-right font-semibold text-destructive">
                            ₦{item.derived.remaining.toLocaleString()}
                          </td>
                        </tr>
                        <tr>
                          <td className="py-1.5 px-3 text-muted-foreground">Late Fee</td>
                          <td className="py-1.5 px-3 text-right font-medium">
                            ₦{item.derived.lateFee.toLocaleString()}
                          </td>
                        </tr>
                        <tr className="bg-muted/20">
                          <td className="py-2 px-3 font-semibold">Total Due</td>
                          <td className="py-2 px-3 text-right font-bold text-destructive">
                            ₦{totalDueWithFee.toLocaleString()}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-muted-foreground">
                      {item.contribution.extended_deadline
                        ? `Extended deadline: ${item.contribution.extended_deadline}`
                        : item.derived.inGracePeriod
                        ? `Grace period: ${item.derived.graceDaysLeft} day(s) remaining`
                        : `${item.derived.daysPastDeadline} day(s) past deadline`}
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-xs"
                        onClick={() => setSelectedRoundNumber(item.round.round_number)}
                      >
                        View {frequencyNoun} {item.round.round_number}
                      </Button>
                      <SubmitPaymentClaimDialog
                        contribution={item.contribution}
                        groupId={groupId}
                        roundLabel={`${frequencyNoun} ${item.round.round_number}`}
                        recipientName={roundRecipient?.display_name || 'Recipient'}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {isAdmin && overdueWorkflowItems.length > 0 && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-50/70 p-4 text-xs text-amber-950 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-sm flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 text-amber-700" />
              Contribution Default Detected ({overdueWorkflowItems.length} overdue)
            </p>
            <span className="text-[11px] font-medium text-amber-900">
              Grace Period: {gracePeriodDays} day(s) · Contact Window: {contactWindowDays} day(s)
              {lateFeeAmount > 0 ? ` · Flat Late Fee: ₦${lateFeeAmount.toLocaleString()}` : ''} ·{' '}
              {defaultPolicyLabel}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-1.5 text-[10px]">
            {SIX_DEFAULT_STAGES.map((st) => (
              <div key={st.stage} className="rounded border bg-background/80 px-2 py-1">
                <p className="font-semibold text-foreground">{st.badgeLabel}</p>
                <p className="text-muted-foreground">{st.systemAction}</p>
              </div>
            ))}
          </div>
          {overdueWorkflowItems.length > 0 && (() => {
            const maxDaysOverdue = Math.max(
              ...overdueWorkflowItems.map((i) => i.derived.daysPastDeadline)
            );
            const timeline = buildResolutionTimeline({
              gracePeriodDays,
              contactWindowDays,
              daysPastDeadline: maxDaysOverdue,
            });
            return (
              <div className="rounded border bg-background/90 p-2.5 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-foreground">
                    Strict Default Resolution Timeline (Currently Day {timeline.currentDayNumber}:{' '}
                    {timeline.currentMilestone.action})
                  </span>
                  <span className="text-muted-foreground">
                    Scheduled recipient position stays non-transferable
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-1.5 text-[10px]">
                  {timeline.milestones.map((m) => (
                    <div
                      key={m.key}
                      className={`rounded border px-2 py-1 ${
                        m.isActive
                          ? 'border-amber-600 bg-amber-100/70 text-amber-950 font-medium'
                          : m.isCompleted
                          ? 'border-primary/30 bg-primary/5 text-foreground'
                          : 'bg-muted/30 text-muted-foreground'
                      }`}
                    >
                      <p className="font-semibold">{m.periodLabel}</p>
                      <p className="leading-tight">{m.action}</p>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}
          <ul className="space-y-2">
            {overdueWorkflowItems.map((item) => {
              const memberTotalOwed = remainingByUser.get(item.member.id) || item.derived.remaining;
              const reminderText = item.derived.inGracePeriod
                ? `Grace Period Notice: Your ${groupName} (${frequencyNoun} ${item.round.round_number}) contribution of ₦${item.derived.remaining.toLocaleString()} is overdue. You have ${item.derived.graceDaysLeft} day(s) in the ${gracePeriodDays}-day grace period to pay without escalation.`
                : `Your ${formatPeriodHeading(item.round.contribution_deadline || item.round.due_date, cycle.frequency)} contribution of ₦${item.derived.remaining.toLocaleString()}${item.derived.lateFee > 0 ? ` (+ ₦${item.derived.lateFee.toLocaleString()} flat late fee)` : ''} in ${groupName} is overdue (${item.derived.daysPastDeadline} day(s) past deadline). Your outstanding contribution is affecting the group's scheduled collection. Please make payment to avoid further escalation.`;
              const contactMessage = `Hello ${item.member.display_name || 'Member'}, following up from ${groupName} regarding your overdue ${frequencyNoun} ${item.round.round_number} contribution of ₦${item.derived.remaining.toLocaleString()}. Please reach out if you need to coordinate payment.`;
              return (
                <li
                  key={item.contribution.id}
                  className="flex flex-col gap-2.5 rounded border bg-background p-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="font-semibold text-sm text-foreground">
                          {item.member.id === currentUserId
                            ? 'You'
                            : item.member.display_name || 'Member'}
                        </p>
                        <Badge variant="outline" className="border-amber-500/40 text-amber-900 text-[10px]">
                          {item.derived.defaultStage.badgeLabel}
                        </Badge>
                        {item.hasCollected && (
                          <Badge variant="destructive" className="text-[10px]">
                            Already Collected · Remaining Cycle Debt: ₦{memberTotalOwed.toLocaleString()}
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Collection Position: <strong>{item.slot?.slot_order ?? '—'}</strong> ·{' '}
                        Outstanding: <strong className="text-destructive">₦{item.derived.remaining.toLocaleString()}</strong> ·{' '}
                        Days Overdue: <strong>{item.derived.daysPastDeadline}</strong>
                        {item.derived.lateFee > 0 && ` · Flat Late Fee: ₦${item.derived.lateFee.toLocaleString()}`}
                        {item.contribution.extended_deadline && ` · Extended to ${item.contribution.extended_deadline}`}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {item.derived.defaultRecord
                          ? `${item.derived.defaultStage.systemAction}: ${item.derived.defaultRecord.notes || 'Default under resolution'}`
                          : item.derived.inGracePeriod
                          ? `Stage 2 (Grace Period): ${item.derived.graceDaysLeft} day(s) left before Stage 3 default`
                          : `Stage 3 Ready: ${item.derived.daysPastDeadline} day(s) past deadline`}
                      </p>
                    </div>
                  </div>
                  {item.member.id !== currentUserId && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t">
                      <Button asChild variant="outline" size="sm" className="h-7 px-2 text-xs">
                        <a
                          href={buildWhatsAppUrl(item.member.phone_number, reminderText)}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <Send className="h-3 w-3 mr-1" />
                          Send Reminder
                        </a>
                      </Button>
                      <Button asChild variant="outline" size="sm" className="h-7 px-2 text-xs">
                        <a
                          href={buildWhatsAppUrl(item.member.phone_number, contactMessage)}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <Phone className="h-3 w-3 mr-1" />
                          Contact Member
                        </a>
                      </Button>
                      <GrantExtensionDialog
                        groupId={groupId}
                        contributionId={item.contribution.id}
                        memberName={item.member.display_name || 'Member'}
                        roundLabel={`${frequencyNoun} ${item.round.round_number}`}
                      />
                      <RecordRotationalContributionDialog
                        contribution={item.contribution}
                        groupId={groupId}
                        roundLabel={`${frequencyNoun} ${item.round.round_number}`}
                        memberName={item.member.display_name || 'Member'}
                      />
                      <RecordDefaultDialog
                        groupId={groupId}
                        contributionId={item.contribution.id}
                        memberName={item.member.display_name || 'Member'}
                        roundLabel={`${frequencyNoun} ${item.round.round_number}`}
                        amountOwed={item.derived.remaining}
                        lateFeeAmount={lateFeeAmount}
                        graceDays={gracePeriodDays}
                        existingDefault={item.derived.defaultRecord}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="rounded border bg-background/80 p-2.5 text-[11px] text-muted-foreground space-y-1">
            <p className="font-semibold text-foreground">
              Member Default Escalation &amp; Permanent Obligation Rule
            </p>
            <p>
              1. Unresolved financial obligation preserved · 2. Contribution record reflects default · 3. Group notified per privacy rules · 4. Admin can initiate formal dispute · 5. Group can pursue recovery through an agreed lawful process. Members who have collected cannot delete their account, leave, or be removed to erase debts.
            </p>
          </div>
        </div>
      )}

      {!isAdmin && overdueWorkflowItems.length > 0 && myOverdueItems.length < overdueWorkflowItems.length && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-50/70 p-3.5 text-xs text-amber-950 space-y-1">
          <p className="font-semibold">Group Default &amp; Privacy Notification</p>
          <p>
            {cycle.history_visibility === 'hidden'
              ? `${overdueWorkflowItems.length} contribution(s) are past deadline and under Admin default resolution. Individual member details remain hidden per group privacy rules.`
              : `${overdueWorkflowItems.length} overdue contribution(s) are currently under ${defaultPolicyLabel} and group dispute/recovery procedures (${overdueWorkflowItems.filter((i) => i.derived.defaultRecord).length} formally escalated).`}
          </p>
        </div>
      )}

      {isAdmin && collectedDefaulters.length > 0 && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 flex-shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">
              Post-Payout Contribution Obligation Alert
            </p>
            <p className="text-xs text-destructive/90">
              Receiving a payout does not cancel remaining round obligations. The following member(s)
              have already collected their pool and currently have overdue contributions:{' '}
              {collectedDefaulters
                .map(
                  (d) =>
                    `${d.member?.id === currentUserId ? 'You' : d.member?.display_name || 'Member'} (${d.overdue.count} overdue · ₦${d.overdue.amount.toLocaleString()})`
                )
                .join(', ')}
              .
            </p>
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card px-4 py-3 text-sm">
        <span className="text-muted-foreground">
          <strong className="text-foreground">₦{contributionAmount.toLocaleString()}</strong> per member ·{' '}
          <strong className="text-foreground">{totalRounds} members</strong> ·{' '}
          <strong className="text-foreground">{frequencyLabel}</strong>
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary" className="text-[11px]">
            Collect your turn, honour your commitment
          </Badge>
          <Badge variant="outline" title={getProtectionSummary(cycle).description}>
            {getProtectionSummary(cycle).title}
          </Badge>
          <span className="font-medium text-primary">
            {cycle.status === 'completed'
              ? `Completed (${totalRounds} of ${totalRounds} rounds)`
              : `Current Round: ${cycle.current_round} of ${totalRounds}`}
          </span>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        <Card>
          <CardContent className="pt-6">
            <p className="text-xs text-muted-foreground">Total Members</p>
            <p className="text-2xl font-bold">{totalRounds}</p>
            <p className="text-xs text-muted-foreground">
              {getDurationLabel(totalRounds, cycle.frequency, cycle.custom_interval_days)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-xs text-muted-foreground">{frequencyNoun} Pool</p>
            <p className="text-2xl font-bold text-primary">
              ₦{(contributionAmount * totalRounds).toLocaleString()}
            </p>
            <p className="text-xs text-muted-foreground">
              ₦{contributionAmount.toLocaleString()} per member
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-xs text-muted-foreground">Current Round</p>
            <p className="text-2xl font-bold">
              {cycle.status === 'completed'
                ? `${totalRounds} of ${totalRounds}`
                : `${cycle.current_round} of ${totalRounds}`}
            </p>
            <p className="text-xs text-muted-foreground">
              {cycle.status === 'completed' ? 'All rounds completed' : `${frequencyLabel} cycle`}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6 space-y-2">
            <div>
              <p className="text-xs text-muted-foreground">Cycle Progress</p>
              <p className="text-2xl font-bold">{cycleProgressPercent}%</p>
            </div>
            <Progress value={cycleProgressPercent} className="h-1.5" />
            <p className="text-xs text-muted-foreground">
              {paidOutCount} of {totalRounds} payouts completed
            </p>
          </CardContent>
        </Card>
      </div>

      {mySlot && (
        <Card className="border-primary/20 bg-primary/5">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-lg">My Contributions</CardTitle>
                <CardDescription>
                  Your personal standing in {groupName}
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Badge
                  variant={myHasReceivedPayout ? 'outline' : 'secondary'}
                  className={myHasReceivedPayout ? 'text-primary border-primary/30' : ''}
                >
                  {myHasReceivedPayout
                    ? 'Payout Received'
                    : myPayoutRound?.payout_status === 'ready_for_payout'
                    ? 'Ready for Your Payout'
                    : 'Payout Not Yet Received'}
                </Badge>
                {currentMemberProfile && (
                  <MemberObligationDialog
                    member={currentMemberProfile}
                    isSelf
                    slot={mySlot}
                    frequency={cycle.frequency}
                    frequencyNoun={frequencyNoun}
                    rounds={rounds}
                    contributions={myContributionsList}
                    paymentClaims={paymentClaims}
                    todayISO={todayISO}
                    onSelectRound={setSelectedRoundNumber}
                  />
                )}
                <RegisterPayoutAccountDialog
                  groupId={groupId}
                  cycleId={cycle.id}
                  existingAccount={myPayoutAccount}
                  hasAnySavedAccounts={myPayoutAccounts.length > 0}
                  registeredPhoneNumber={senderPhoneNumber}
                  compact
                />
                <Dialog>
                  <DialogTrigger asChild>
                    <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs">
                      Agreement ({mySlot.agreement_version || CONTRIBUTION_AGREEMENT_VERSION})
                    </Button>
                  </DialogTrigger>
                  <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                      <DialogTitle>Signed Contribution Agreement</DialogTitle>
                      <DialogDescription>
                        Your agreed participation terms for {groupName}.
                      </DialogDescription>
                    </DialogHeader>
                    <ContributionAgreementTerms
                      groupName={groupName}
                      contributionAmount={contributionAmount}
                      frequencyNoun={frequencyNoun}
                      frequencyLabel={frequencyLabel}
                      totalMembers={totalRounds}
                      durationLabel={getDurationLabel(
                        totalRounds,
                        cycle.frequency,
                        cycle.custom_interval_days
                      )}
                      poolAmount={contributionAmount * totalRounds}
                      assignedPosition={mySlot.slot_order}
                      expectedCollectionLabel={
                        myPayoutRound
                          ? `${formatPeriodHeading(
                              myPayoutRound.due_date,
                              cycle.frequency
                            )} (${new Date(myPayoutRound.due_date).toLocaleDateString()})`
                          : 'Scheduled'
                      }
                      agreementVersion={mySlot.agreement_version || CONTRIBUTION_AGREEMENT_VERSION}
                      acceptedAt={mySlot.confirmed_at || null}
                    />
                  </DialogContent>
                </Dialog>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 text-sm">
              <div>
                <p className="text-xs text-muted-foreground">Cycle Expected</p>
                <p className="font-semibold">₦{myTotalExpected.toLocaleString()}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Total Contributed</p>
                <p className="font-semibold text-primary">₦{myTotalContributed.toLocaleString()}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Outstanding</p>
                <p className="font-semibold">₦{myTotalRemaining.toLocaleString()}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Collection Position</p>
                <p className="font-semibold">
                  #{mySlot.slot_order} ({formatOrdinal(mySlot.slot_order)} of {totalRounds})
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Collection Date</p>
                <p className="font-semibold">
                  {myPayoutRound
                    ? new Date(myPayoutRound.due_date).toLocaleDateString()
                    : 'Scheduled'}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Payout Status</p>
                <p className="font-semibold">
                  {myHasReceivedPayout
                    ? mySlot.collected_at
                      ? `Paid (${new Date(mySlot.collected_at).toLocaleDateString()})`
                      : 'Already Paid Out'
                    : isMyPayoutRoundAwaitingResolution
                    ? 'Awaiting Resolution'
                    : `Pending (${frequencyNoun} ${mySlot.slot_order})`}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {myPayoutRound && isMyPayoutRoundAwaitingResolution && (
        <Card className="border-amber-500/40 bg-amber-50/40">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base sm:text-lg">
                  Your Collection Is Awaiting Full Funding
                </CardTitle>
                <CardDescription>
                  Scheduled for {frequencyNoun} {myPayoutRound.round_number} (
                  {formatPeriodHeading(myPayoutRound.due_date, cycle.frequency)}). Payout will not be marked completed until full funding is verified.
                </CardDescription>
              </div>
              <Badge variant="outline" className="border-amber-500/40 text-amber-900">
                Awaiting Resolution
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="overflow-x-auto rounded border bg-background">
              <table className="w-full text-xs sm:text-sm">
                <thead className="bg-muted/40 text-[11px] uppercase text-muted-foreground border-b">
                  <tr className="text-left">
                    <th className="py-1.5 px-3">Description</th>
                    <th className="py-1.5 px-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  <tr>
                    <td className="py-1.5 px-3 text-muted-foreground">Expected Collection</td>
                    <td className="py-1.5 px-3 text-right font-semibold">
                      ₦{myPayoutRoundExpected.toLocaleString()}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 text-muted-foreground">Confirmed Contributions</td>
                    <td className="py-1.5 px-3 text-right font-semibold text-primary">
                      ₦{myPayoutRoundCollected.toLocaleString()}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 text-muted-foreground">Outstanding</td>
                    <td className="py-1.5 px-3 text-right font-semibold text-destructive">
                      ₦{myPayoutRoundOutstanding.toLocaleString()}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 text-muted-foreground">Collection Status</td>
                    <td className="py-1.5 px-3 text-right font-semibold text-amber-900">
                      Awaiting Resolution
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="text-xs text-muted-foreground">
              {myPayoutRoundUnpaidCount} contribution(s) are currently outstanding before full funding is complete. Individual personal details remain private.
            </p>
            <p className="text-xs font-medium text-foreground rounded border bg-background px-2.5 py-2">
              Position Protected: Your #{myPayoutRound.round_number} collection position remains assigned exclusively to you and will not be transferred because another member defaulted. Subsequent rounds can still open while your payout awaits full funding.
            </p>
          </CardContent>
        </Card>
      )}

      {(() => {
        const cycleTotalCollected = contributions.reduce(
          (sum, c) => sum + Number(c.amount_paid || 0),
          0
        );
        const openedRoundIds = new Set(
          rounds
            .filter(
              (r) =>
                cycle.status === 'completed' || r.round_number <= Number(cycle.current_round || 1)
            )
            .map((r) => r.id)
        );
        const cycleTotalOutstanding = contributions
          .filter((c) => openedRoundIds.has(c.round_id))
          .reduce(
            (sum, c) => sum + Math.max(0, Number(c.amount_due || 0) - Number(c.amount_paid || 0)),
            0
          );
        const nextCollectionRound =
          cycle.status === 'active'
            ? rounds.find((r) => r.round_number === Number(cycle.current_round || 1) + 1) || null
            : null;
        const nextCollectionRecipient = nextCollectionRound
          ? memberMap.get(nextCollectionRound.recipient_user_id)
          : null;
        const activeTurnRound =
          rounds.find((r) => r.round_number === Number(cycle.current_round || 1)) ||
          selectedRound ||
          null;
        const activeTurnRecipient = activeTurnRound
          ? memberMap.get(activeTurnRound.recipient_user_id)
          : null;
        const activeTurnCollected = activeTurnRound
          ? contributions
              .filter((c) => c.round_id === activeTurnRound.id)
              .reduce((sum, c) => sum + Number(c.amount_paid || 0), 0)
          : 0;
        const activeTurnExpected = activeTurnRound ? Number(activeTurnRound.expected_total || 0) : 0;
        const activeTurnOutstanding = Math.max(0, activeTurnExpected - activeTurnCollected);
        const activeTurnPendingClaimsCount = activeTurnRound
          ? paymentClaims.filter(
              (pc) => pc.round_id === activeTurnRound.id && pc.status === 'verification_pending'
            ).length
          : 0;
        const totalOverdueAmount = overdueWorkflowItems.reduce(
          (sum, item) => sum + item.derived.remaining,
          0
        );
        const overdueMemberCount = new Set(overdueWorkflowItems.map((i) => i.member.id)).size;
        const openDefaults = defaults.filter((d) => d.status !== 'resolved');
        const replacementAuditEvents = orderHistory.filter((h) =>
          h.reason.toUpperCase().includes('REPLACEMENT')
        );
        const totalResolvedAmount = defaultResolutions.reduce(
          (sum, r) => sum + Number(r.amount_resolved || 0),
          0
        );

        return (
          <Tabs
            value={activeDashboardSection}
            onValueChange={(v) =>
              setActiveDashboardSection(v as 'overview' | 'payouts' | 'defaults')
            }
            className="space-y-6"
          >
            <TabsList className="grid w-full grid-cols-1 sm:grid-cols-3 h-auto gap-1 p-1">
              <TabsTrigger value="overview" className="py-2 text-xs sm:text-sm">
                Contribution Overview
              </TabsTrigger>
              <TabsTrigger value="payouts" className="py-2 text-xs sm:text-sm">
                Payout Management
              </TabsTrigger>
              <TabsTrigger value="defaults" className="py-2 text-xs sm:text-sm flex items-center gap-1.5">
                <span>Default &amp; Resolution Centre</span>
                {(overdueWorkflowItems.length > 0 || openDefaults.length > 0) && (
                  <Badge variant="destructive" className="h-5 px-1.5 text-[10px]">
                    {Math.max(overdueWorkflowItems.length, openDefaults.length)}
                  </Badge>
                )}
              </TabsTrigger>
            </TabsList>

            <TabsContent value="overview" className="space-y-6 mt-0">
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">Contribution Overview</CardTitle>
                  <CardDescription className="text-xs">
                    Live cycle totals, current round standing, and scheduled collection order.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 text-sm">
                    <div>
                      <p className="text-xs text-muted-foreground">Total Members</p>
                      <p className="font-bold text-lg">{totalRounds}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">{frequencyNoun} Contribution</p>
                      <p className="font-bold text-lg">₦{contributionAmount.toLocaleString()}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Current Round</p>
                      <p className="font-bold text-lg">
                        {cycle.status === 'completed'
                          ? `${totalRounds} of ${totalRounds}`
                          : `${cycle.current_round} of ${totalRounds}`}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Total Collected</p>
                      <p className="font-bold text-lg text-primary">
                        ₦{cycleTotalCollected.toLocaleString()}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Outstanding Contributions</p>
                      <p
                        className={`font-bold text-lg ${
                          cycleTotalOutstanding > 0 ? 'text-destructive' : ''
                        }`}
                      >
                        ₦{cycleTotalOutstanding.toLocaleString()}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Next Collection Recipient</p>
                      <p className="font-semibold text-sm leading-tight mt-0.5">
                        {cycle.status === 'completed'
                          ? 'Cycle Completed'
                          : nextCollectionRound
                          ? `${
                              nextCollectionRecipient?.id === currentUserId
                                ? 'You'
                                : nextCollectionRecipient?.display_name || 'Member'
                            } (${frequencyNoun} ${nextCollectionRound.round_number})`
                          : 'Final Round Active'}
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <div className="grid gap-8 lg:grid-cols-3">
                <div className="lg:col-span-2 space-y-6">
          {selectedRound && (
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <CardTitle>
                        Current Collection · {selectedRoundPeriod} ({selectedRoundLabel})
                      </CardTitle>
                      {selectedRound.round_number === cycle.current_round &&
                        cycle.status === 'active' && (
                          <Badge variant="outline" className="text-primary border-primary/30">
                            Current Round
                          </Badge>
                        )}
                    </div>
                    <CardDescription>
                      Recipient:{' '}
                      <strong className="text-foreground">
                        {selectedRecipient?.id === currentUserId
                          ? 'You'
                          : selectedRecipient?.display_name || 'Member'}
                      </strong>{' '}
                      · Contribution deadline:{' '}
                      {new Date(
                        selectedRound.contribution_deadline || selectedRound.due_date
                      ).toLocaleDateString()}{' '}
                      · Payout date: {new Date(selectedRound.due_date).toLocaleDateString()}
                    </CardDescription>
                  </div>
                  <Badge
                    variant={
                      isSelectedShortfallBlocked
                        ? 'destructive'
                        : selectedRound.payout_status === 'paid_out'
                        ? 'outline'
                        : 'secondary'
                    }
                    className={
                      selectedRound.payout_status === 'paid_out'
                        ? 'text-primary border-primary/30'
                        : selectedRound.payout_status === 'ready_for_payout'
                        ? 'border-amber-500/40 bg-amber-50 text-amber-700'
                        : ''
                    }
                  >
                    {selectedRound.payout_status === 'paid_out'
                      ? 'Successfully Paid'
                      : isSelectedShortfallBlocked
                      ? 'Collection Shortfall – Payout Blocked'
                      : selectedRound.payout_status === 'ready_for_payout'
                      ? 'Ready for Payout'
                      : 'Awaiting Collection'}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-5">
                {isSelectedShortfallBlocked && (
                  <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3.5 text-xs space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-destructive flex items-center gap-1.5">
                        <Lock className="h-3.5 w-3.5" />
                        Collection Shortfall – Payout Blocked (No Reserve Fund)
                      </span>
                      <Badge variant="destructive" className="text-[10px]">
                        Blocked
                      </Badge>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded border bg-background p-2.5">
                      <div>
                        <p className="text-[11px] text-muted-foreground">Expected Collection</p>
                        <p className="font-semibold">
                          ₦{Number(selectedRound.expected_total).toLocaleString()}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-muted-foreground">Amount Collected</p>
                        <p className="font-semibold text-primary">
                          ₦{selectedRoundCollected.toLocaleString()}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-muted-foreground">Outstanding Shortfall</p>
                        <p className="font-semibold text-destructive">
                          ₦{selectedRoundOutstanding.toLocaleString()}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-muted-foreground">Payout Status</p>
                        <p className="font-semibold text-destructive">Blocked</p>
                      </div>
                    </div>
                    <p className="text-muted-foreground">
                      Strict Rotation with Continuous Collection: Subsequent rounds stay open so members can keep contributing cleanly, while this underfunded payout cannot be authorized until the full ₦{Number(selectedRound.expected_total).toLocaleString()} is collected.
                    </p>
                  </div>
                )}
                <div className="rounded-lg border bg-muted/30 p-3 space-y-3">
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                    <div>
                      <p className="text-muted-foreground">Recipient</p>
                      <p className="font-semibold text-sm truncate">
                        {selectedRecipient?.id === currentUserId
                          ? 'You'
                          : selectedRecipient?.display_name || 'Member'}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Collection Target</p>
                      <p className="font-semibold text-sm">
                        ₦{Number(selectedRound.expected_total).toLocaleString()}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Amount Received</p>
                      <p className="font-semibold text-sm text-primary">
                        ₦{selectedRoundCollected.toLocaleString()}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Outstanding</p>
                      <p className="font-semibold text-sm">
                        ₦{selectedRoundOutstanding.toLocaleString()}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Progress</p>
                      <p className="font-semibold text-sm">{selectedRoundPercent}%</p>
                    </div>
                  </div>
                  <Progress value={selectedRoundPercent} className="h-2" />
                </div>

                {countdownMessage && (
                  <div className="rounded-lg border bg-primary/5 border-primary/20 px-3.5 py-2.5 text-xs sm:text-sm flex items-center gap-2">
                    <CalendarClock className="h-4 w-4 text-primary flex-shrink-0" />
                    <span className="font-medium text-foreground">{countdownMessage}</span>
                  </div>
                )}

                {isAdmin && outstandingReminderItems.length > 0 && (
                  <div className="rounded-lg border bg-muted/20 p-3 space-y-2.5">
                    {!senderPhoneNumber && (
                      <div className="rounded border border-amber-500/40 bg-amber-50 px-2.5 py-2 text-xs text-amber-900">
                        Register your WhatsApp number in{' '}
                        <Link href="/settings" className="underline font-medium">
                          Profile Settings
                        </Link>{' '}
                        before sending direct WhatsApp reminders.
                      </div>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold flex items-center gap-1.5">
                        <Bell className="h-3.5 w-3.5 text-primary" />
                        Deadline Reminders ({outstandingReminderItems.length} outstanding)
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() =>
                          handleCopyText(
                            outstandingReminderItems
                              .map((item) => `${item.member.display_name || 'Member'}: ${item.message}`)
                              .join('\n'),
                            `Copied ${outstandingReminderItems.length} reminder message(s) for unpaid members only.`
                          )
                        }
                      >
                        <Copy className="h-3 w-3 mr-1" />
                        Copy All Pending Reminders
                      </Button>
                    </div>
                    <div className="space-y-1.5 max-h-40 overflow-y-auto">
                      {outstandingReminderItems.map((item) => (
                        <div
                          key={item.contributionId}
                          className="flex flex-wrap items-center justify-between gap-2 rounded bg-background border px-2.5 py-1.5 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <span className="font-medium">
                              {item.member.display_name || 'Member'}:
                            </span>{' '}
                            <span className="text-muted-foreground">{item.message}</span>
                          </div>
                          <div className="flex items-center gap-1 flex-shrink-0">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-6 px-2 text-xs"
                              onClick={() =>
                                handleCopyText(
                                  item.message,
                                  `Copied reminder for ${item.member.display_name || 'member'}.`
                                )
                              }
                            >
                              <Copy className="h-3 w-3 mr-1" />
                              Copy
                            </Button>
                            {senderPhoneNumber ? (
                              <Button asChild variant="ghost" size="sm" className="h-6 px-2 text-xs">
                                <a
                                  href={buildWhatsAppUrl(item.member.phone_number, item.message)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  <Send className="h-3 w-3 mr-1" />
                                  {item.member.phone_number ? 'Send to WhatsApp' : 'WhatsApp'}
                                </a>
                              </Button>
                            ) : (
                              <Button asChild variant="outline" size="sm" className="h-6 px-2 text-xs">
                                <Link href="/settings">Register #</Link>
                              </Button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {pendingClaimsForRound.length > 0 && (
                  <div className="rounded-lg border border-amber-500/40 bg-amber-50 p-3 text-xs text-amber-900 flex items-center gap-2">
                    <Clock className="h-4 w-4 flex-shrink-0" />
                    <span>
                      <strong>{pendingClaimsForRound.length}</strong> payment confirmation(s) awaiting verification. Unverified claims are not counted toward Amount Collected until confirmed.
                    </span>
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between px-2 pb-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    <span>Member Contributions (Member · Expected · Paid)</span>
                    <span>Status</span>
                  </div>
                  <ul className="space-y-2 text-sm">
                  {selectedRoundContribs.map((contrib) => {
                    const member = memberMap.get(contrib.user_id);
                    if (!member) return null;
                    const isSelf = member.id === currentUserId;
                    const memberLabel = member.display_name || 'Member';
                    const pendingClaimsForMember = pendingClaimsForRound.filter(
                      (c) => c.contribution_id === contrib.id
                    );
                    const confirmedClaimsForMember = paymentClaims.filter(
                      (c) => c.contribution_id === contrib.id && c.status === 'confirmed'
                    );
                    const {
                      paidAmount,
                      remaining,
                      isConfirmed,
                      hasPendingClaim,
                      isPartiallyPaid,
                      isOverdue,
                      daysPastDeadline,
                    } = deriveContributionObligation(
                      contrib,
                      pendingClaimsForMember,
                      selectedRoundDeadline,
                      todayISO,
                      gracePeriodDays,
                      defaultByContributionId.get(contrib.id)
                    );

                    const canRemind =
                      isAdmin &&
                      !isSelf &&
                      !isConfirmed &&
                      !hasPendingClaim &&
                      selectedRound.payout_status !== 'paid_out';

                    return (
                      <li
                        key={contrib.id}
                        className="flex flex-col gap-2 rounded-md border bg-background p-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Avatar className="h-7 w-7">
                              <AvatarImage src={member.avatar_url || undefined} />
                              <AvatarFallback>{getInitials(member.display_name)}</AvatarFallback>
                            </Avatar>
                            <div>
                              <span className="font-medium">{isSelf ? 'You' : memberLabel}</span>
                              {member.id === selectedRound.recipient_user_id && (
                                <Badge variant="outline" className="ml-2 text-xs">
                                  Collecting This {frequencyNoun}
                                </Badge>
                              )}
                              <p className="text-xs text-muted-foreground">
                                Expected: ₦{Number(contrib.amount_due).toLocaleString()} · Paid: ₦
                                {paidAmount.toLocaleString()}
                                {remaining > 0 && ` · Outstanding: ₦${remaining.toLocaleString()}`}
                              </p>
                            </div>
                          </div>

                          {isConfirmed ? (
                            <Badge variant="outline" className="text-primary border-primary/30">
                              Confirmed
                            </Badge>
                          ) : (
                            <div className="flex flex-wrap items-center gap-2">
                              {hasPendingClaim && (
                                <Badge
                                  variant="outline"
                                  className="border-blue-500/40 bg-blue-50 text-blue-700"
                                >
                                  Verification Pending
                                </Badge>
                              )}
                              {isPartiallyPaid && (
                                <Badge
                                  variant="outline"
                                  className="border-amber-500/40 bg-amber-50 text-amber-700"
                                >
                                  Partially Paid
                                </Badge>
                              )}
                               {isOverdue && (
                                <Badge variant="destructive">
                                  {daysPastDeadline <= gracePeriodDays
                                    ? `Overdue (${Math.max(0, gracePeriodDays - daysPastDeadline)}d grace)`
                                    : defaultByContributionId.has(contrib.id)
                                    ? 'Default Recorded'
                                    : 'Overdue · Escalate'}
                                </Badge>
                              )}
                              {!hasPendingClaim && !isPartiallyPaid && !isOverdue && (
                                <Badge variant="secondary">Pending</Badge>
                              )}

                              {isSelf && remaining > 0 && selectedRound.payout_status !== 'paid_out' && (
                                <SubmitPaymentClaimDialog
                                  contribution={contrib}
                                  groupId={groupId}
                                  roundLabel={selectedRoundLabel}
                                  recipientName={selectedRecipient?.display_name || 'Collector'}
                                />
                              )}

                              {isRoundVerifier && remaining > 0 && (
                                <RecordRotationalContributionDialog
                                  contribution={contrib}
                                  groupId={groupId}
                                  roundLabel={selectedRoundLabel}
                                  memberName={memberLabel}
                                />
                              )}

                              {canRemind && (
                                <Dialog>
                                  <DialogTrigger asChild>
                                    <Button variant="ghost" size="sm">
                                      <Handshake className="h-4 w-4 mr-1" />
                                      Remind {memberLabel}
                                    </Button>
                                  </DialogTrigger>
                                  <DialogContent className="max-h-[90vh] overflow-y-auto">
                                    <DialogHeader>
                                      <DialogTitle>Send a Gentle Reminder</DialogTitle>
                                    </DialogHeader>
                                    <GentleReminderForm
                                      recipient={member}
                                      expense={{
                                        description: `${groupName} (${selectedRoundLabel})`,
                                        is_pay_when_you_can: false,
                                        expense_splits: [
                                          { user_id: member.id, amount: remaining },
                                        ],
                                      }}
                                      groupName={groupName}
                                      groupId={groupId}
                                      senderPhoneNumber={senderPhoneNumber}
                                      remainingAmount={remaining}
                                      amountPaid={paidAmount}
                                      totalShareAmount={Number(contrib.amount_due)}
                                    />
                                  </DialogContent>
                                </Dialog>
                              )}
                            </div>
                          )}
                        </div>

                        {confirmedClaimsForMember.length > 0 && (
                          <div className="ml-9 flex flex-wrap gap-1.5 pt-1 text-[11px] text-muted-foreground">
                            {confirmedClaimsForMember.map((tx) => (
                              <span
                                key={tx.id}
                                className="rounded bg-primary/5 border border-primary/20 px-2 py-0.5 text-primary"
                              >
                                ✓ ₦{Number(tx.amount).toLocaleString()} on{' '}
                                {new Date(tx.payment_date).toLocaleDateString()}
                                {tx.reference ? ` (${tx.reference})` : ''}
                              </span>
                            ))}
                          </div>
                        )}

                        {pendingClaimsForMember.length > 0 && (
                          <div className="ml-9 space-y-1.5 border-t pt-2">
                            {pendingClaimsForMember.map((claim) => (
                              <div
                                key={claim.id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded bg-blue-50/60 px-2.5 py-1.5 text-xs"
                              >
                                <span>
                                  <strong>Payment Submitted:</strong> ₦
                                  {Number(claim.amount).toLocaleString()} via{' '}
                                  {claim.payment_method.replace(/_/g, ' ')} on{' '}
                                  {new Date(claim.payment_date).toLocaleDateString()}
                                  {claim.reference ? ` · Ref: ${claim.reference}` : ''}
                                </span>
                                {isRoundVerifier && (
                                  <VerifyClaimButtons
                                    claim={claim}
                                    groupId={groupId}
                                    memberName={memberLabel}
                                  />
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
                </div>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Collection Schedule</CardTitle>
              <CardDescription>
                All {totalRounds} scheduled members, positions, collection dates, and payout statuses. Select any row to view its contributions.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                      <th className="py-2 pr-3">Pos</th>
                      <th className="py-2 pr-3">Member</th>
                      <th className="py-2 pr-3">Collection Date</th>
                      <th className="py-2 pr-3">Deadline</th>
                      <th className="py-2 pr-3">Pool</th>
                      <th className="py-2 pr-3">Account Visibility</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {rounds.map((round) => {
                      const recipient = memberMap.get(round.recipient_user_id);
                      const isSelected = selectedRound?.id === round.id;
                      const isActiveAccountRound =
                        cycle.status === 'active' &&
                        round.round_number === cycle.current_round &&
                        round.payout_status !== 'paid_out';
                      return (
                        <tr
                          key={round.id}
                          onClick={() => setSelectedRoundNumber(round.round_number)}
                          className={`cursor-pointer transition-colors hover:bg-muted/40 ${
                            isSelected ? 'bg-primary/5 font-medium' : ''
                          }`}
                        >
                          <td className="py-2.5 pr-3 font-mono text-xs">
                            #{round.round_number}
                          </td>
                          <td className="py-2.5 pr-3">
                            {recipient?.id === currentUserId
                              ? 'You'
                              : recipient?.display_name || 'Member'}
                          </td>
                          <td className="py-2.5 pr-3 text-muted-foreground">
                            {new Date(round.due_date).toLocaleDateString()}
                          </td>
                          <td className="py-2.5 pr-3 text-muted-foreground">
                            {new Date(
                              round.contribution_deadline || round.due_date
                            ).toLocaleDateString()}
                          </td>
                          <td className="py-2.5 pr-3">
                            ₦{Number(round.expected_total).toLocaleString()}
                          </td>
                          <td className="py-2.5 pr-3">
                            {isActiveAccountRound ? (
                              <Badge variant="outline" className="text-primary border-primary/30 text-[11px]">
                                Visible (Active Turn)
                              </Badge>
                            ) : round.payout_status === 'paid_out' ? (
                              <Badge variant="secondary" className="text-[11px]">
                                Hidden (Revoked)
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-muted-foreground text-[11px]">
                                Hidden
                              </Badge>
                            )}
                          </td>
                          <td className="py-2.5">
                            <Badge
                              variant={round.payout_status === 'paid_out' ? 'outline' : 'secondary'}
                              className={
                                round.payout_status === 'paid_out'
                                  ? 'text-primary border-primary/30'
                                  : ''
                              }
                            >
                              {round.payout_status === 'paid_out'
                                ? 'Successfully Paid'
                                : round.payout_status === 'ready_for_payout'
                                ? 'Ready for Payout'
                                : 'Awaiting Collection'}
                            </Badge>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <History className="h-4 w-4" />
                Contribution &amp; Payout History
              </CardTitle>
              <CardDescription>
                Complete group ledger showing every round, verified payment transaction, and recipient payout.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {paymentClaims.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No individual payment transactions recorded yet. All confirmed contributions and payouts will appear here for every member.
                </p>
              ) : (
                <div className="max-h-72 overflow-y-auto rounded-md border">
                  <table className="w-full text-xs sm:text-sm">
                    <thead className="sticky top-0 bg-muted/70 text-xs uppercase text-muted-foreground border-b">
                      <tr className="text-left">
                        <th className="py-2 px-3">Member</th>
                        <th className="py-2 px-3">{frequencyNoun}</th>
                        <th className="py-2 px-3">Amount</th>
                        <th className="py-2 px-3">Date &amp; Method</th>
                        <th className="py-2 px-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {paymentClaims.map((claim) => {
                        const payer = memberMap.get(claim.user_id);
                        const claimRound = roundById.get(claim.round_id);
                        return (
                          <tr key={claim.id} className="hover:bg-muted/30">
                            <td className="py-2 px-3 font-medium">
                              {payer?.id === currentUserId
                                ? 'You'
                                : payer?.display_name || 'Member'}
                            </td>
                            <td className="py-2 px-3 text-muted-foreground">
                              {claimRound ? `${frequencyNoun} ${claimRound.round_number}` : 'Round'}
                            </td>
                            <td className="py-2 px-3 font-semibold">
                              ₦{Number(claim.amount).toLocaleString()}
                            </td>
                            <td className="py-2 px-3 text-muted-foreground">
                              {new Date(claim.payment_date).toLocaleDateString()} ·{' '}
                              {claim.payment_method.replace(/_/g, ' ')}
                              {claim.reference ? ` (${claim.reference})` : ''}
                            </td>
                            <td className="py-2 px-3">
                              <Badge
                                variant={
                                  claim.status === 'confirmed'
                                    ? 'outline'
                                    : claim.status === 'rejected'
                                    ? 'destructive'
                                    : 'secondary'
                                }
                                className={
                                  claim.status === 'confirmed'
                                    ? 'text-primary border-primary/30'
                                    : claim.status === 'verification_pending'
                                    ? 'bg-blue-50 text-blue-700 border-blue-300'
                                    : ''
                                }
                              >
                                {claim.status === 'confirmed'
                                  ? 'Confirmed'
                                  : claim.status === 'rejected'
                                  ? 'Rejected'
                                  : 'Verification Pending'}
                              </Badge>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          {orderHistory.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <History className="h-4 w-4" />
                  Order Change Audit History
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2 text-xs">
                  {orderHistory.map((item) => {
                    const actor = item.changed_by ? memberMap.get(item.changed_by) : null;
                    return (
                      <li key={item.id} className="rounded border bg-muted/20 p-2.5">
                        <p className="font-medium">
                          Changed by {actor?.display_name || 'Admin'} on{' '}
                          {new Date(item.created_at).toLocaleString()}
                        </p>
                        <p className="text-muted-foreground mt-0.5">Reason: {item.reason}</p>
                      </li>
                    );
                  })}
                </ul>
              </CardContent>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          {selectedRound && (
            <Card className="border-primary/25 bg-primary/5">
              <CardHeader className="pb-3">
                <CardDescription className="text-xs uppercase tracking-wider font-semibold text-primary">
                  Payout Details
                </CardDescription>
                <div className="flex items-center gap-3 pt-1">
                  <Avatar className="h-10 w-10">
                    <AvatarImage src={selectedRecipient?.avatar_url || undefined} />
                    <AvatarFallback>
                      {getInitials(selectedRecipient?.display_name || null)}
                    </AvatarFallback>
                  </Avatar>
                  <div>
                    <CardTitle className="text-xl">
                      {selectedRecipient?.id === currentUserId
                        ? 'You'
                        : selectedRecipient?.display_name || 'Member'}
                    </CardTitle>
                    <p className="text-xs text-muted-foreground">
                      Scheduled {formatOrdinal(selectedRound.round_number)} Recipient
                    </p>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-2.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Recipient:</span>
                  <span className="font-medium">
                    {selectedRecipient?.display_name || 'Member'}
                    {selectedRecipient?.id === currentUserId ? ' (You)' : ''}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Collection Round:</span>
                  <span className="font-medium">
                    {selectedRound.round_number} of {totalRounds}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Expected Amount:</span>
                  <span className="font-semibold">
                    ₦{Number(selectedRound.expected_total).toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Collected Amount:</span>
                  <span className="font-semibold text-primary">
                    ₦{selectedRoundCollected.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Outstanding Contributions:</span>
                  <span className="font-semibold">
                    ₦{selectedRoundOutstanding.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Payout Rule:</span>
                  <span className="font-medium">
                    {(cycle.require_full_collection ?? true)
                      ? '100% Full Collection'
                      : 'Early Partial Allowed'}
                  </span>
                </div>
                <div className="flex items-center justify-between pt-1 border-t">
                  <span className="text-muted-foreground">Payout Status:</span>
                  <Badge
                    variant={
                      selectedRound.payout_status === 'paid_out'
                        ? 'outline'
                        : recipientPayoutStatusLabel === 'Ready for Payout'
                        ? 'default'
                        : 'secondary'
                    }
                    className={
                      selectedRound.payout_status === 'paid_out'
                        ? 'text-primary border-primary/30'
                        : ''
                    }
                  >
                    {recipientPayoutStatusLabel}
                  </Badge>
                </div>
                {selectedRoundOutstanding > 0 && selectedRound.payout_status !== 'paid_out' && (
                  <p className="rounded-md bg-background/80 border p-2.5 text-xs text-amber-800">
                    {(cycle.require_full_collection ?? true) ? (
                      <>
                        <strong>₦{selectedRoundOutstanding.toLocaleString()}</strong> remaining needed
                        before payout can be completed. Contributions do not auto-mark payout.
                      </>
                    ) : (
                      <>
                        Early partial payout enabled: <strong>₦{selectedRoundCollected.toLocaleString()}</strong>{' '}
                        collected so far (<strong>₦{selectedRoundOutstanding.toLocaleString()}</strong> still
                        outstanding).
                      </>
                    )}
                  </p>
                )}
                {(() => {
                  const recipientId = selectedRound.recipient_user_id;
                  const isRecipientSelf = recipientId === currentUserId;
                  const isTurnOpen =
                    cycle.status === 'active' &&
                    selectedRound.round_number === cycle.current_round &&
                    selectedRound.payout_status !== 'paid_out';
                  const clientRevealed =
                    revealedRoundAccount?.roundId === selectedRound.id
                      ? revealedRoundAccount.account
                      : null;
                  const serverTurnAccount =
                    turnPayoutAccount && turnPayoutAccount.user_id === recipientId
                      ? turnPayoutAccount
                      : null;
                  const activeTurnRoundForPay = activeTurnRound;
                  const unlockedAccount =
                    isTurnOpen && (clientRevealed || serverTurnAccount)
                      ? clientRevealed || serverTurnAccount
                      : isRecipientSelf && myPayoutAccount
                        ? revealedOwnAccount || myPayoutAccount
                        : null;
                  void activeTurnRoundForPay;
                  const isOwnMaskedPreview = Boolean(
                    unlockedAccount &&
                      isRecipientSelf &&
                      !isTurnOpen &&
                      !revealedOwnAccount &&
                      unlockedAccount.is_masked
                  );
                  const hasRegistered = registeredPayoutSet.has(recipientId);

                  if (unlockedAccount) {
                    return (
                      <div className="rounded-md border border-primary/30 bg-primary/5 p-3 text-xs space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-primary flex items-center gap-1.5">
                            <Landmark className="h-3.5 w-3.5" />
                            {isTurnOpen
                              ? `CURRENT COLLECTION RECIPIENT · Round #${selectedRound.round_number}`
                              : 'Your Registered Payout Account (Encrypted)'}
                          </span>
                          {isRecipientSelf && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-6 px-2 text-[11px]"
                              disabled={isRevealingOwnAccount}
                              onClick={() => {
                                if (revealedOwnAccount) {
                                  setRevealedOwnAccount(null);
                                  return;
                                }
                                startRevealOwnAccountTransition(async () => {
                                  const res = await revealOwnPayoutAccount({ groupId });
                                  if (res?.error || !res?.account) {
                                    toast({
                                      variant: 'destructive',
                                      title: res?.requiresAdditionalAuth
                                        ? 'Additional Authorization Required'
                                        : 'Could not reveal account number',
                                      description: res?.requiresAdditionalAuth
                                        ? 'Open "View / Update Payout Account" and confirm your registered phone, last 4 digits, or 6-digit OTP to reveal full details.'
                                        : res?.error || 'Unable to decrypt your saved details.',
                                    });
                                    return;
                                  }
                                  setRevealedOwnAccount(res.account);
                                });
                              }}
                            >
                              {isRevealingOwnAccount ? (
                                <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                              ) : (
                                <Eye className="h-3 w-3 mr-1" />
                              )}
                              {revealedOwnAccount ? 'Hide' : 'Reveal Full'}
                            </Button>
                          )}
                        </div>
                        <div className="grid grid-cols-2 gap-1 text-foreground">
                          <span className="text-muted-foreground">Bank Name:</span>
                          <span className="text-right font-medium">{unlockedAccount.bank_name}</span>
                          <span className="text-muted-foreground">Account Number:</span>
                          <span className="text-right font-mono font-semibold flex items-center justify-end gap-1.5">
                            {unlockedAccount.account_number}
                            {!isOwnMaskedPreview && (
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard.writeText(unlockedAccount.account_number);
                                  toast({ title: 'Account number copied' });
                                }}
                                className="text-primary hover:underline text-[11px] font-sans"
                                title="Copy account number"
                              >
                                Copy
                              </button>
                            )}
                          </span>
                          <span className="text-muted-foreground">Account Name:</span>
                          <span className="text-right font-medium">{unlockedAccount.account_name}</span>
                          {unlockedAccount.account_type && (
                            <>
                              <span className="text-muted-foreground">Account Type:</span>
                              <span className="text-right font-medium">{unlockedAccount.account_type}</span>
                            </>
                          )}
                        </div>
                        <p className="text-[11px] text-muted-foreground pt-1 border-t">
                          {isTurnOpen
                            ? 'Visibility auto-revokes once payout is confirmed and Round #' +
                              selectedRound.round_number +
                              ' completes.'
                            : `Private & AES-256-GCM encrypted at rest — hidden from Admin and members until Round #${selectedRound.round_number} becomes active.`}
                        </p>
                      </div>
                    );
                  }

                  return (
                    <div className="rounded-md border bg-muted/30 p-2.5 text-xs space-y-2">
                      <div className="flex items-start gap-2 text-muted-foreground">
                        <Lock className="h-3.5 w-3.5 mt-0.5 flex-shrink-0 text-primary" />
                        <span>
                          {hasRegistered
                            ? selectedRound.payout_status === 'paid_out'
                              ? 'Round Completed · Payout confirmed and bank details are hidden again.'
                              : isTurnOpen
                                ? `Active Collection Turn (Round #${selectedRound.round_number}) · Recipient payout account is ready. Reveal to view bank details (access is logged).`
                                : `Hidden · Unlocks only after Round #${cycle.current_round} payout completes and Round #${selectedRound.round_number} becomes active.`
                            : 'Collector has not registered a payout account yet.'}
                        </span>
                      </div>
                      {isTurnOpen && hasRegistered && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="w-full h-8 text-xs"
                          disabled={isRevealingPayout}
                          onClick={() => handleRevealRoundAccount(selectedRound.id)}
                        >
                          {isRevealingPayout ? (
                            <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                          ) : (
                            <Eye className="h-3.5 w-3.5 mr-1.5" />
                          )}
                          View Active Recipient Bank Details
                        </Button>
                      )}
                      {isRecipientSelf && !hasRegistered && (
                        <RegisterPayoutAccountDialog
                          groupId={groupId}
                          cycleId={cycle.id}
                          existingAccount={myPayoutAccount}
                          hasAnySavedAccounts={myPayoutAccounts.length > 0}
                          registeredPhoneNumber={senderPhoneNumber}
                          compact
                        />
                      )}
                    </div>
                  );
                })()}
                {selectedRound.payout_status === 'paid_out' && (
                  <div className="rounded-md bg-background/80 border p-2.5 text-xs space-y-1">
                    <p className="font-semibold text-primary">
                      Successfully Paid: ₦
                      {Number(
                        selectedRound.paid_out_amount ?? selectedRound.expected_total
                      ).toLocaleString()}
                    </p>
                    {selectedRound.paid_out_at && (
                      <p className="text-muted-foreground">
                        Payment Date: {new Date(selectedRound.paid_out_at).toLocaleDateString()}
                      </p>
                    )}
                    {selectedRound.payout_reference && (
                      <p className="text-muted-foreground">
                        Reference: {selectedRound.payout_reference}
                      </p>
                    )}
                    {selectedRound.payout_proof_url && (
                      <p className="text-muted-foreground break-all">
                        Proof: {selectedRound.payout_proof_url}
                      </p>
                    )}
                  </div>
                )}
                {isAdmin && selectedRound.payout_status !== 'paid_out' && (
                  <div className="pt-1">
                    <PayoutRoundDialog
                      round={selectedRound}
                      groupId={groupId}
                      roundLabel={selectedRoundLabel}
                      recipientName={selectedRecipient?.display_name || 'Recipient'}
                      totalCollected={selectedRoundCollected}
                      requireFullCollection={strictMustBeFullCollection}
                    />
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>Collection Order &amp; Totals</CardTitle>
                {isAdmin && cycle.status === 'active' && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <ChangeActiveOrderDialog
                      groupId={groupId}
                      slots={slots}
                      memberMap={memberMap}
                      currentRound={cycle.current_round}
                    />
                    <ReplaceMemberDialog
                      groupId={groupId}
                      slots={slots}
                      members={members}
                      memberMap={memberMap}
                      remainingByUser={remainingByUser}
                      contributedByUser={contributedByUser}
                    />
                  </div>
                )}
              </div>
              <CardDescription>
                Every member contributes ₦{contributionAmount.toLocaleString()} × {totalRounds}{' '}
                {totalRounds === 1 ? 'round' : 'rounds'} = ₦
                {(contributionAmount * totalRounds).toLocaleString()}.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="space-y-3">
                {slots.map((slot) => {
                  const member = memberMap.get(slot.user_id);
                  if (!member) return null;
                  const totalContributed = contributedByUser.get(slot.user_id) || 0;
                  const totalRemaining = remainingByUser.get(slot.user_id) || 0;
                  const overdueInfo = overdueByUser.get(slot.user_id);
                  const memberContributions = contributions.filter((c) => c.user_id === slot.user_id);
                  const isSelf = member.id === currentUserId;

                  return (
                    <li
                      key={slot.id}
                      className="flex flex-wrap items-center justify-between gap-2 text-sm"
                    >
                      <div className="flex items-center gap-2.5">
                        <Badge variant="outline" className="font-mono text-xs">
                          #{slot.slot_order}
                        </Badge>
                        <Avatar className="h-7 w-7">
                          <AvatarImage src={member.avatar_url || undefined} />
                          <AvatarFallback>{getInitials(member.display_name)}</AvatarFallback>
                        </Avatar>
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="font-medium">
                              {isSelf ? 'You' : member.display_name || 'Member'}
                            </p>
                            {canViewIndividualHistory && (
                              <MemberReliabilityDialog
                                memberName={member.display_name || 'Member'}
                                isSelf={isSelf}
                                record={reliabilityRecords[member.id]}
                              />
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            Paid: ₦{totalContributed.toLocaleString()}
                            {totalRemaining > 0 && ` · Owed: ₦${totalRemaining.toLocaleString()}`}
                          </p>
                          {slot.guarantor_name && slot.guarantor_status !== 'none' && (
                            <p className="text-[11px] text-muted-foreground">
                              Guarantor: {slot.guarantor_name} (
                              {slot.guarantor_status === 'confirmed'
                                ? 'Confirmed'
                                : slot.guarantor_status === 'declined'
                                ? 'Declined'
                                : 'Pending'}
                              )
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {overdueInfo && overdueInfo.count > 0 && (
                          <Badge variant="destructive" className="text-xs">
                            {overdueInfo.count} Overdue
                          </Badge>
                        )}
                        <Badge
                          variant={slot.has_collected ? 'outline' : 'secondary'}
                          className={slot.has_collected ? 'text-primary border-primary/30' : ''}
                        >
                          {slot.has_collected
                            ? totalRemaining > 0
                              ? 'Collected · Active Obligation'
                              : 'Collected · Completed'
                            : `${frequencyNoun} ${slot.slot_order}`}
                        </Badge>
                        <MemberObligationDialog
                          member={member}
                          isSelf={isSelf}
                          slot={slot}
                          frequency={cycle.frequency}
                          frequencyNoun={frequencyNoun}
                          rounds={rounds}
                          contributions={memberContributions}
                          paymentClaims={paymentClaims}
                          todayISO={todayISO}
                          onSelectRound={setSelectedRoundNumber}
                        />
                        {(isSelf || isAdmin || (slot.guarantor_name && slot.guarantor_status !== 'none')) && (
                          <GuarantorDialog
                            groupId={groupId}
                            groupName={groupName}
                            slot={slot}
                            memberName={member.display_name || 'Member'}
                            isSelf={isSelf}
                            isAdmin={isAdmin}
                          />
                        )}
                        {(isAdmin || (slot.sponsor_user_id && slot.sponsor_status !== 'none')) && (
                          <MemberSponsorDialog
                            groupId={groupId}
                            slot={slot}
                            memberName={member.display_name || 'Member'}
                            members={members}
                            memberMap={memberMap}
                            isAdmin={isAdmin}
                          />
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Handshake className="h-4 w-4 text-primary" />
                Optional Member Sponsors
              </CardTitle>
              <CardDescription>
                Social-trust endorsements by existing group members. Sponsorship signals trust and
                does not create automatic financial liability (separate from formal guarantors).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {slots.filter((s) => s.sponsor_user_id && s.sponsor_status !== 'none').length === 0 ? (
                <p className="text-muted-foreground">
                  No member sponsors requested yet. Admins can request a sponsor from any member
                  row above.
                </p>
              ) : (
                <ul className="space-y-2">
                  {slots
                    .filter((s) => s.sponsor_user_id && s.sponsor_status !== 'none')
                    .map((slot) => {
                      const member = memberMap.get(slot.user_id);
                      const sponsor = slot.sponsor_user_id
                        ? memberMap.get(slot.sponsor_user_id)
                        : null;
                      if (!member || !sponsor) return null;
                      return (
                        <li
                          key={`sponsor-${slot.id}`}
                          className="rounded border bg-muted/20 p-2.5 space-y-1"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold">
                              #{slot.slot_order}{' '}
                              {member.id === currentUserId
                                ? 'You'
                                : member.display_name || 'Member'}
                            </span>
                            <Badge
                              variant={
                                slot.sponsor_status === 'confirmed'
                                  ? 'outline'
                                  : slot.sponsor_status === 'declined'
                                  ? 'destructive'
                                  : 'secondary'
                              }
                              className={
                                slot.sponsor_status === 'confirmed'
                                  ? 'text-primary border-primary/30'
                                  : ''
                              }
                            >
                              {slot.sponsor_status === 'confirmed'
                                ? 'Sponsored ✓'
                                : slot.sponsor_status === 'declined'
                                ? 'Declined'
                                : 'Requested'}
                            </Badge>
                          </div>
                          <p className="text-muted-foreground">
                            Sponsor:{' '}
                            <strong className="text-foreground">
                              {sponsor.id === currentUserId
                                ? 'You'
                                : sponsor.display_name || 'Member'}
                            </strong>
                            {slot.sponsor_confirmed_at &&
                              ` · Confirmed ${new Date(slot.sponsor_confirmed_at).toLocaleDateString()}`}
                          </p>
                        </li>
                      );
                    })}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <UserCheck className="h-4 w-4 text-primary" />
                Optional Member Guarantors
              </CardTitle>
              <CardDescription>
                Optional documented guarantors nominated by members (especially helpful for early
                collection positions). Digital confirmation records consent only and does not
                replace enforceable legal agreements.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {slots.filter((s) => s.guarantor_name && s.guarantor_status !== 'none').length === 0 ? (
                <p className="text-muted-foreground">
                  No optional guarantors nominated yet. Members or Admins can nominate a guarantor
                  from any member row above.
                </p>
              ) : (
                <ul className="space-y-2">
                  {slots
                    .filter((s) => s.guarantor_name && s.guarantor_status !== 'none')
                    .map((slot) => {
                      const member = memberMap.get(slot.user_id);
                      if (!member) return null;
                      return (
                        <li
                          key={slot.id}
                          className="rounded border bg-muted/20 p-2.5 space-y-1"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold">
                              #{slot.slot_order} {member.id === currentUserId ? 'You' : member.display_name || 'Member'}
                            </span>
                            <Badge
                              variant={
                                slot.guarantor_status === 'confirmed'
                                  ? 'outline'
                                  : slot.guarantor_status === 'declined'
                                  ? 'destructive'
                                  : 'secondary'
                              }
                              className={
                                slot.guarantor_status === 'confirmed'
                                  ? 'text-primary border-primary/30'
                                  : ''
                              }
                            >
                              {slot.guarantor_status === 'confirmed'
                                ? 'Confirmed'
                                : slot.guarantor_status === 'declined'
                                ? 'Declined'
                                : 'Pending'}
                            </Badge>
                          </div>
                          <p className="text-muted-foreground">
                            Guarantor: <strong className="text-foreground">{slot.guarantor_name}</strong> ·{' '}
                            {slot.guarantor_contact}
                          </p>
                          {slot.guarantor_confirmed_at && (
                            <p className="text-muted-foreground">
                              Agreement Date:{' '}
                              {new Date(slot.guarantor_confirmed_at).toLocaleDateString()}
                            </p>
                          )}
                        </li>
                      );
                    })}
                </ul>
              )}
            </CardContent>
          </Card>

          {depositExpectedAmount > 0 && (
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <ShieldCheck className="h-4 w-4 text-primary" />
                    Commitment Deposit Vault
                  </CardTitle>
                  {isAdmin && totalDepositsAvailable > 0.01 && unpaidCycleContribs.length === 0 && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isDepositPending}
                      onClick={() => handleRefundDeposits()}
                    >
                      <RotateCcw className="h-3.5 w-3.5 mr-1" />
                      Return All
                    </Button>
                  )}
                </div>
                <CardDescription>
                  ₦{depositExpectedAmount.toLocaleString()} held per member separately from round pools.
                  Provides limited partial default protection — not a full multi-round guarantee.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="grid grid-cols-3 gap-2 rounded-md border bg-muted/20 p-2.5">
                  <div>
                    <p className="text-muted-foreground">Available Held</p>
                    <p className="font-semibold text-sm text-primary">
                      ₦{totalDepositsAvailable.toLocaleString()}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Applied to Defaults</p>
                    <p className="font-semibold text-sm">
                      ₦{totalDepositsApplied.toLocaleString()}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Returned</p>
                    <p className="font-semibold text-sm">
                      ₦{totalDepositsRefunded.toLocaleString()}
                    </p>
                  </div>
                </div>
                <ul className="space-y-2">
                  {slots.map((slot) => {
                    const member = memberMap.get(slot.user_id);
                    if (!member) return null;
                    const paid = Number(slot.deposit_paid || 0);
                    const applied = Number(slot.deposit_applied || 0);
                    const refunded = Number(slot.deposit_refunded || 0);
                    const available = Math.max(0, paid - applied - refunded);
                    const memberOwed = remainingByUser.get(slot.user_id) || 0;
                    const memberUnpaidContribs = contributions.filter(
                      (c) =>
                        c.user_id === slot.user_id &&
                        Number(c.amount_paid || 0) < Number(c.amount_due || 0) - 0.01
                    );
                    const canApplyToDefault =
                      isAdmin &&
                      cycle.status === 'active' &&
                      available > 0.01 &&
                      memberUnpaidContribs.length > 0;
                    const canReturnSingle =
                      isAdmin && available > 0.01 && memberOwed <= 0.01;

                    return (
                      <li
                        key={slot.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded border px-2.5 py-2"
                      >
                        <div>
                          <p className="font-medium text-sm">
                            {member.id === currentUserId ? 'You' : member.display_name || 'Member'}
                          </p>
                          <p className="text-muted-foreground">
                            Available: ₦{available.toLocaleString()} · Applied: ₦
                            {applied.toLocaleString()} · Returned: ₦{refunded.toLocaleString()}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Badge variant="outline" className="capitalize">
                            {(slot.deposit_status || 'pending').replace(/_/g, ' ')}
                          </Badge>
                          {canApplyToDefault && (
                            <ApplyDepositDefaultDialog
                              groupId={groupId}
                              slot={slot}
                              memberName={member.display_name || 'Member'}
                              availableDeposit={available}
                              unpaidContribs={memberUnpaidContribs}
                              rounds={rounds}
                              frequencyNoun={frequencyNoun}
                            />
                          )}
                          {canReturnSingle && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-7 px-2 text-xs"
                              disabled={isDepositPending}
                              onClick={() => handleRefundDeposits(slot.id)}
                            >
                              Return
                            </Button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </CardContent>
            </Card>
          )}

          {isAdmin && pendingPayoutOtpRequests.length > 0 && (
            <Card className="border-amber-500/35 bg-amber-50/40 dark:bg-amber-950/20">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-base">
                  <ShieldCheck className="h-4 w-4 text-amber-600" />
                  Account &amp; Bank Verification Requests
                </CardTitle>
                <CardDescription className="text-xs">
                  Guest members changing their saved payout account or recovering device access need a 6-digit one-time code sent to their registered WhatsApp number.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {pendingPayoutOtpRequests.map((req) => {
                  const requester = memberMap.get(req.user_id);
                  const isRecovery = req.purpose === 'guest_account_recovery';
                  return (
                    <div
                      key={req.id}
                      className="rounded-md border bg-background p-2.5 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <div className="flex items-center gap-1.5">
                          <p className="font-medium text-foreground">
                            {requester?.display_name || 'Member'}
                          </p>
                          <Badge variant="outline" className="text-[10px]">
                            {isRecovery ? 'Device Recovery' : 'Bank Update'}
                          </Badge>
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          Requested {new Date(req.created_at).toLocaleString()}
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 px-2.5 text-xs"
                        disabled={isDispatchingOtp}
                        onClick={() => {
                          startDispatchOtpTransition(async () => {
                            const res = await dispatchMemberPayoutOtp({
                              groupId,
                              targetUserId: req.user_id,
                              purpose: isRecovery
                                ? 'guest_account_recovery'
                                : 'update_payout_account',
                            });
                            if (res?.error) {
                              toast({
                                variant: 'destructive',
                                title: 'Could not issue code',
                                description: res.error,
                              });
                              return;
                            }
                            if (res?.whatsappUrl) {
                              window.open(res.whatsappUrl, '_blank', 'noopener,noreferrer');
                            }
                            toast({
                              title: 'One-Time Code Generated',
                              description: `WhatsApp message prepared for ${res?.memberName || 'member'} (expires in 10 minutes).`,
                            });
                            router.refresh();
                          });
                        }}
                      >
                        {isDispatchingOtp ? (
                          <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                        ) : (
                          <MessageCircle className="h-3.5 w-3.5 mr-1" />
                        )}
                        Send 6-Digit OTP via WhatsApp
                      </Button>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Lock className="h-4 w-4 text-primary" />
                Payout Account Visibility Log
              </CardTitle>
              <CardDescription className="text-xs">
                Accountability trail of when an active recipient&apos;s bank details were accessed and when visibility was revoked upon payout.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="rounded-md border bg-muted/20 p-2.5 space-y-1 text-[11px] text-muted-foreground">
                <p>
                  <strong className="text-foreground">Owner:</strong> Own bank details anytime ·{' '}
                  <strong className="text-foreground">Admin &amp; Members:</strong> Active round recipient only (controlled by round payout status).
                </p>
              </div>
              {payoutAccountAccessLogs.length === 0 ? (
                <p className="text-muted-foreground">
                  No payout bank details have been unlocked yet in this cycle.
                </p>
              ) : (
                <ul className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {payoutAccountAccessLogs.map((log) => {
                    const owner = memberMap.get(log.account_owner_user_id);
                    const accessor = memberMap.get(log.accessed_by_user_id);
                    const ownerName =
                      owner?.id === currentUserId
                        ? 'Your'
                        : `${owner?.display_name || 'Member'}'s`;
                    const accessorLabel =
                      accessor?.id === currentUserId
                        ? 'You'
                        : `${accessor?.display_name || 'Member'}${log.accessor_role === 'admin' ? ' (Admin)' : ''}`;
                    return (
                      <li key={log.id} className="rounded border bg-background p-2.5 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant="outline" className="font-mono text-[10px]">
                            Round #{log.round_number}
                          </Badge>
                          <Badge
                            variant={log.revoked_at ? 'secondary' : 'outline'}
                            className={!log.revoked_at ? 'text-primary border-primary/30 text-[10px]' : 'text-[10px]'}
                          >
                            {log.revoked_at ? 'Revoked (Paid)' : 'Active Round'}
                          </Badge>
                        </div>
                        <p className="text-foreground leading-snug">
                          {ownerName} payout details were accessed by{' '}
                          <strong>{accessorLabel}</strong> on{' '}
                          {new Date(log.accessed_at).toLocaleString()}.
                        </p>
                        {log.revoked_at && (
                          <p className="text-[11px] text-muted-foreground">
                            Visibility revoked on {new Date(log.revoked_at).toLocaleString()}.
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
            </TabsContent>

            <TabsContent value="payouts" className="space-y-6 mt-0">
              {activeTurnRound && (
                <Card className="border-primary/25">
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <CardTitle className="flex items-center gap-2 text-lg">
                          <Landmark className="h-5 w-5 text-primary" />
                          Payout Management · {frequencyNoun} {activeTurnRound.round_number}
                        </CardTitle>
                        <CardDescription className="text-xs">
                          Active recipient payout verification, privacy-guarded bank details, and disbursement controls.
                        </CardDescription>
                      </div>
                      <Badge
                        variant={
                          activeTurnRound.payout_status === 'paid_out'
                            ? 'outline'
                            : activeTurnOutstanding <= 0.01
                            ? 'default'
                            : 'secondary'
                        }
                      >
                        {activeTurnRound.payout_status === 'paid_out'
                          ? 'Paid Out'
                          : activeTurnOutstanding <= 0.01
                          ? 'Ready for Payout'
                          : 'Awaiting Full Funding'}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
                      <div>
                        <p className="text-xs text-muted-foreground">Current Recipient</p>
                        <p className="font-semibold">
                          {activeTurnRecipient?.id === currentUserId
                            ? 'You'
                            : activeTurnRecipient?.display_name || 'Member'}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Expected Payout</p>
                        <p className="font-semibold">₦{activeTurnExpected.toLocaleString()}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Amount Collected</p>
                        <p className="font-semibold text-primary">
                          ₦{activeTurnCollected.toLocaleString()}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Payout Verification</p>
                        <p className="font-semibold">
                          {activeTurnPendingClaimsCount > 0
                            ? `${activeTurnPendingClaimsCount} Pending Review`
                            : activeTurnOutstanding <= 0.01
                            ? 'All Payments Verified'
                            : `₦${activeTurnOutstanding.toLocaleString()} Unverified`}
                        </p>
                      </div>
                    </div>

                    <div className="rounded-md border bg-muted/20 p-3 text-xs space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-foreground flex items-center gap-1.5">
                          <Lock className="h-3.5 w-3.5 text-primary" />
                          Recipient Bank Details (When Authorized)
                        </span>
                        {cycle.status === 'active' &&
                          activeTurnRound.payout_status !== 'paid_out' &&
                          registeredPayoutSet.has(activeTurnRound.recipient_user_id) && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 px-2.5 text-xs"
                              disabled={isRevealingPayout}
                              onClick={() => handleRevealRoundAccount(activeTurnRound.id)}
                            >
                              {isRevealingPayout ? (
                                <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                              ) : (
                                <Eye className="h-3.5 w-3.5 mr-1" />
                              )}
                              Reveal Active Recipient Bank Details
                            </Button>
                          )}
                      </div>
                      {(() => {
                        const revealedForActive =
                          (revealedRoundAccount?.roundId === activeTurnRound.id
                            ? revealedRoundAccount.account
                            : null) ||
                          (turnPayoutAccount &&
                          turnPayoutAccount.user_id === activeTurnRound.recipient_user_id
                            ? turnPayoutAccount
                            : null);
                        if (activeTurnRound.payout_status === 'paid_out') {
                          return (
                            <p className="text-muted-foreground">
                              Round #{activeTurnRound.round_number} has been paid out. Recipient bank details are automatically hidden again.
                            </p>
                          );
                        }
                        if (revealedForActive) {
                          return (
                            <div className="grid grid-cols-2 gap-1 rounded border bg-background p-2.5">
                              <span className="text-muted-foreground">Bank Name:</span>
                              <span className="text-right font-medium">{revealedForActive.bank_name}</span>
                              <span className="text-muted-foreground">Account Number:</span>
                              <span className="text-right font-mono font-semibold">
                                {revealedForActive.account_number}
                              </span>
                              <span className="text-muted-foreground">Account Name:</span>
                              <span className="text-right font-medium">{revealedForActive.account_name}</span>
                            </div>
                          );
                        }
                        return (
                          <p className="text-muted-foreground">
                            {registeredPayoutSet.has(activeTurnRound.recipient_user_id)
                              ? 'Encrypted at rest. Authorized group members can click Reveal above during active payout processing (all access is logged).'
                              : 'Recipient has not registered a payout account yet.'}
                          </p>
                        );
                      })()}
                    </div>
                  </CardContent>
                </Card>
              )}

              <Card>
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">My Saved Payout Accounts</CardTitle>
                      <CardDescription className="text-xs">
                        You can save multiple bank accounts, with one active payout account selected for this cycle. Switching or modifying accounts requires verification.
                      </CardDescription>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <RegisterPayoutAccountDialog
                        groupId={groupId}
                        cycleId={cycle.id}
                        existingAccount={myPayoutAccount}
                        hasAnySavedAccounts={myPayoutAccounts.length > 0}
                        registeredPhoneNumber={senderPhoneNumber}
                        compact
                      />
                      {myPayoutAccounts.length > 0 && (
                        <RegisterPayoutAccountDialog
                          groupId={groupId}
                          cycleId={cycle.id}
                          existingAccount={myPayoutAccount}
                          hasAnySavedAccounts
                          addNew
                          registeredPhoneNumber={senderPhoneNumber}
                          compact
                        />
                      )}
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  {myPayoutAccounts.length === 0 ? (
                    <p className="text-muted-foreground">
                      No payout bank account saved yet. Register one so your collection turn can be verified securely.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {myPayoutAccounts.map((acc, idx) => (
                        <li
                          key={acc.id || `acct-${idx}`}
                          className="rounded-md border p-2.5 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-sm">{acc.bank_name}</span>
                              <span className="font-mono text-muted-foreground">
                                ({maskAccountNumber(acc.account_number)})
                              </span>
                              {acc.is_active !== false && (
                                <Badge variant="outline" className="text-primary border-primary/30 text-[10px]">
                                  Active for Cycle
                                </Badge>
                              )}
                              <Badge variant="secondary" className="text-[10px]">
                                {acc.verification_status || 'Pending'}
                              </Badge>
                            </div>
                            <p className="text-muted-foreground">Account Name: {acc.account_name}</p>
                          </div>
                          {acc.is_active === false && acc.id && (
                            <SwitchActivePayoutDialog
                              groupId={groupId}
                              cycleId={cycle.id}
                              account={acc}
                              registeredPhoneNumber={senderPhoneNumber}
                            />
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <History className="h-4 w-4" />
                    Payout History
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Chronological payout status, collected totals, and verified disbursement references across all rounds.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto rounded-md border">
                    <table className="w-full text-xs sm:text-sm">
                      <thead className="bg-muted/50 text-xs uppercase text-muted-foreground border-b">
                        <tr className="text-left">
                          <th className="py-2 px-3">Round</th>
                          <th className="py-2 px-3">Recipient</th>
                          <th className="py-2 px-3">Expected Payout</th>
                          <th className="py-2 px-3">Paid / Collected</th>
                          <th className="py-2 px-3">Status</th>
                          <th className="py-2 px-3">Reference / Proof</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {rounds.map((r) => {
                          const rec = memberMap.get(r.recipient_user_id);
                          const rCollected = contributions
                            .filter((c) => c.round_id === r.id)
                            .reduce((s, c) => s + Number(c.amount_paid || 0), 0);
                          return (
                            <tr key={r.id} className="hover:bg-muted/20">
                              <td className="py-2 px-3 font-medium">
                                {frequencyNoun} {r.round_number}
                                <p className="text-[11px] text-muted-foreground">
                                  {new Date(r.due_date).toLocaleDateString()}
                                </p>
                              </td>
                              <td className="py-2 px-3">
                                {rec?.id === currentUserId ? 'You' : rec?.display_name || 'Member'}
                              </td>
                              <td className="py-2 px-3">
                                ₦{Number(r.expected_total).toLocaleString()}
                              </td>
                              <td className="py-2 px-3 font-semibold text-primary">
                                ₦
                                {(r.payout_status === 'paid_out'
                                  ? Number(r.paid_out_amount || rCollected)
                                  : rCollected
                                ).toLocaleString()}
                              </td>
                              <td className="py-2 px-3">
                                <Badge
                                  variant={
                                    r.payout_status === 'paid_out'
                                      ? 'outline'
                                      : r.payout_status === 'ready_for_payout'
                                      ? 'default'
                                      : 'secondary'
                                  }
                                >
                                  {r.payout_status === 'paid_out'
                                    ? 'Paid Out'
                                    : r.payout_status === 'ready_for_payout'
                                    ? 'Ready'
                                    : 'Pending'}
                                </Badge>
                              </td>
                              <td className="py-2 px-3 text-xs text-muted-foreground">
                                {r.payout_reference || '—'}
                                {r.paid_out_at && ` · ${new Date(r.paid_out_at).toLocaleDateString()}`}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>

              {payoutAccessLogs.length > 0 && (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base flex items-center gap-2">
                      <Lock className="h-4 w-4 text-primary" />
                      Payout Access Audit Log
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Normalized payout access events recorded in `payout_access_logs`.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <ul className="space-y-1.5 text-xs">
                      {payoutAccessLogs.map((al) => {
                        const accessor = memberMap.get(al.accessed_by);
                        const relRound = roundById.get(al.round_id);
                        return (
                          <li key={al.id} className="rounded border p-2 flex flex-wrap justify-between gap-2">
                            <span>
                              <strong>
                                {accessor?.id === currentUserId
                                  ? 'You'
                                  : accessor?.display_name || 'Member'}
                              </strong>{' '}
                              accessed payout account for {frequencyNoun} {relRound?.round_number ?? '—'} (
                              {al.access_reason})
                            </span>
                            <span className="text-muted-foreground">
                              {new Date(al.accessed_at).toLocaleString()}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </CardContent>
                </Card>
              )}
            </TabsContent>

            <TabsContent value="defaults" className="space-y-6 mt-0">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <Card>
                  <CardContent className="pt-5">
                    <p className="text-xs text-muted-foreground">Members Overdue</p>
                    <p className="text-2xl font-bold text-destructive">{overdueMemberCount}</p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="pt-5">
                    <p className="text-xs text-muted-foreground">Total Amounts Overdue</p>
                    <p className="text-2xl font-bold text-destructive">
                      ₦{totalOverdueAmount.toLocaleString()}
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="pt-5">
                    <p className="text-xs text-muted-foreground">Default Records</p>
                    <p className="text-2xl font-bold">{defaults.length}</p>
                    <p className="text-xs text-muted-foreground">{openDefaults.length} active</p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="pt-5">
                    <p className="text-xs text-muted-foreground">Resolved Amount</p>
                    <p className="text-2xl font-bold text-primary">
                      ₦{totalResolvedAmount.toLocaleString()}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {defaultResolutions.length} resolution action(s)
                    </p>
                  </CardContent>
                </Card>
              </div>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-600" />
                    Members with Outstanding &amp; Overdue Contributions
                  </CardTitle>
                  <CardDescription className="text-xs">
                    {isAdmin || cycle.history_visibility !== 'hidden'
                      ? 'Active overdue obligations, flat late fees, and escalation controls.'
                      : 'Summary view: individual personal details remain hidden per group privacy rules.'}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  {overdueWorkflowItems.length === 0 ? (
                    <p className="text-muted-foreground">
                      No overdue contributions detected in this cycle right now.
                    </p>
                  ) : !isAdmin && cycle.history_visibility === 'hidden' ? (
                    <p className="text-muted-foreground">
                      {overdueWorkflowItems.length} overdue contribution(s) totalling ₦
                      {totalOverdueAmount.toLocaleString()} are currently under Admin review.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {overdueWorkflowItems.map((item) => (
                        <li
                          key={item.contribution.id}
                          className="rounded-md border p-3 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div>
                            <p className="font-semibold text-sm">
                              {item.member.id === currentUserId
                                ? 'You'
                                : item.member.display_name || 'Member'}{' '}
                              · {frequencyNoun} {item.round.round_number}
                            </p>
                            <p className="text-muted-foreground">
                              Overdue: <strong className="text-destructive">₦{item.derived.remaining.toLocaleString()}</strong>
                              {item.derived.lateFee > 0 && ` (+ ₦${item.derived.lateFee.toLocaleString()} fee)`} ·{' '}
                              {item.derived.daysPastDeadline} day(s) past deadline
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="outline">{item.derived.defaultStage.badgeLabel}</Badge>
                            {isAdmin && item.member.id !== currentUserId && (
                              <>
                                <GrantExtensionDialog
                                  groupId={groupId}
                                  contributionId={item.contribution.id}
                                  memberName={item.member.display_name || 'Member'}
                                  roundLabel={`${frequencyNoun} ${item.round.round_number}`}
                                />
                                <RecordDefaultDialog
                                  groupId={groupId}
                                  contributionId={item.contribution.id}
                                  memberName={item.member.display_name || 'Member'}
                                  roundLabel={`${frequencyNoun} ${item.round.round_number}`}
                                  amountOwed={item.derived.remaining}
                                  lateFeeAmount={lateFeeAmount}
                                  graceDays={gracePeriodDays}
                                  existingDefault={item.derived.defaultRecord}
                                />
                              </>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <Scale className="h-4 w-4 text-primary" />
                    Default History &amp; Resolution Progress
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Recorded contribution defaults and documented Recovery, Reserve, Replacement, or Extension outcomes.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4 text-xs">
                  {defaults.length === 0 ? (
                    <p className="text-muted-foreground">No defaults have been formally recorded in this cycle.</p>
                  ) : (
                    <ul className="space-y-2.5">
                      {defaults.map((def) => {
                        const defMember = memberMap.get(def.user_id);
                        const defRound = roundById.get(def.round_id);
                        const defResolutions = defaultResolutions.filter(
                          (res) => res.default_id === def.id
                        );
                        const showName =
                          isAdmin ||
                          def.user_id === currentUserId ||
                          cycle.history_visibility !== 'hidden';
                        return (
                          <li key={def.id} className="rounded-md border p-3 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <p className="font-semibold text-sm">
                                  {showName
                                    ? defMember?.id === currentUserId
                                      ? 'You'
                                      : defMember?.display_name || 'Member'
                                    : 'Group Member'}{' '}
                                  · {defRound ? `${frequencyNoun} ${defRound.round_number}` : 'Round'}
                                </p>
                                <p className="text-muted-foreground">
                                  Unpaid Amount: ₦{Number(def.amount_owed).toLocaleString()} · Recorded{' '}
                                  {new Date(def.created_at).toLocaleDateString()}
                                </p>
                                {def.notes && (
                                  <p className="text-muted-foreground mt-0.5">{def.notes}</p>
                                )}
                              </div>
                              <div className="flex items-center gap-2">
                                <Badge variant={def.status === 'resolved' ? 'outline' : 'destructive'}>
                                  {def.status === 'resolved'
                                    ? 'Resolved'
                                    : def.status === 'recovery_in_progress' ||
                                      def.status === 'dispute_resolution'
                                    ? 'Under Review'
                                    : 'Open'}
                                </Badge>
                                {isAdmin && (
                                  <RecordDefaultResolutionDialog
                                    groupId={groupId}
                                    defaultRecord={def}
                                    memberName={defMember?.display_name || 'Member'}
                                  />
                                )}
                              </div>
                            </div>
                            {defResolutions.length > 0 && (
                              <div className="rounded bg-muted/30 p-2 space-y-1">
                                <p className="font-semibold text-[11px] uppercase text-muted-foreground">
                                  Resolution Actions ({defResolutions.length})
                                </p>
                                {defResolutions.map((res) => {
                                  const approver = res.approved_by
                                    ? memberMap.get(res.approved_by)
                                    : null;
                                  return (
                                    <p key={res.id} className="text-[11px]">
                                      <strong>{res.resolution_type}</strong> · ₦
                                      {Number(res.amount_resolved).toLocaleString()} on{' '}
                                      {new Date(res.resolution_date).toLocaleDateString()}
                                      {approver ? ` (Approved by ${approver.display_name || 'Admin'})` : ''}
                                      {res.notes ? ` — ${res.notes}` : ''}
                                    </p>
                                  );
                                })}
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle className="text-base flex items-center gap-2">
                        <UserCog className="h-4 w-4 text-primary" />
                        Replacement Requests &amp; Situation A/B Rules
                      </CardTitle>
                      <CardDescription className="text-xs">
                        Pre-collection members can be replaced with settlement agreement; post-collection obligations remain permanently preserved.
                      </CardDescription>
                    </div>
                    {isAdmin && cycle.status === 'active' && (
                      <ReplaceMemberDialog
                        groupId={groupId}
                        slots={slots}
                        members={members}
                        memberMap={memberMap}
                        remainingByUser={remainingByUser}
                        contributedByUser={contributedByUser}
                      />
                    )}
                  </div>
                </CardHeader>
                <CardContent className="text-xs space-y-2">
                  {replacementAuditEvents.length === 0 ? (
                    <p className="text-muted-foreground">
                      No member replacement events recorded in this cycle.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {replacementAuditEvents.map((ev) => (
                        <li key={ev.id} className="rounded border p-2.5">
                          <p className="font-medium">
                            {new Date(ev.created_at).toLocaleString()}
                          </p>
                          <p className="text-muted-foreground">{ev.reason}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        );
      })()}
    </div>
  );
}
