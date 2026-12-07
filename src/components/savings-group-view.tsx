'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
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
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Landmark,
  Loader2,
  Lock,
  PiggyBank,
  Plus,
  ShieldCheck,
  TrendingUp,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  recordSavingsContributionAdmin,
  requestSavingsWithdrawal,
  reviewSavingsContribution,
  reviewSavingsWithdrawal,
  submitSavingsContribution,
  updateSavingsPlanStatus,
} from '@/app/actions';
import {
  computeRoundDates,
  getDurationLabel,
  getFrequencyLabel,
  type RotationalFrequency,
} from '@/lib/rotational/schedule';
import { useToast } from '@/hooks/use-toast';

export type SavingsCustodyMode = 'individual_balances' | 'shared_group_goal';
export type SavingsWithdrawalRule =
  | 'at_maturity_only'
  | 'admin_approved'
  | 'anytime_own_balance';
export type SavingsPlanStatus = 'active' | 'matured' | 'completed';

export interface SavingsPlan {
  id: string;
  group_id: string;
  description?: string | null;
  contribution_amount: number;
  frequency: RotationalFrequency;
  custom_interval_days?: number | null;
  start_date: string;
  total_periods: number;
  maturity_date: string;
  custody_mode: SavingsCustodyMode;
  withdrawal_rule: SavingsWithdrawalRule;
  custodian_name?: string | null;
  status: SavingsPlanStatus;
  created_at: string;
  completed_at?: string | null;
}

export interface SavingsContribution {
  id: string;
  plan_id: string;
  group_id: string;
  user_id: string;
  period_number: number;
  amount: number;
  status: 'verification_pending' | 'verified' | 'rejected';
  payment_method?: string | null;
  note?: string | null;
  submitted_by: string;
  submitted_at: string;
  verified_by?: string | null;
  verified_at?: string | null;
}

export interface SavingsWithdrawal {
  id: string;
  plan_id: string;
  group_id: string;
  user_id: string;
  amount: number;
  reason?: string | null;
  status: 'pending' | 'approved' | 'rejected';
  requested_at: string;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  review_note?: string | null;
}

export interface SavingsMember {
  id: string;
  display_name: string | null;
  avatar_url: string | null;
  phone_number?: string | null;
}

interface SavingsGroupViewProps {
  groupId: string;
  groupName: string;
  ownerId?: string | null;
  currentUserId: string;
  isAdmin: boolean;
  plan: SavingsPlan;
  members: SavingsMember[];
  contributions: SavingsContribution[];
  withdrawals: SavingsWithdrawal[];
}

function formatNaira(amount: number): string {
  return `₦${Number(amount || 0).toLocaleString()}`;
}

function formatDate(dateStr?: string | null): string {
  if (!dateStr) return '—';
  const normalized = dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00`;
  const dt = new Date(normalized);
  if (Number.isNaN(dt.getTime())) return dateStr;
  return dt.toLocaleDateString('en-NG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatPeriodTitle(
  periodNum: number,
  dueDateISO: string,
  frequency: RotationalFrequency
): string {
  const dt = new Date(`${dueDateISO}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return `Period ${periodNum}`;
  if (frequency === 'monthly' || frequency === 'quarterly') {
    const monthLabel = dt.toLocaleDateString('en-NG', {
      month: 'long',
      year: 'numeric',
    });
    return `${monthLabel} (Period ${periodNum})`;
  }
  return `Period ${periodNum} · ${formatDate(dueDateISO)}`;
}

function getCustodyInfo(mode: SavingsCustodyMode) {
  if (mode === 'shared_group_goal') {
    return {
      label: 'Shared Group Goal',
      description:
        'Members pool savings together toward a shared group reserve or project target with transparent member ledger tracking.',
    };
  }
  return {
    label: 'Individual Balances',
    description:
      'Every member accumulates their own personal savings balance over time — no rotation order and zero early-collector risk.',
  };
}

function getWithdrawalRuleInfo(rule: SavingsWithdrawalRule) {
  switch (rule) {
    case 'at_maturity_only':
      return {
        label: 'At Maturity Only',
        description:
          'Funds stay locked until the plan maturity date, protecting members from premature withdrawals.',
      };
    case 'anytime_own_balance':
      return {
        label: 'Anytime (Own Balance)',
        description:
          'Members can withdraw up to their own verified savings balance whenever needed.',
      };
    case 'admin_approved':
    default:
      return {
        label: 'Admin-Approved Withdrawal',
        description:
          'Members submit withdrawal requests for custodian/admin verification before funds are disbursed.',
      };
  }
}

export function SavingsGroupView({
  groupId,
  groupName,
  ownerId,
  currentUserId,
  isAdmin,
  plan,
  members,
  contributions,
  withdrawals,
}: SavingsGroupViewProps) {
  const router = useRouter();
  const { toast } = useToast();

  const [busyKey, setBusyKey] = React.useState<string | null>(null);

  // Submit own contribution dialog state
  const [depositOpen, setDepositOpen] = React.useState(false);
  const [depositPeriod, setDepositPeriod] = React.useState<number>(1);
  const [depositAmount, setDepositAmount] = React.useState<string>(
    String(plan.contribution_amount)
  );
  const [depositMethod, setDepositMethod] = React.useState<string>('Bank Transfer');
  const [depositNote, setDepositNote] = React.useState<string>('');

  // Admin record deposit dialog state
  const [adminDepositOpen, setAdminDepositOpen] = React.useState(false);
  const [adminMemberId, setAdminMemberId] = React.useState<string>(
    members[0]?.id || currentUserId
  );
  const [adminPeriod, setAdminPeriod] = React.useState<number>(1);
  const [adminAmount, setAdminAmount] = React.useState<string>(
    String(plan.contribution_amount)
  );
  const [adminMethod, setAdminMethod] = React.useState<string>('Bank Transfer');
  const [adminNote, setAdminNote] = React.useState<string>('');

  // Request withdrawal dialog state
  const [withdrawOpen, setWithdrawOpen] = React.useState(false);
  const [withdrawAmount, setWithdrawAmount] = React.useState<string>('');
  const [withdrawReason, setWithdrawReason] = React.useState<string>('');

  const todayISO = React.useMemo(() => new Date().toISOString().split('T')[0], []);
  const isMatured =
    plan.status === 'matured' ||
    plan.status === 'completed' ||
    todayISO >= plan.maturity_date;

  const targetPerMember = Number(plan.contribution_amount || 0) * Number(plan.total_periods || 1);
  const custodyInfo = getCustodyInfo(plan.custody_mode);
  const withdrawalRuleInfo = getWithdrawalRuleInfo(plan.withdrawal_rule);

  const memberLookup = React.useMemo(() => {
    const map = new Map<string, SavingsMember>();
    for (const m of members) {
      map.set(m.id, m);
    }
    return map;
  }, [members]);

  // Period schedule computed via shared rotational schedule helper
  const periodSchedule = React.useMemo(() => {
    const rows: Array<{ periodNumber: number; dueDate: string }> = [];
    for (let p = 1; p <= Math.max(1, plan.total_periods); p += 1) {
      const { contributionDeadline } = computeRoundDates({
        startDateISO: plan.start_date,
        roundNumber: p,
        frequency: plan.frequency,
        customIntervalDays: plan.custom_interval_days ?? undefined,
      });
      rows.push({ periodNumber: p, dueDate: contributionDeadline });
    }
    return rows;
  }, [plan.start_date, plan.total_periods, plan.frequency, plan.custom_interval_days]);

  // Per-member verified totals, pending deposits, and approved/pending withdrawals
  const memberStats = React.useMemo(() => {
    const stats = new Map<
      string,
      {
        verifiedContributed: number;
        pendingContributed: number;
        approvedWithdrawn: number;
        pendingWithdrawn: number;
        availableBalance: number;
        completedPeriods: Set<number>;
      }
    >();

    for (const m of members) {
      stats.set(m.id, {
        verifiedContributed: 0,
        pendingContributed: 0,
        approvedWithdrawn: 0,
        pendingWithdrawn: 0,
        availableBalance: 0,
        completedPeriods: new Set<number>(),
      });
    }

    for (const c of contributions) {
      const entry = stats.get(c.user_id) || {
        verifiedContributed: 0,
        pendingContributed: 0,
        approvedWithdrawn: 0,
        pendingWithdrawn: 0,
        availableBalance: 0,
        completedPeriods: new Set<number>(),
      };
      if (c.status === 'verified') {
        entry.verifiedContributed += Number(c.amount || 0);
        entry.completedPeriods.add(Number(c.period_number));
      } else if (c.status === 'verification_pending') {
        entry.pendingContributed += Number(c.amount || 0);
      }
      stats.set(c.user_id, entry);
    }

    for (const w of withdrawals) {
      const entry = stats.get(w.user_id);
      if (!entry) continue;
      if (w.status === 'approved') {
        entry.approvedWithdrawn += Number(w.amount || 0);
      } else if (w.status === 'pending') {
        entry.pendingWithdrawn += Number(w.amount || 0);
      }
    }

    for (const entry of stats.values()) {
      entry.availableBalance = Math.max(
        0,
        entry.verifiedContributed - entry.approvedWithdrawn
      );
    }

    return stats;
  }, [members, contributions, withdrawals]);

  const myStats = memberStats.get(currentUserId) || {
    verifiedContributed: 0,
    pendingContributed: 0,
    approvedWithdrawn: 0,
    pendingWithdrawn: 0,
    availableBalance: 0,
    completedPeriods: new Set<number>(),
  };

  // Next unpaid period suggestion for current user
  const nextSuggestedPeriod = React.useMemo(() => {
    for (let p = 1; p <= plan.total_periods; p += 1) {
      if (!myStats.completedPeriods.has(p)) {
        const hasPending = contributions.some(
          (c) =>
            c.user_id === currentUserId &&
            Number(c.period_number) === p &&
            c.status === 'verification_pending'
        );
        if (!hasPending) return p;
      }
    }
    return plan.total_periods;
  }, [plan.total_periods, myStats.completedPeriods, contributions, currentUserId]);

  React.useEffect(() => {
    setDepositPeriod(nextSuggestedPeriod);
  }, [nextSuggestedPeriod]);

  // Group-wide aggregates
  const groupTotals = React.useMemo(() => {
    let totalVerified = 0;
    let totalPending = 0;
    let totalWithdrawn = 0;
    for (const s of memberStats.values()) {
      totalVerified += s.verifiedContributed;
      totalPending += s.pendingContributed;
      totalWithdrawn += s.approvedWithdrawn;
    }
    return {
      totalVerified,
      totalPending,
      totalWithdrawn,
      netSaved: Math.max(0, totalVerified - totalWithdrawn),
      groupTarget: targetPerMember * Math.max(1, members.length),
    };
  }, [memberStats, targetPerMember, members.length]);

  // Cumulative period-by-period schedule for the current user
  const myPeriodLedger = React.useMemo(() => {
    let runningCumulative = 0;
    return periodSchedule.map((row) => {
      const periodContribs = contributions.filter(
        (c) =>
          c.user_id === currentUserId &&
          Number(c.period_number) === row.periodNumber &&
          c.status !== 'rejected'
      );
      const verifiedAmt = periodContribs
        .filter((c) => c.status === 'verified')
        .reduce((sum, c) => sum + Number(c.amount || 0), 0);
      const pendingAmt = periodContribs
        .filter((c) => c.status === 'verification_pending')
        .reduce((sum, c) => sum + Number(c.amount || 0), 0);

      runningCumulative += verifiedAmt;

      let status: 'verified' | 'pending' | 'due' | 'upcoming' = 'upcoming';
      if (verifiedAmt > 0) {
        status = 'verified';
      } else if (pendingAmt > 0) {
        status = 'pending';
      } else if (row.dueDate <= todayISO) {
        status = 'due';
      }

      return {
        ...row,
        verifiedAmt,
        pendingAmt,
        cumulativeTotal: runningCumulative,
        status,
      };
    });
  }, [periodSchedule, contributions, currentUserId, todayISO]);

  const pendingVerificationContribs = React.useMemo(
    () => contributions.filter((c) => c.status === 'verification_pending'),
    [contributions]
  );

  const pendingWithdrawals = React.useMemo(
    () => withdrawals.filter((w) => w.status === 'pending'),
    [withdrawals]
  );

  const myProgressPercent =
    targetPerMember > 0
      ? Math.min(100, Math.round((myStats.verifiedContributed / targetPerMember) * 100))
      : 0;

  const groupProgressPercent =
    groupTotals.groupTarget > 0
      ? Math.min(100, Math.round((groupTotals.totalVerified / groupTotals.groupTarget) * 100))
      : 0;

  const canRequestWithdrawalNow =
    plan.status !== 'completed' &&
    myStats.availableBalance > 0 &&
    (plan.withdrawal_rule !== 'at_maturity_only' || isMatured);

  const handleSubmitDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(depositAmount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      toast({
        variant: 'destructive',
        title: 'Invalid amount',
        description: 'Enter a savings contribution amount greater than zero.',
      });
      return;
    }

    setBusyKey('submit-deposit');
    const res = await submitSavingsContribution({
      groupId,
      planId: plan.id,
      periodNumber: depositPeriod,
      amount: numericAmount,
      paymentMethod: depositMethod,
      note: depositNote.trim() || undefined,
    });
    setBusyKey(null);

    if (res?.error) {
      toast({ variant: 'destructive', title: 'Could not submit deposit', description: res.error });
      return;
    }

    toast({
      title: 'Savings deposit submitted',
      description: 'Your deposit is pending admin/custodian verification.',
    });
    setDepositNote('');
    setDepositOpen(false);
    router.refresh();
  };

  const handleAdminRecordDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(adminAmount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      toast({
        variant: 'destructive',
        title: 'Invalid amount',
        description: 'Enter a positive contribution amount.',
      });
      return;
    }

    setBusyKey('admin-deposit');
    const res = await recordSavingsContributionAdmin({
      groupId,
      planId: plan.id,
      memberUserId: adminMemberId,
      periodNumber: adminPeriod,
      amount: numericAmount,
      paymentMethod: adminMethod,
      note: adminNote.trim() || undefined,
    });
    setBusyKey(null);

    if (res?.error) {
      toast({ variant: 'destructive', title: 'Could not record deposit', description: res.error });
      return;
    }

    toast({
      title: 'Contribution recorded',
      description: 'Member savings balance has been updated.',
    });
    setAdminNote('');
    setAdminDepositOpen(false);
    router.refresh();
  };

  const handleReviewContribution = async (
    contributionId: string,
    decision: 'verified' | 'rejected'
  ) => {
    setBusyKey(`contrib-${contributionId}`);
    const res = await reviewSavingsContribution({
      groupId,
      contributionId,
      decision,
    });
    setBusyKey(null);

    if (res?.error) {
      toast({ variant: 'destructive', title: 'Action failed', description: res.error });
      return;
    }

    toast({
      title: decision === 'verified' ? 'Deposit verified' : 'Deposit rejected',
      description:
        decision === 'verified'
          ? 'The member’s accumulated savings balance has increased.'
          : 'The pending deposit was rejected.',
    });
    router.refresh();
  };

  const handleRequestWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(withdrawAmount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      toast({
        variant: 'destructive',
        title: 'Invalid amount',
        description: 'Enter a withdrawal amount greater than zero.',
      });
      return;
    }

    setBusyKey('request-withdrawal');
    const res = await requestSavingsWithdrawal({
      groupId,
      planId: plan.id,
      amount: numericAmount,
      reason: withdrawReason.trim() || undefined,
    });
    setBusyKey(null);

    if (res?.error) {
      toast({
        variant: 'destructive',
        title: 'Withdrawal request failed',
        description: res.error,
      });
      return;
    }

    toast({
      title:
        res?.autoApproved
          ? 'Withdrawal approved'
          : 'Withdrawal request submitted',
      description:
        res?.autoApproved
          ? 'Your available savings balance has been updated immediately.'
          : 'Your request has been sent to the group admin/custodian for approval.',
    });
    setWithdrawAmount('');
    setWithdrawReason('');
    setWithdrawOpen(false);
    router.refresh();
  };

  const handleReviewWithdrawal = async (
    withdrawalId: string,
    decision: 'approved' | 'rejected'
  ) => {
    setBusyKey(`withdraw-${withdrawalId}`);
    const res = await reviewSavingsWithdrawal({
      groupId,
      withdrawalId,
      decision,
    });
    setBusyKey(null);

    if (res?.error) {
      toast({ variant: 'destructive', title: 'Action failed', description: res.error });
      return;
    }

    toast({
      title: decision === 'approved' ? 'Withdrawal approved' : 'Withdrawal declined',
      description:
        decision === 'approved'
          ? 'The disbursement has been recorded against the member’s balance.'
          : 'The withdrawal request was declined.',
    });
    router.refresh();
  };

  const handlePlanStatusChange = async (nextStatus: SavingsPlanStatus) => {
    setBusyKey(`status-${nextStatus}`);
    const res = await updateSavingsPlanStatus({
      groupId,
      planId: plan.id,
      status: nextStatus,
    });
    setBusyKey(null);

    if (res?.error) {
      toast({ variant: 'destructive', title: 'Update failed', description: res.error });
      return;
    }

    toast({
      title:
        nextStatus === 'matured'
          ? 'Savings plan marked matured'
          : nextStatus === 'completed'
            ? 'Savings plan completed'
            : 'Savings plan reactivated',
    });
    router.refresh();
  };

  const openQuickContribute = (periodNumber: number) => {
    setDepositPeriod(periodNumber);
    setDepositAmount(String(plan.contribution_amount));
    setDepositOpen(true);
  };

  const openQuickAdminDeposit = (memberUserId: string) => {
    setAdminMemberId(memberUserId);
    const stats = memberStats.get(memberUserId);
    let nextP = 1;
    if (stats) {
      for (let p = 1; p <= plan.total_periods; p += 1) {
        if (!stats.completedPeriods.has(p)) {
          nextP = p;
          break;
        }
      }
    }
    setAdminPeriod(nextP);
    setAdminAmount(String(plan.contribution_amount));
    setAdminDepositOpen(true);
  };

  return (
    <div className="space-y-6">
      {/* Header / Model Banner */}
      <Card className="border-emerald-200 dark:border-emerald-900 bg-gradient-to-br from-emerald-50/70 via-background to-background dark:from-emerald-950/20">
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge className="bg-emerald-600 text-white hover:bg-emerald-700">
                <PiggyBank className="mr-1 h-3.5 w-3.5" />
                Accumulated Savings
              </Badge>
              <Badge variant={plan.status === 'completed' ? 'secondary' : 'outline'}>
                {plan.status === 'completed'
                  ? 'Completed'
                  : isMatured
                    ? 'Matured'
                    : 'Active Savings'}
              </Badge>
              <Badge variant="outline">{custodyInfo.label}</Badge>
              <Badge variant="outline">{withdrawalRuleInfo.label}</Badge>
            </div>
            <CardTitle className="text-xl sm:text-2xl">{groupName}</CardTitle>
            <CardDescription className="max-w-2xl text-sm">
              {plan.description ||
                'Everyone saves consistently over the plan duration and builds their own accumulated balance — no rotation positions and no early-collector default risk.'}
            </CardDescription>
            {plan.custodian_name && (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Landmark className="h-3.5 w-3.5 text-emerald-600" />
                Custodian / Treasury: <span className="font-medium text-foreground">{plan.custodian_name}</span>
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {isAdmin && plan.status !== 'completed' && (
              <Dialog open={adminDepositOpen} onOpenChange={setAdminDepositOpen}>
                <DialogTrigger asChild>
                  <Button size="sm" variant="outline">
                    <Plus className="mr-1.5 h-4 w-4" />
                    Record Member Deposit
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <form onSubmit={handleAdminRecordDeposit} className="space-y-4">
                    <DialogHeader>
                      <DialogTitle>Record Verified Savings Deposit</DialogTitle>
                      <DialogDescription>
                        Directly log and verify a contribution received from a member.
                      </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-3">
                      <div className="space-y-1.5">
                        <Label>Member</Label>
                        <Select value={adminMemberId} onValueChange={setAdminMemberId}>
                          <SelectTrigger>
                            <SelectValue placeholder="Select member" />
                          </SelectTrigger>
                          <SelectContent>
                            {members.map((m) => (
                              <SelectItem key={m.id} value={m.id}>
                                {m.display_name || 'Member'}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <Label>Period</Label>
                          <Select
                            value={String(adminPeriod)}
                            onValueChange={(v) => setAdminPeriod(Number(v))}
                          >
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {periodSchedule.map((row) => (
                                <SelectItem
                                  key={row.periodNumber}
                                  value={String(row.periodNumber)}
                                >
                                  {formatPeriodTitle(
                                    row.periodNumber,
                                    row.dueDate,
                                    plan.frequency
                                  )}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1.5">
                          <Label>Amount (₦)</Label>
                          <Input
                            type="number"
                            min={1}
                            value={adminAmount}
                            onChange={(e) => setAdminAmount(e.target.value)}
                          />
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        <Label>Payment Method</Label>
                        <Select value={adminMethod} onValueChange={setAdminMethod}>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Bank Transfer">Bank Transfer</SelectItem>
                            <SelectItem value="Cash">Cash</SelectItem>
                            <SelectItem value="USSD / POS">USSD / POS</SelectItem>
                            <SelectItem value="Other">Other</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1.5">
                        <Label>Reference / Note (optional)</Label>
                        <Input
                          placeholder="e.g. GTBank transfer ref"
                          value={adminNote}
                          onChange={(e) => setAdminNote(e.target.value)}
                        />
                      </div>
                    </div>
                    <DialogFooter>
                      <Button type="submit" disabled={busyKey === 'admin-deposit'}>
                        {busyKey === 'admin-deposit' && (
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        )}
                        Save Verified Deposit
                      </Button>
                    </DialogFooter>
                  </form>
                </DialogContent>
              </Dialog>
            )}

            {isAdmin && plan.status === 'active' && (
              <Button
                size="sm"
                variant="outline"
                disabled={busyKey === 'status-matured'}
                onClick={() => handlePlanStatusChange('matured')}
              >
                {busyKey === 'status-matured' ? (
                  <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="mr-1.5 h-4 w-4" />
                )}
                Mark Matured
              </Button>
            )}

            {isAdmin && plan.status !== 'completed' && isMatured && (
              <Button
                size="sm"
                variant="secondary"
                disabled={busyKey === 'status-completed'}
                onClick={() => handlePlanStatusChange('completed')}
              >
                {busyKey === 'status-completed' ? (
                  <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                ) : (
                  <ShieldCheck className="mr-1.5 h-4 w-4" />
                )}
                Complete Plan
              </Button>
            )}
          </div>
        </CardHeader>
      </Card>

      {/* 4 Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <TrendingUp className="h-4 w-4 text-emerald-600" />
              Contribution / Period
            </CardDescription>
            <CardTitle className="text-2xl">{formatNaira(plan.contribution_amount)}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {getFrequencyLabel(plan.frequency, plan.custom_interval_days ?? undefined)} ·{' '}
            {getDurationLabel(
              plan.total_periods,
              plan.frequency,
              plan.custom_interval_days ?? undefined
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <PiggyBank className="h-4 w-4 text-emerald-600" />
              Target per Member
            </CardDescription>
            <CardTitle className="text-2xl">{formatNaira(targetPerMember)}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {plan.total_periods} periods × {formatNaira(plan.contribution_amount)}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <Wallet className="h-4 w-4 text-emerald-600" />
              Group Total Net Savings
            </CardDescription>
            <CardTitle className="text-2xl">{formatNaira(groupTotals.netSaved)}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {formatNaira(groupTotals.totalVerified)} verified
            {groupTotals.totalWithdrawn > 0
              ? ` · ${formatNaira(groupTotals.totalWithdrawn)} withdrawn`
              : ''}
            {groupTotals.totalPending > 0
              ? ` · ${formatNaira(groupTotals.totalPending)} pending`
              : ''}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <CalendarClock className="h-4 w-4 text-emerald-600" />
              Maturity Date
            </CardDescription>
            <CardTitle className="text-xl">{formatDate(plan.maturity_date)}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {isMatured
              ? 'Plan has reached maturity.'
              : `Started ${formatDate(plan.start_date)}`}
          </CardContent>
        </Card>
      </div>

      {/* Admin Verification & Withdrawal Approval Queue */}
      {isAdmin &&
        (pendingVerificationContribs.length > 0 || pendingWithdrawals.length > 0) && (
          <Card className="border-amber-300 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/15">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Clock className="h-4 w-4 text-amber-600" />
                Pending Admin Verifications & Withdrawals
              </CardTitle>
              <CardDescription>
                Review member deposit proofs and withdrawal requests so everyone’s savings ledger stays accurate.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {pendingVerificationContribs.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Savings Deposits Awaiting Verification ({pendingVerificationContribs.length})
                  </h4>
                  <div className="divide-y rounded-md border bg-background">
                    {pendingVerificationContribs.map((c) => {
                      const member = memberLookup.get(c.user_id);
                      const periodMeta = periodSchedule.find(
                        (p) => p.periodNumber === Number(c.period_number)
                      );
                      return (
                        <div
                          key={c.id}
                          className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="space-y-0.5">
                            <p className="text-sm font-medium">
                              {member?.display_name || 'Member'} ·{' '}
                              <span className="text-emerald-700 dark:text-emerald-400">
                                {formatNaira(c.amount)}
                              </span>
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {periodMeta
                                ? formatPeriodTitle(
                                    c.period_number,
                                    periodMeta.dueDate,
                                    plan.frequency
                                  )
                                : `Period ${c.period_number}`}
                              {c.payment_method ? ` · ${c.payment_method}` : ''}
                              {c.note ? ` · "${c.note}"` : ''}
                            </p>
                          </div>
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              disabled={busyKey === `contrib-${c.id}`}
                              onClick={() => handleReviewContribution(c.id, 'verified')}
                            >
                              {busyKey === `contrib-${c.id}` ? (
                                <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Check className="mr-1 h-3.5 w-3.5" />
                              )}
                              Verify Deposit
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busyKey === `contrib-${c.id}`}
                              onClick={() => handleReviewContribution(c.id, 'rejected')}
                            >
                              <X className="mr-1 h-3.5 w-3.5" />
                              Reject
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {pendingWithdrawals.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Withdrawal Requests ({pendingWithdrawals.length})
                  </h4>
                  <div className="divide-y rounded-md border bg-background">
                    {pendingWithdrawals.map((w) => {
                      const member = memberLookup.get(w.user_id);
                      const avail = memberStats.get(w.user_id)?.availableBalance ?? 0;
                      return (
                        <div
                          key={w.id}
                          className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="space-y-0.5">
                            <p className="text-sm font-medium">
                              {member?.display_name || 'Member'}{' '}
                              requests{' '}
                              <span className="font-semibold text-foreground">
                                {formatNaira(w.amount)}
                              </span>
                            </p>
                            <p className="text-xs text-muted-foreground">
                              Available balance: {formatNaira(avail)}
                              {w.reason ? ` · Reason: "${w.reason}"` : ''}
                            </p>
                          </div>
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              disabled={busyKey === `withdraw-${w.id}`}
                              onClick={() => handleReviewWithdrawal(w.id, 'approved')}
                            >
                              {busyKey === `withdraw-${w.id}` ? (
                                <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Check className="mr-1 h-3.5 w-3.5" />
                              )}
                              Approve Payout
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busyKey === `withdraw-${w.id}`}
                              onClick={() => handleReviewWithdrawal(w.id, 'rejected')}
                            >
                              <X className="mr-1 h-3.5 w-3.5" />
                              Decline
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        )}

      {/* My Accumulated Savings Card & Cumulative Table */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <PiggyBank className="h-5 w-5 text-emerald-600" />
              My Accumulated Savings
            </CardTitle>
            <CardDescription>
              Track every deposit and see your running cumulative savings balance grow period by period.
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            {plan.status !== 'completed' && (
              <Dialog open={depositOpen} onOpenChange={setDepositOpen}>
                <DialogTrigger asChild>
                  <Button size="sm">
                    <ArrowDownToLine className="mr-1.5 h-4 w-4" />
                    Submit Savings Contribution
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <form onSubmit={handleSubmitDeposit} className="space-y-4">
                    <DialogHeader>
                      <DialogTitle>Submit Savings Contribution</DialogTitle>
                      <DialogDescription>
                        Log your deposit for this period. Once verified by the admin/custodian, your accumulated total updates.
                      </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <Label>Period / Month</Label>
                          <Select
                            value={String(depositPeriod)}
                            onValueChange={(v) => setDepositPeriod(Number(v))}
                          >
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {periodSchedule.map((row) => (
                                <SelectItem
                                  key={row.periodNumber}
                                  value={String(row.periodNumber)}
                                >
                                  {formatPeriodTitle(
                                    row.periodNumber,
                                    row.dueDate,
                                    plan.frequency
                                  )}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1.5">
                          <Label>Amount (₦)</Label>
                          <Input
                            type="number"
                            min={1}
                            value={depositAmount}
                            onChange={(e) => setDepositAmount(e.target.value)}
                          />
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        <Label>Payment Method</Label>
                        <Select value={depositMethod} onValueChange={setDepositMethod}>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Bank Transfer">Bank Transfer</SelectItem>
                            <SelectItem value="Cash">Cash</SelectItem>
                            <SelectItem value="USSD / POS">USSD / POS</SelectItem>
                            <SelectItem value="Other">Other</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1.5">
                        <Label>Payment Reference / Note (optional)</Label>
                        <Input
                          placeholder="e.g. Sent to group treasury account"
                          value={depositNote}
                          onChange={(e) => setDepositNote(e.target.value)}
                        />
                      </div>
                    </div>
                    <DialogFooter>
                      <Button type="submit" disabled={busyKey === 'submit-deposit'}>
                        {busyKey === 'submit-deposit' && (
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        )}
                        Submit for Verification
                      </Button>
                    </DialogFooter>
                  </form>
                </DialogContent>
              </Dialog>
            )}

            <Dialog open={withdrawOpen} onOpenChange={setWithdrawOpen}>
              <DialogTrigger asChild>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!canRequestWithdrawalNow}
                  title={
                    plan.withdrawal_rule === 'at_maturity_only' && !isMatured
                      ? `Locked until maturity on ${formatDate(plan.maturity_date)}`
                      : myStats.availableBalance <= 0
                        ? 'No available verified savings balance yet'
                        : 'Request withdrawal'
                  }
                >
                  {plan.withdrawal_rule === 'at_maturity_only' && !isMatured ? (
                    <Lock className="mr-1.5 h-4 w-4" />
                  ) : (
                    <ArrowUpFromLine className="mr-1.5 h-4 w-4" />
                  )}
                  Request Withdrawal
                </Button>
              </DialogTrigger>
              <DialogContent>
                <form onSubmit={handleRequestWithdrawal} className="space-y-4">
                  <DialogHeader>
                    <DialogTitle>Request Savings Withdrawal</DialogTitle>
                    <DialogDescription>
                      {withdrawalRuleInfo.description} Available balance:{' '}
                      <strong>{formatNaira(myStats.availableBalance)}</strong>.
                    </DialogDescription>
                  </DialogHeader>
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <Label>Withdrawal Amount (₦)</Label>
                      <Input
                        type="number"
                        min={1}
                        max={myStats.availableBalance}
                        placeholder={`Up to ${myStats.availableBalance}`}
                        value={withdrawAmount}
                        onChange={(e) => setWithdrawAmount(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Reason / Payout Instructions (optional)</Label>
                      <Input
                        placeholder="e.g. Maturity payout to my GTBank account"
                        value={withdrawReason}
                        onChange={(e) => setWithdrawReason(e.target.value)}
                      />
                    </div>
                  </div>
                  <DialogFooter>
                    <Button type="submit" disabled={busyKey === 'request-withdrawal'}>
                      {busyKey === 'request-withdrawal' && (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      )}
                      {plan.withdrawal_rule === 'anytime_own_balance' &&
                      plan.custody_mode === 'individual_balances'
                        ? 'Withdraw Now'
                        : 'Submit Withdrawal Request'}
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          {/* My personal balance strip */}
          <div className="grid gap-3 rounded-lg border bg-muted/30 p-4 sm:grid-cols-4">
            <div>
              <p className="text-xs text-muted-foreground">Verified Saved</p>
              <p className="text-lg font-semibold">{formatNaira(myStats.verifiedContributed)}</p>
              {myStats.pendingContributed > 0 && (
                <p className="text-xs text-amber-600 dark:text-amber-400">
                  +{formatNaira(myStats.pendingContributed)} pending
                </p>
              )}
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Withdrawn</p>
              <p className="text-lg font-semibold">{formatNaira(myStats.approvedWithdrawn)}</p>
              {myStats.pendingWithdrawn > 0 && (
                <p className="text-xs text-amber-600 dark:text-amber-400">
                  {formatNaira(myStats.pendingWithdrawn)} requested
                </p>
              )}
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Available Balance</p>
              <p className="text-lg font-bold text-emerald-700 dark:text-emerald-400">
                {formatNaira(myStats.availableBalance)}
              </p>
              {plan.withdrawal_rule === 'at_maturity_only' && !isMatured && (
                <p className="flex items-center gap-1 text-xs text-muted-foreground">
                  <Lock className="h-3 w-3" /> Unlocks {formatDate(plan.maturity_date)}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">Target Progress</span>
                <span className="font-medium">{myProgressPercent}%</span>
              </div>
              <Progress value={myProgressPercent} className="h-2" />
              <p className="text-xs text-muted-foreground">
                Goal: {formatNaira(targetPerMember)}
              </p>
            </div>
          </div>

          {/* Cumulative Period-by-Period Savings Table */}
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Month / Period</th>
                  <th className="px-4 py-2.5 font-medium">Due Date</th>
                  <th className="px-4 py-2.5 font-medium">Amount Contributed</th>
                  <th className="px-4 py-2.5 font-medium">Total Savings</th>
                  <th className="px-4 py-2.5 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {myPeriodLedger.map((row) => (
                  <tr key={row.periodNumber} className="hover:bg-muted/20">
                    <td className="px-4 py-3 font-medium">
                      {formatPeriodTitle(row.periodNumber, row.dueDate, plan.frequency)}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {formatDate(row.dueDate)}
                    </td>
                    <td className="px-4 py-3">
                      {row.verifiedAmt > 0 ? (
                        <span className="font-medium text-emerald-700 dark:text-emerald-400">
                          {formatNaira(row.verifiedAmt)}
                        </span>
                      ) : row.pendingAmt > 0 ? (
                        <span className="text-amber-600 dark:text-amber-400">
                          {formatNaira(row.pendingAmt)} (pending)
                        </span>
                      ) : (
                        <span className="text-muted-foreground">
                          Expected {formatNaira(plan.contribution_amount)}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-semibold">
                      {formatNaira(row.cumulativeTotal)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {row.status === 'verified' ? (
                        <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950 dark:text-emerald-300">
                          Verified
                        </Badge>
                      ) : row.status === 'pending' ? (
                        <Badge variant="outline" className="border-amber-400 text-amber-700 dark:text-amber-300">
                          Pending Review
                        </Badge>
                      ) : plan.status !== 'completed' ? (
                        <Button
                          size="sm"
                          variant={row.status === 'due' ? 'default' : 'ghost'}
                          className="h-7 px-2.5 text-xs"
                          onClick={() => openQuickContribute(row.periodNumber)}
                        >
                          {row.status === 'due' ? 'Pay Due' : 'Prepay'}
                        </Button>
                      ) : (
                        <Badge variant="secondary">Unpaid</Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Custody Rules & Member Savings Balances */}
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Users className="h-5 w-5 text-emerald-600" />
                {plan.custody_mode === 'shared_group_goal'
                  ? 'Shared Group Goal & Member Ledger'
                  : 'Member Accumulated Balances'}
              </CardTitle>
              <CardDescription>
                {custodyInfo.description} {withdrawalRuleInfo.description}
              </CardDescription>
            </div>
            {plan.custody_mode === 'shared_group_goal' && (
              <div className="min-w-[190px] space-y-1 text-right">
                <p className="text-xs font-medium text-muted-foreground">
                  Group Goal: {formatNaira(groupTotals.totalVerified)} /{' '}
                  {formatNaira(groupTotals.groupTarget)} ({groupProgressPercent}%)
                </p>
                <Progress value={groupProgressPercent} className="h-2" />
              </div>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <div className="divide-y rounded-lg border">
            {members.map((m) => {
              const s = memberStats.get(m.id) || {
                verifiedContributed: 0,
                pendingContributed: 0,
                approvedWithdrawn: 0,
                pendingWithdrawn: 0,
                availableBalance: 0,
                completedPeriods: new Set<number>(),
              };
              const pct =
                targetPerMember > 0
                  ? Math.min(100, Math.round((s.verifiedContributed / targetPerMember) * 100))
                  : 0;
              const name = m.display_name || 'Member';
              const initials = name
                .split(' ')
                .map((p) => p[0])
                .join('')
                .slice(0, 2)
                .toUpperCase();

              return (
                <div
                  key={m.id}
                  className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-center gap-3">
                    <Avatar className="h-9 w-9">
                      <AvatarImage src={m.avatar_url || undefined} />
                      <AvatarFallback>{initials || 'M'}</AvatarFallback>
                    </Avatar>
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium">{name}</p>
                        {m.id === currentUserId && (
                          <Badge variant="secondary" className="text-[10px]">
                            You
                          </Badge>
                        )}
                        {ownerId && m.id === ownerId && (
                          <Badge variant="outline" className="text-[10px]">
                            Admin
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {s.completedPeriods.size} of {plan.total_periods} periods saved
                        {s.pendingContributed > 0
                          ? ` · ${formatNaira(s.pendingContributed)} pending`
                          : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 sm:justify-end">
                    <div className="w-32 space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-muted-foreground">Progress</span>
                        <span className="font-medium">{pct}%</span>
                      </div>
                      <Progress value={pct} className="h-1.5" />
                    </div>
                    <div className="min-w-[115px] text-right">
                      <p className="text-sm font-semibold">
                        {formatNaira(s.availableBalance)}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Saved: {formatNaira(s.verifiedContributed)}
                        {s.approvedWithdrawn > 0
                          ? ` · Out: ${formatNaira(s.approvedWithdrawn)}`
                          : ''}
                      </p>
                    </div>
                    {isAdmin && plan.status !== 'completed' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 px-2"
                        onClick={() => openQuickAdminDeposit(m.id)}
                        title={`Record deposit for ${name}`}
                      >
                        <Plus className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Withdrawal History */}
      {withdrawals.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Withdrawal & Disbursement Log</CardTitle>
            <CardDescription>
              Full record of requested, approved, and declined savings withdrawals.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="divide-y rounded-lg border">
              {withdrawals.map((w) => {
                const member = memberLookup.get(w.user_id);
                return (
                  <div
                    key={w.id}
                    className="flex flex-col gap-1.5 p-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <p className="text-sm font-medium">
                        {member?.display_name || 'Member'} ·{' '}
                        {formatNaira(w.amount)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Requested {formatDate(w.requested_at)}
                        {w.reason ? ` · "${w.reason}"` : ''}
                        {w.review_note ? ` · Note: "${w.review_note}"` : ''}
                      </p>
                    </div>
                    <Badge
                      variant={
                        w.status === 'approved'
                          ? 'default'
                          : w.status === 'rejected'
                            ? 'destructive'
                            : 'outline'
                      }
                      className={
                        w.status === 'approved'
                          ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                          : ''
                      }
                    >
                      {w.status === 'approved'
                        ? 'Approved & Disbursed'
                        : w.status === 'rejected'
                          ? 'Declined'
                          : 'Pending Approval'}
                    </Badge>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
