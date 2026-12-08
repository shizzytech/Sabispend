import Header from '@/components/header';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
  CardFooter,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowDownLeft, ArrowUpRight, PlusCircle, ArrowRight } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { createPrivilegedServerClient } from '@/lib/supabase/admin';
import type { Group } from '@/lib/definitions';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth/require-user';
import { GuestUpgradePrompt } from '@/components/guest-upgrade-prompt';
import { GuestGatedButton } from '@/components/full-account-required';
import {
  GuestRecoveryManager,
  type ActiveRecoveryKeySummary,
  type SecurityAuditLogItem,
} from '@/components/guest-recovery-manager';
import {
  RecoverySecurityBanner,
  type RecoverySessionEvent,
} from '@/components/recovery-security-banner';
import { Badge } from '@/components/ui/badge';
import { getSplitRemainingAmount, normalizeFundingType } from '@/lib/expenses/calculations';
import { getFrequencyLabel, getFrequencyNoun, type RotationalFrequency } from '@/lib/rotational/schedule';

// Re-exporting Expense and ExpenseSplit with correct FK names for this page
type Expense = {
  id: string;
  group_id: string;
  title?: string | null;
  description: string;
  amount: number;
  advance_amount?: number | null;
  paid_by_user_id: string | null;
  funding_type?: string | null;
  date: string;
  expense_splits: ExpenseSplit[];
};

type ExpenseSplit = {
  user_id: string;
  amount: number;
  amount_paid?: number | null;
  is_paid: boolean;
};


export default async function Dashboard({ searchParams }: { searchParams?: { [key:string]: string | string[] | undefined } }) {
  const supabase = createClient();
  const { data: { user: authUser } } = await supabase.auth.getUser();
  const continueAsGuest = searchParams?.continue_as_guest === 'true';

  // The layout already called requireUser, but we call it again to get the data.
  // This is the safe pattern: get the canonical user first.
  const user = await getCurrentUser();
  
  if (!user) {
    // This should not happen because of the layout, but as a safeguard:
    redirect('/login');
  }

  const isGuest = !authUser;

  // If it's a guest (no user) and they haven't explicitly chosen to continue, show the upgrade page.
  if (isGuest && !continueAsGuest) {
    redirect('/upgrade');
  }

  // All subsequent queries use the canonical user ID.
  const currentUserId = user.id;
  const currentUserName = user.display_name || 'Friend';

  const privilegedDb = createPrivilegedServerClient();
  let activeRecoveryKey: ActiveRecoveryKeySummary | null = null;
  let activeSessionCount = 1;
  let unacknowledgedRecoveries: RecoverySessionEvent[] = [];
  let securityAuditLogs: SecurityAuditLogItem[] = [];

  const [sessionRes, auditRes] = await Promise.all([
    privilegedDb
      .from('guest_sessions')
      .select('id, created_at, device_label, recovery_source, recovery_notice_dismissed_at')
      .eq('user_id', currentUserId)
      .is('revoked_at', null)
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false }),
    privilegedDb
      .from('security_audit_logs')
      .select('id, event_type, created_at')
      .eq('user_id', currentUserId)
      .order('created_at', { ascending: false })
      .limit(8),
  ]);

  if (!auditRes.error && Array.isArray(auditRes.data)) {
    securityAuditLogs = auditRes.data as SecurityAuditLogItem[];
  }

  if (!sessionRes.error && Array.isArray(sessionRes.data)) {
    activeSessionCount = Math.max(1, sessionRes.data.length);
    unacknowledgedRecoveries = (sessionRes.data as Array<{
      id: string;
      created_at: string;
      device_label?: string | null;
      recovery_source?: string | null;
      recovery_notice_dismissed_at?: string | null;
    }>)
      .filter((s) => s.recovery_source === 'recovery_link' && !s.recovery_notice_dismissed_at)
      .map((s) => ({
        id: s.id,
        created_at: s.created_at,
        device_label: s.device_label,
      }));
  }

  if (isGuest) {
    const extRes = await privilegedDb
      .from('guest_recovery_credentials')
      .select('id, token_prefix, created_at, last_used_at, expires_at, failed_attempts')
      .eq('user_id', currentUserId)
      .is('revoked_at', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    let recRow = extRes.data as ActiveRecoveryKeySummary | null;
    if (extRes.error && (extRes.error.code === '42703' || extRes.error.code === 'PGRST204')) {
      const baseRes = await privilegedDb
        .from('guest_recovery_credentials')
        .select('id, created_at, last_used_at, expires_at, failed_attempts')
        .eq('user_id', currentUserId)
        .is('revoked_at', null)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      recRow = (baseRes.data as ActiveRecoveryKeySummary | null) || null;
    }

    if (recRow) {
      activeRecoveryKey = recRow;
    }
  }

  // Fetch groups the user is a member of
  const { data: groupMemberships } = await supabase
    .from('group_members')
    .select('group_id')
    .eq('user_id', currentUserId);

  const groupIds = groupMemberships?.map(gm => gm.group_id) || [];
  
  let userGroups: (Group & {
    member_count: number;
    expense_count: number;
    group_kind?: string;
    rotational_summary?: string | null;
  })[] = [];
  let allExpenses: Expense[] = [];
  let pendingRotationalContribs: {
    group_id: string;
    amount_due: number;
    amount_paid: number;
    round_number: number;
    frequency: RotationalFrequency;
  }[] = [];

  if (groupIds.length > 0) {
    const [{ data: groupsData }, { data: expensesData }, { data: cyclesData }, { data: myRotContribs }] =
      await Promise.all([
        supabase
          .from('groups')
          .select(`
              *,
              group_members(count),
              expenses(count)
          `)
          .in('id', groupIds),
        supabase
          .from('expenses')
          .select('*, expense_splits(*)')
          .in('group_id', groupIds),
        supabase
          .from('rotational_cycles')
          .select('group_id, contribution_amount, frequency, current_round, total_rounds, status')
          .in('group_id', groupIds),
        supabase
          .from('rotational_contributions')
          .select('group_id, amount_due, amount_paid, status, rotational_rounds!inner(round_number, rotational_cycles!inner(frequency, current_round, status))')
          .eq('user_id', currentUserId)
          .not('status', 'in', '(confirmed,paid)'),
      ]);

    const cycleByGroup = new Map<string, any>();
    cyclesData?.forEach((c) => cycleByGroup.set(c.group_id, c));

    userGroups = groupsData?.map(g => {
      const cycle = cycleByGroup.get(g.id);
      let rotationalSummary: string | null = null;
      if (cycle) {
        const freq = getFrequencyLabel(cycle.frequency as RotationalFrequency);
        rotationalSummary =
          cycle.status === 'draft'
            ? `Rotational (${freq}) · Setting order`
            : cycle.status === 'completed'
            ? `Rotational (${freq}) · Completed`
            : `Rotational (${freq}) · ${getFrequencyNoun(cycle.frequency)} ${cycle.current_round} of ${cycle.total_rounds || '?'}`;
      }
      return {
        ...g,
        id: g.id,
        name: g.name,
        iconUrl: g.icon_url || '',
        type: 'custom',
        members: [],
        expenses: [],
        creatorId: g.owner_id,
        inviteCode: '',
        group_kind: g.group_kind || 'shared_expense',
        rotational_summary: rotationalSummary,
        member_count: (g.group_members[0] as any)?.count || 0,
        expense_count: (g.expenses[0] as any)?.count || 0,
      };
    }) || [];

    allExpenses = expensesData as any || [];

    pendingRotationalContribs = (myRotContribs || [])
      .filter((rc: any) => {
        const round = rc.rotational_rounds;
        const cyc = round?.rotational_cycles;
        return cyc?.status === 'active' && round?.round_number === cyc?.current_round;
      })
      .map((rc: any) => ({
        group_id: rc.group_id,
        amount_due: Number(rc.amount_due),
        amount_paid: Number(rc.amount_paid || 0),
        round_number: rc.rotational_rounds.round_number,
        frequency: rc.rotational_rounds.rotational_cycles.frequency as RotationalFrequency,
      }));
  }

  const savingsSummaryByGroup = new Map<string, string>();
  if (groupIds.length > 0) {
    const { data: savingsPlansData } = await supabase
      .from('savings_plans')
      .select('group_id, contribution_amount, frequency, custom_interval_days, total_periods')
      .in('group_id', groupIds);

    (savingsPlansData as Array<{
      group_id: string;
      contribution_amount: number;
      frequency: RotationalFrequency;
      custom_interval_days?: number | null;
      total_periods: number;
    }> | null)?.forEach((sp) => {
      savingsSummaryByGroup.set(
        sp.group_id,
        `Savings: ₦${Number(sp.contribution_amount).toLocaleString()} · ${sp.total_periods} periods`
      );
    });
  }

  // Calculate Balances
  let getsBack = 0; // Amount others owe the current user
  let pendingSharesTotal = 0; // Amount the current user owes others

  allExpenses.forEach(expense => {
    const fundingType = normalizeFundingType(expense.funding_type, expense.paid_by_user_id);

    // Reimbursement: upfront payer gets back unpaid shares from others
    if (fundingType === 'reimbursement' && expense.paid_by_user_id === currentUserId) {
      expense.expense_splits.forEach(split => {
        const remaining = getSplitRemainingAmount(split);
        if (split.user_id !== currentUserId && remaining > 0) {
          getsBack += remaining;
        }
      });
    } else if (fundingType === 'partial_advance' && expense.paid_by_user_id === currentUserId) {
      const advanceAmount = Number(expense.advance_amount || 0);
      const payerSplit = expense.expense_splits.find(s => s.user_id === currentUserId);
      const excessAdvance = payerSplit
        ? Math.max(0, advanceAmount - Number(payerSplit.amount || 0))
        : advanceAmount;
      getsBack += excessAdvance;
    }

    // Check splits where the current user has an unpaid share or collection contribution
    const userSplit = expense.expense_splits.find(split => split.user_id === currentUserId);
    if (userSplit) {
      const remaining = getSplitRemainingAmount(userSplit);
      if (remaining > 0 && (fundingType !== 'reimbursement' || expense.paid_by_user_id !== currentUserId)) {
        pendingSharesTotal += remaining;
      }
    }
  });

  pendingRotationalContribs.forEach((rc) => {
    const remaining = Math.max(0, rc.amount_due - rc.amount_paid);
    if (remaining > 0) {
      pendingSharesTotal += remaining;
    }
  });

  const balance = {
    getsBack,
    pending: pendingSharesTotal,
    net: getsBack - pendingSharesTotal,
  };


  // Find who owes you and whom you owe from all expenses
  const { data: allUsers } = await supabase.from('users').select('id, display_name');
  const userMap = new Map(allUsers?.map(p => [p.id, p.display_name]));

  const pendingItems = {
    getsBack: [] as { from: string, amount: number, for: string, group: string }[],
    shares: [] as { to: string, amount: number, for: string, group: string }[],
  }

  allExpenses.forEach(expense => {
    const fundingType = normalizeFundingType(expense.funding_type, expense.paid_by_user_id);
    const groupName = userGroups.find(g => g.id === expense.group_id)?.name || 'a group';
    const expenseLabel = expense.title || expense.description;
    // If current user paid upfront (reimbursement), others owe them
    if (fundingType === 'reimbursement' && expense.paid_by_user_id === currentUserId) {
      expense.expense_splits.forEach(split => {
        const remaining = getSplitRemainingAmount(split);
        if (split.user_id !== currentUserId && remaining > 0) {
          const memberName = userMap.get(split.user_id) || 'Someone';
          pendingItems.getsBack.push({ from: memberName, amount: remaining, for: expenseLabel, group: groupName });
        }
      });
    }
    // Check if current user owes money (reimbursement, group collection, or partial advance)
    const userSplit = expense.expense_splits.find(s => s.user_id === currentUserId);
    if (userSplit) {
      const remaining = getSplitRemainingAmount(userSplit);
      if (remaining > 0 && (fundingType !== 'reimbursement' || expense.paid_by_user_id !== currentUserId)) {
        const payerName = fundingType === 'group_collection'
          ? `${groupName} (Collection)`
          : (expense.paid_by_user_id ? userMap.get(expense.paid_by_user_id) : null) || 'Someone';
        pendingItems.shares.push({ to: payerName, amount: remaining, for: expenseLabel, group: groupName });
      }
    }
  });

  pendingRotationalContribs.forEach((rc) => {
    const remaining = Math.max(0, rc.amount_due - rc.amount_paid);
    if (remaining > 0) {
      const groupName = userGroups.find((g) => g.id === rc.group_id)?.name || 'Rotational Group';
      pendingItems.shares.push({
        to: `${groupName} (Ajo)`,
        amount: remaining,
        for: `${getFrequencyNoun(rc.frequency)} ${rc.round_number} Contribution`,
        group: groupName,
      });
    }
  });


  return (
    <div className="flex min-h-screen w-full flex-col">
      <Header />
      <main className="flex min-h-[calc(100vh-4rem)] flex-1 flex-col gap-4 bg-background p-4 md:gap-8 md:p-10">
        <div className="container mx-auto">
          <RecoverySecurityBanner recoveries={unacknowledgedRecoveries} />
          {isGuest && <GuestUpgradePrompt />}
          {isGuest && (
            <GuestRecoveryManager
              activeRecoveryKey={activeRecoveryKey}
              activeSessionCount={activeSessionCount}
              securityAuditLogs={securityAuditLogs}
            />
          )}
          <div className="mb-8">
            <h1 className="font-headline text-3xl md:text-4xl">
              Hello, {currentUserName.split(' ')[0] || 'Friend'}!
            </h1>
            <p className="text-muted-foreground">Here’s a summary of your activity, to keep things clear.</p>
          </div>

          <div className="grid gap-4 md:grid-cols-3 mb-8">
            <Card className="bg-primary/10 border-primary/20">
              <CardHeader>
                <CardTitle className="flex items-center justify-between">
                  <span>Gets Back</span>
                  <ArrowUpRight className="h-5 w-5 text-primary" />
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-bold text-primary">
                  ₦{balance.getsBack.toLocaleString()}
                </p>
              </CardContent>
            </Card>
            <Card className="bg-accent/10 border-accent/20">
              <CardHeader>
                <CardTitle className="flex items-center justify-between">
                  <span>Pending Shares</span>
                  <ArrowDownLeft className="h-5 w-5 text-accent" />
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-bold text-accent-foreground">
                  ₦{balance.pending.toLocaleString()}
                </p>
              </CardContent>
            </Card>
            <Card className="bg-card">
              <CardHeader>
                <CardTitle>Net Balance</CardTitle>
              </CardHeader>
              <CardContent>
                <p className={`text-3xl font-bold ${balance.net >= 0 ? 'text-foreground' : 'text-amber-600'}`}>
                  {balance.net < 0 ? '-' : ''}₦{Math.abs(balance.net).toLocaleString()}
                </p>
              </CardContent>
            </Card>
          </div>
          
          <div className="grid gap-8 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Pending Contributions from Others</CardTitle>
                <CardDescription>A quick look at contributions pending from others.</CardDescription>
              </CardHeader>
              <CardContent>
                {pendingItems.getsBack.length > 0 ? (
                  <ul className="space-y-3">
                    {pendingItems.getsBack.slice(0, 3).map((item, i) => (
                      <li key={i} className="flex justify-between items-center text-sm p-2 rounded-md bg-background">
                        <span><strong>{item.from}</strong>'s share for "{item.for}"</span>
                        <span className="font-bold">₦{item.amount.toLocaleString()}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">Nobody owes you right now. All clear.</p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Your Pending Shares</CardTitle>
                <CardDescription>A summary of your pending contributions.</CardDescription>
              </CardHeader>
              <CardContent>
                {pendingItems.shares.length > 0 ? (
                  <ul className="space-y-3">
                    {pendingItems.shares.slice(0, 3).map((item, i) => (
                      <li key={i} className="flex justify-between items-center text-sm p-2 rounded-md bg-background">
                        <span>Your share to <strong>{item.to}</strong> for "{item.for}"</span>
                        <span className="font-bold">₦{item.amount.toLocaleString()}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">You have no pending shares. All clear.</p>
                )}
              </CardContent>
               {pendingItems.shares.length > 0 && (
                <CardFooter>
                  <Button asChild variant="secondary" className="w-full">
                    <Link href="/my-debts">
                      See All Your Shares <ArrowRight className="ml-2 h-4 w-4" />
                    </Link>
                  </Button>
                </CardFooter>
              )}
            </Card>
          </div>

          <div className="mt-8">
            <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
              <h2 className="font-headline text-2xl">Your Groups</h2>
              <div className="flex flex-wrap items-center gap-2">
                {isGuest && (
                  <Button variant="outline" asChild>
                    <Link href="/profile">
                      Guest Profile &amp; Leave Groups
                    </Link>
                  </Button>
                )}
                {isGuest ? (
                  <GuestGatedButton variant="outline" featureName="Create a New Group">
                    <PlusCircle className="mr-2 h-4 w-4" />
                    New Group
                  </GuestGatedButton>
                ) : (
                  <Button variant="outline" asChild>
                    <Link href="/groups/create">
                      <PlusCircle className="mr-2 h-4 w-4" />
                      New Group
                    </Link>
                  </Button>
                )}
              </div>
            </div>
            {userGroups.length > 0 ? (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {userGroups.map((group) => (
                  <Link key={group.id} href={`/groups/${group.id}`} passHref>
                    <Card className="hover:shadow-lg transition-shadow cursor-pointer h-full flex flex-col">
                      <CardHeader className="flex-row items-center gap-4">
                        <Image
                          src={group.iconUrl}
                          alt={group.name}
                          width={64}
                          height={64}
                          className="rounded-lg aspect-square object-cover"
                        />
                        <div>
                          <CardTitle className="font-headline">{group.name}</CardTitle>
                          <CardDescription>{group.member_count} members</CardDescription>
                        </div>
                      </CardHeader>
                      <CardContent className="flex-grow">
                        {group.rotational_summary ? (
                          <Badge variant="outline">{group.rotational_summary}</Badge>
                        ) : savingsSummaryByGroup.has(group.id) ? (
                          <Badge
                            variant="outline"
                            className="border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                          >
                            {savingsSummaryByGroup.get(group.id)}
                          </Badge>
                        ) : (
                          <p className="text-sm text-muted-foreground">
                            {group.expense_count} expenses tracked.
                          </p>
                        )}
                      </CardContent>
                    </Card>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="text-center py-10 border-2 border-dashed rounded-lg">
                <h3 className="text-lg font-semibold">No groups yet.</h3>
                <p className="text-muted-foreground mb-4">
                  {isGuest
                    ? 'Join a group via an invite link, or complete full account setup to create your own group.'
                    : 'Create a group to start sharing costs with friends.'}
                </p>
                {isGuest ? (
                  <GuestGatedButton featureName="Create a New Group">
                    <PlusCircle className="mr-2 h-4 w-4" />
                    Create a Group
                  </GuestGatedButton>
                ) : (
                  <Button asChild>
                    <Link href="/groups/create">
                      <PlusCircle className="mr-2 h-4 w-4" />
                      Create a Group
                    </Link>
                  </Button>
                )}
              </div>
            )}
          </div>

          {process.env.NODE_ENV === 'development' && user && (
            <Card className="mt-8 bg-amber-50/50 border-amber-200">
                <CardHeader>
                    <CardTitle className="text-amber-900">🐞 Debug Panel (Dev Only)</CardTitle>
                    <CardDescription>
                        This panel shows the current user's identity details to help debug issues.
                    </CardDescription>
                </CardHeader>
                <CardContent className="text-sm space-y-2 font-mono text-amber-800">
                    <p><strong>Auth UID (auth.users.id):</strong> {authUser?.id || 'N/A'}</p>
                    <p><strong>Canonical User ID (users.id):</strong> {user.id}</p>
                    <p><strong>Phone Hash:</strong> {user.phone_hash}</p>
                    <p><strong>Group Memberships Count:</strong> {groupIds.length}</p>
                </CardContent>
            </Card>
          )}

        </div>
      </main>
    </div>
  );
}
