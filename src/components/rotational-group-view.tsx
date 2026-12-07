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
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bell,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  GripVertical,
  Handshake,
  History,
  Loader2,
  Lock,
  Play,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Shuffle,
  UserCheck,
  UserCog,
  UserPlus,
  X,
} from 'lucide-react';
import {
  applyCommitmentDepositToDefault,
  changeActiveRotationalOrder,
  closeRotationalCycle,
  confirmRotationalSlot,
  nominateRotationalGuarantor,
  payoutRotationalRound,
  recordCommitmentDeposit,
  recordRotationalContribution,
  refundCommitmentDeposits,
  replaceRotationalMember,
  reviewRotationalPaymentClaim,
  saveRotationalOrder,
  startRotationalCycle,
  submitRotationalPaymentClaim,
  verifyGuarantorManually,
} from '@/app/actions';
import {
  computeRoundDates,
  getDurationLabel,
  getFrequencyLabel,
  getFrequencyNoun,
  type RotationalFrequency,
} from '@/lib/rotational/schedule';
import { useToast } from '@/hooks/use-toast';
import { buildWhatsAppUrl } from '@/lib/phone';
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
  guarantor_name?: string | null;
  guarantor_contact?: string | null;
  guarantor_status?: 'none' | 'pending_confirmation' | 'confirmed' | 'declined' | null;
  guarantor_terms_accepted?: boolean | null;
  guarantor_confirmed_at?: string | null;
  guarantor_token?: string | null;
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
  const [reference, setReference] = React.useState('');

  React.useEffect(() => {
    if (open) {
      setAmount(String(remaining));
    }
  }, [open, remaining]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = parseFloat(amount);

    startTransition(async () => {
      const res = await recordRotationalContribution({
        contributionId: contribution.id,
        groupId,
        amount: numericAmount,
        paymentMethod,
        reference,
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
            <Label htmlFor="rot-ref">Reference (Optional)</Label>
            <Input
              id="rot-ref"
              placeholder="e.g. Transfer ref or receipt"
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
              Save Contribution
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
  const [isPending, startTransition] = React.useTransition();

  React.useEffect(() => {
    setAmountPaid(
      String(requireFullCollection ? Number(round.expected_total || 0) : totalCollected)
    );
  }, [round.id, round.expected_total, totalCollected, requireFullCollection]);

  const canPayout = requireFullCollection
    ? totalCollected >= Number(round.expected_total) - 0.01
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

    startTransition(async () => {
      const res = await payoutRotationalRound({
        roundId: round.id,
        groupId,
        amountPaid: numericAmount,
        paymentDate,
        reference,
        proofUrl,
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
            <Label htmlFor="payout-ref">Payment Reference</Label>
            <Input
              id="payout-ref"
              placeholder="e.g. NIP/20270107/00124"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
            />
          </div>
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
            <Button type="submit" disabled={isPending}>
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
}: {
  groupId: string;
  slots: RotationalSlot[];
  memberMap: Map<string, RotationalMember>;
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
    () => new Set(slots.filter((s) => s.has_collected).map((s) => s.user_id)),
    [slots]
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
            Already-collected turns are locked. Changes to remaining rounds are permanently logged with your reason.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <ul className="space-y-1.5 max-h-60 overflow-y-auto">
            {orderIds.map((userId, index) => {
              const m = memberMap.get(userId);
              const isLocked = lockedSet.has(userId);
              return (
                <li
                  key={userId}
                  className="flex items-center justify-between rounded border px-3 py-1.5 text-sm"
                >
                  <span>
                    <strong>#{index + 1}</strong> {m?.display_name || 'Member'}{' '}
                    {isLocked && <span className="text-xs text-muted-foreground">(Collected)</span>}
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
}: {
  groupId: string;
  slots: RotationalSlot[];
  members: RotationalMember[];
  memberMap: Map<string, RotationalMember>;
  remainingByUser: Map<string, number>;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = React.useState(false);
  const [outgoingUserId, setOutgoingUserId] = React.useState('');
  const [replacementUserId, setReplacementUserId] = React.useState('');
  const [agreementNote, setAgreementNote] = React.useState('');
  const [acceptPostPayoutTransfer, setAcceptPostPayoutTransfer] = React.useState(false);
  const [isPending, startTransition] = React.useTransition();

  const slottedIds = React.useMemo(() => new Set(slots.map((s) => s.user_id)), [slots]);
  const unslottedMembers = React.useMemo(
    () => members.filter((m) => !slottedIds.has(m.id)),
    [members, slottedIds]
  );

  const selectedSlot = slots.find((s) => s.user_id === outgoingUserId);
  const outgoingRemaining = outgoingUserId ? remainingByUser.get(outgoingUserId) || 0 : 0;
  const requiresPostPayoutAck = Boolean(selectedSlot?.has_collected && outgoingRemaining > 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await replaceRotationalMember({
        groupId,
        outgoingUserId,
        replacementUserId,
        agreementNote,
        acceptPostPayoutTransfer,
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
          description: 'Documented replacement and obligation transfer saved in audit history.',
        });
        setAgreementNote('');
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

            {requiresPostPayoutAck && (
              <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive space-y-2">
                <p className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0" />
                  Outgoing Member Already Collected
                </p>
                <p>
                  This member has already received their round payout and still owes{' '}
                  <strong>₦{outgoingRemaining.toLocaleString()}</strong>. Their past payout and paid
                  records remain permanently locked; only open unpaid obligations transfer to the
                  replacement member.
                </p>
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
                    Confirmed: Replacement agrees to assume all ₦{outgoingRemaining.toLocaleString()}{' '}
                    of remaining unpaid contributions.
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
                  (requiresPostPayoutAck && !acceptPostPayoutTransfer)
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
  todayISO: string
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
    isConfirmed,
    hasPendingClaim,
    isPartiallyPaid,
    isOverdue,
    statusLabel,
  };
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
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [isSavingOrder, startSaveTransition] = React.useTransition();
  const [isConfirming, startConfirmTransition] = React.useTransition();
  const [isStarting, startCycleTransition] = React.useTransition();
  const [isClosingCycle, startCloseTransition] = React.useTransition();
  const [isDepositPending, startDepositTransition] = React.useTransition();
  const [dragIndex, setDragIndex] = React.useState<number | null>(null);
  const [agreedToObligation, setAgreedToObligation] = React.useState(false);

  const depositExpectedAmount = Math.max(0, Number(cycle.commitment_deposit_amount || 0));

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
    if (!agreedToObligation) {
      toast({
        variant: 'destructive',
        title: 'Agreement required',
        description:
          'Please accept the continuing contribution obligation before confirming your position.',
      });
      return;
    }

    startConfirmTransition(async () => {
      const res = await confirmRotationalSlot(groupId, agreedToObligation);
      if (res.error) {
        toast({ variant: 'destructive', title: 'Confirmation failed', description: res.error });
      } else {
        toast({
          title: 'Participation Confirmed',
          description: 'Your collection position and contribution agreement have been confirmed.',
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
            <ul className="space-y-2">
              {orderedIds.map((memberId, index) => {
                const member = memberMap.get(memberId);
                if (!member) return null;
                const slot = slotByUserId.get(memberId);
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
                        <p className="font-medium">
                          {member.id === currentUserId ? 'You' : member.display_name || 'Group Member'}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Collection: ₦{(contributionAmount * memberCount).toLocaleString()}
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
              <div className="rounded-lg border border-primary/25 bg-primary/5 p-4 space-y-2 text-sm">
                <p className="font-semibold text-foreground">Your Personal Summary</p>
                <div className="grid sm:grid-cols-2 gap-2 text-xs sm:text-sm">
                  <span>
                    Your {frequencyNoun.toLowerCase()} contribution:{' '}
                    <strong>₦{contributionAmount.toLocaleString()}</strong>
                  </span>
                  <span>
                    Your collection position: <strong>#{mySlot.slot_order}</strong>
                  </span>
                  <span>
                    Expected collection date:{' '}
                    <strong>{new Date(myProjectedDates.payoutDate).toLocaleDateString()}</strong>
                  </span>
                  <span>
                    Total contribution commitment:{' '}
                    <strong>₦{(contributionAmount * memberCount).toLocaleString()}</strong>
                  </span>
                </div>

                {!mySlot.confirmed ? (
                  <div className="space-y-3 pt-2 border-t">
                    <div className="rounded-md border border-amber-500/40 bg-amber-50 p-3 text-xs text-amber-950 space-y-1.5">
                      <p className="font-semibold flex items-center gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0" />
                        Post-Payout Contribution Obligation
                      </p>
                      <p>
                        By accepting this contribution arrangement, you agree to continue making
                        your scheduled contributions even after receiving your payout.
                      </p>
                      {mySlot.slot_order <= Math.ceil(totalRoundsPreview / 2) && (
                        <p className="font-medium">
                          You are assigned position #{mySlot.slot_order} (early payout). Later
                          members depend on you completing every remaining round.
                        </p>
                      )}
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
                        By accepting this contribution arrangement, you agree to continue making
                        your scheduled contributions even after receiving your payout.
                      </Label>
                    </div>
                    <Button
                      size="sm"
                      onClick={handleConfirmPosition}
                      disabled={isConfirming || !agreedToObligation}
                    >
                      {isConfirming ? (
                        <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4 mr-1.5" />
                      )}
                      Confirm My Position &amp; Agreement
                    </Button>
                  </div>
                ) : (
                  <p className="text-xs font-medium text-primary pt-1">
                    ✓ You confirmed your position and agreed to continue scheduled contributions after receiving your payout.
                  </p>
                )}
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
                    : 'All members have joined, confirmed, and satisfied setup rules. Ready to activate!'}
                </p>
                <Button
                  onClick={handleStartCycle}
                  disabled={
                    isStarting ||
                    memberCount < requiredMembers ||
                    !orderSaved ||
                    !allConfirmed ||
                    !allDepositsHeld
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

  const roundById = new Map(rounds.map((r) => [r.id, r]));
  const contributedByUser = new Map<string, number>();
  const remainingByUser = new Map<string, number>();
  const overdueByUser = new Map<string, { count: number; amount: number }>();

  contributions.forEach((c) => {
    const paid = Number(c.amount_paid || 0);
    const due = Number(c.amount_due || 0);
    contributedByUser.set(c.user_id, (contributedByUser.get(c.user_id) || 0) + paid);

    const round = roundById.get(c.round_id);
    const pendingForContrib = paymentClaims.filter(
      (pc) => pc.contribution_id === c.id && pc.status === 'verification_pending'
    );
    const deadline = round ? round.contribution_deadline || round.due_date : '';
    const derived = deriveContributionObligation(c, pendingForContrib, deadline, todayISO);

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
    }
  });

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

      {collectedDefaulters.length > 0 && (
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
        <span className="font-medium text-primary">
          {cycle.status === 'completed'
            ? `Completed (${totalRounds} of ${totalRounds} rounds)`
            : `Current Round: ${cycle.current_round} of ${totalRounds}`}
        </span>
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
                    : `Pending (${frequencyNoun} ${mySlot.slot_order})`}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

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
                    variant={selectedRound.payout_status === 'paid_out' ? 'outline' : 'secondary'}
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
                      : selectedRound.payout_status === 'ready_for_payout'
                      ? 'Ready for Payout'
                      : 'Awaiting Collection'}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-5">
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
                    const paidAmount = Number(contrib.amount_paid || 0);
                    const remaining = Math.max(
                      0,
                      Number(contrib.amount_due) - paidAmount
                    );
                    const memberLabel = member.display_name || 'Member';
                    const isConfirmed =
                      contrib.status === 'confirmed' ||
                      contrib.status === 'paid' ||
                      remaining <= 0.01;
                    const pendingClaimsForMember = pendingClaimsForRound.filter(
                      (c) => c.contribution_id === contrib.id
                    );
                    const confirmedClaimsForMember = paymentClaims.filter(
                      (c) => c.contribution_id === contrib.id && c.status === 'confirmed'
                    );
                    const hasPendingClaim =
                      pendingClaimsForMember.length > 0 ||
                      contrib.status === 'verification_pending' ||
                      contrib.status === 'payment_submitted';
                    const isPartiallyPaid = !isConfirmed && paidAmount > 0;
                    const isOverdue = !isConfirmed && !hasPendingClaim && isPastDeadline;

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
                                  Overdue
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
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {rounds.map((round) => {
                      const recipient = memberMap.get(round.recipient_user_id);
                      const isSelected = selectedRound?.id === round.id;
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
                      requireFullCollection={cycle.require_full_collection ?? true}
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
                    />
                    <ReplaceMemberDialog
                      groupId={groupId}
                      slots={slots}
                      members={members}
                      memberMap={memberMap}
                      remainingByUser={remainingByUser}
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
                          <p className="font-medium">
                            {isSelf ? 'You' : member.display_name || 'Member'}
                          </p>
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
        </div>
      </div>
    </div>
  );
}
