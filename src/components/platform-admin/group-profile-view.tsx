'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import type { PlatformGroupDetail } from '@/lib/platform-admin/group-detail';
import type { PlatformAdminRole } from '@/lib/platform-admin/auth';
import { formatAdminDate, formatAdminDateTime } from '@/lib/platform-admin/format';
import {
  investigateOrEscalateGroupAction,
  manageGroupGovernanceAction,
} from '@/app/platform-admin/actions';
import {
  SAFE_ACTION_SPECS,
  SafeSensitiveActionModal,
} from '@/components/platform-admin/safe-action-centre';
import {
  Activity,
  ArrowLeft,
  CalendarClock,
  ExternalLink,
  Landmark,
  Layers,
  Loader2,
  Lock,
  ShieldAlert,
  Users,
} from 'lucide-react';

type GroupActionMode =
  | 'suspend'
  | 'archive'
  | 'restore'
  | 'restrict'
  | 'flag_suspicious'
  | 'clear_suspicious'
  | 'investigate_complaint'
  | 'escalate_dispute';

interface GroupProfileViewProps {
  group: PlatformGroupDetail;
  adminRole: PlatformAdminRole;
}

const RESTRICTABLE_OPS = [
  { id: 'new_contributions', label: 'Pause New Contributions' },
  { id: 'payout_disbursements', label: 'Hold Payout Disbursements' },
  { id: 'new_invitations', label: 'Block New Member Invitations' },
];

function formatNaira(amount: number) {
  return `₦${Math.round(amount).toLocaleString()}`;
}

export function GroupProfileView({ group, adminRole }: GroupProfileViewProps) {
  const router = useRouter();
  const { toast } = useToast();
  const canGovern =
    adminRole === 'super_admin' ||
    adminRole === 'platform_admin' ||
    adminRole === 'support' ||
    adminRole === 'finance_ops';

  const [actionOpen, setActionOpen] = React.useState(false);
  const [safeSuspendOpen, setSafeSuspendOpen] = React.useState(false);
  const [actionMode, setActionMode] = React.useState<GroupActionMode>('investigate_complaint');
  const [actionSubject, setActionSubject] = React.useState('');
  const [actionReason, setActionReason] = React.useState('');
  const [restrictedOps, setRestrictedOps] = React.useState<string[]>(
    group.overview.restrictedOperations
  );
  const [busy, setBusy] = React.useState(false);

  const openActionModal = (mode: GroupActionMode) => {
    setActionMode(mode);
    setActionSubject('');
    setActionReason('');
    setRestrictedOps(group.overview.restrictedOperations);
    setActionOpen(true);
  };

  const handleSubmitAction = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (actionMode === 'investigate_complaint' || actionMode === 'escalate_dispute') {
        const res = await investigateOrEscalateGroupAction({
          groupId: group.overview.id,
          mode: actionMode,
          subject: actionSubject,
          reason: actionReason,
        });
        if (res?.error) {
          toast({ variant: 'destructive', title: 'Action failed', description: res.error });
          return;
        }
        toast({ title: `Case ${res.ticketNumber} created` });
      } else {
        const res = await manageGroupGovernanceAction({
          groupId: group.overview.id,
          mode: actionMode,
          restrictedOperations: actionMode === 'restrict' ? restrictedOps : undefined,
          reason: actionReason,
        });
        if (res?.error) {
          toast({ variant: 'destructive', title: 'Action failed', description: res.error });
          return;
        }
        toast({ title: 'Group governance state updated' });
      }

      setActionOpen(false);
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button asChild variant="link" className="p-0 h-auto text-muted-foreground">
          <Link href="/platform-admin?section=groups">
            <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
            Back to Group Directory
          </Link>
        </Button>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href={`/groups/${group.overview.id}`}>
              Open Member View
              <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
            </Link>
          </Button>
          {canGovern && (
            <>
              <Button
                size="sm"
                variant="destructive"
                onClick={() => setSafeSuspendOpen(true)}
              >
                <ShieldAlert className="mr-1.5 h-4 w-4" />
                Safe Suspend
              </Button>
              <Button size="sm" onClick={() => openActionModal('investigate_complaint')}>
                <ShieldAlert className="mr-1.5 h-4 w-4" />
                Group Actions
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Group Profile Header */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Layers className="h-5 w-5 text-primary" />
                <CardTitle className="font-headline text-2xl">{group.overview.name}</CardTitle>
                <Badge variant="outline">{group.overview.groupKind}</Badge>
                <Badge
                  variant={
                    group.overview.groupStatus === 'suspended'
                      ? 'destructive'
                      : group.overview.groupStatus === 'archived'
                      ? 'secondary'
                      : 'default'
                  }
                >
                  {group.overview.groupStatus}
                </Badge>
                {group.overview.suspiciousActivityFlagged && (
                  <Badge variant="destructive">Suspicious Activity Flagged</Badge>
                )}
              </div>
              <CardDescription className="text-xs font-mono">
                Group ID: {group.overview.id} • Creator:{' '}
                <Link
                  href={`/platform-admin/users/${group.overview.ownerId}`}
                  className="underline"
                >
                  {group.overview.ownerName}
                </Link>
                {group.overview.ownerIsGuest ? ' (Guest)' : ''} • {group.overview.totalMembers} member(s)
              </CardDescription>
            </div>
          </div>
        </CardHeader>
      </Card>

      {/* 5 Tabs */}
      <Tabs defaultValue="overview" className="space-y-4">
        <TabsList className="flex flex-wrap h-auto gap-1 justify-start">
          <TabsTrigger value="overview">Group Overview</TabsTrigger>
          <TabsTrigger value="members">Members ({group.members.length})</TabsTrigger>
          <TabsTrigger value="financial">Financial Activity</TabsTrigger>
          <TabsTrigger value="cycles">Contribution Cycles</TabsTrigger>
          <TabsTrigger value="activity">Group Activity</TabsTrigger>
        </TabsList>

        {/* Tab 1: Group Overview */}
        <TabsContent value="overview" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Group Overview &amp; Settings</CardTitle>
              <CardDescription>
                Administrative metadata, creator identity, status, and configured rules.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 text-sm">
                <div className="rounded-lg border p-3.5 space-y-1">
                  <p className="text-xs text-muted-foreground">Group Name</p>
                  <p className="font-medium">{group.overview.name}</p>
                </div>
                <div className="rounded-lg border p-3.5 space-y-1">
                  <p className="text-xs text-muted-foreground">Description</p>
                  <p className="text-xs">{group.overview.description || 'No description provided'}</p>
                </div>
                <div className="rounded-lg border p-3.5 space-y-1">
                  <p className="text-xs text-muted-foreground">Group Creator</p>
                  <Link
                    href={`/platform-admin/users/${group.overview.ownerId}`}
                    className="font-medium text-primary hover:underline"
                  >
                    {group.overview.ownerName}
                  </Link>
                </div>
                <div className="rounded-lg border p-3.5 space-y-1">
                  <p className="text-xs text-muted-foreground">Creation Date</p>
                  <p className="font-medium">
                    {formatAdminDateTime(group.overview.createdAt)}
                  </p>
                </div>
                <div className="rounded-lg border p-3.5 space-y-1">
                  <p className="text-xs text-muted-foreground">Total Members</p>
                  <p className="font-medium">{group.overview.totalMembers}</p>
                </div>
                <div className="rounded-lg border p-3.5 space-y-1">
                  <p className="text-xs text-muted-foreground">Group Status</p>
                  <p className="font-medium capitalize">{group.overview.groupStatus}</p>
                  {group.overview.statusReason && (
                    <p className="text-xs text-muted-foreground">{group.overview.statusReason}</p>
                  )}
                </div>
              </div>

              {group.overview.restrictedOperations.length > 0 && (
                <div className="rounded-lg border border-amber-500/40 bg-amber-50/40 dark:bg-amber-950/20 p-3.5 text-xs space-y-1">
                  <p className="font-semibold">Restricted Operations Active</p>
                  <div className="flex flex-wrap gap-1.5">
                    {group.overview.restrictedOperations.map((op) => (
                      <Badge key={op} variant="outline">{op}</Badge>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <p className="text-sm font-semibold mb-2">Group Settings</p>
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4 text-xs">
                  {group.overview.settingsSummary.map((s) => (
                    <div key={s.label} className="rounded border bg-muted/30 p-2.5">
                      <p className="text-muted-foreground">{s.label}</p>
                      <p className="font-medium mt-0.5">{s.value}</p>
                    </div>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 2: Members */}
        <TabsContent value="members">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Users className="h-5 w-5 text-primary" />
                Group Members &amp; Participation
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Member</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Membership Status</TableHead>
                    <TableHead>Joined</TableHead>
                    <TableHead>Contribution Participation</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {group.members.map((m) => (
                    <TableRow key={m.userId}>
                      <TableCell>
                        <Link
                          href={`/platform-admin/users/${m.userId}`}
                          className="font-medium text-sm text-primary hover:underline"
                        >
                          {m.displayName}
                        </Link>
                        <p className="text-xs text-muted-foreground font-mono">
                          {m.maskedPhone || 'No phone'} • {m.accountType}
                        </p>
                      </TableCell>
                      <TableCell>
                        <Badge variant={m.role === 'Admin' ? 'default' : 'outline'}>{m.role}</Badge>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            m.membershipStatus === 'suspended'
                              ? 'destructive'
                              : m.membershipStatus === 'restricted'
                              ? 'outline'
                              : 'secondary'
                          }
                        >
                          {m.membershipStatus}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatAdminDate(m.joinedAt)}
                      </TableCell>
                      <TableCell className="text-xs">
                        <span className="font-medium text-emerald-700 dark:text-emerald-300">
                          Paid: {formatNaira(m.contributedTotal)}
                        </span>
                        {' • '}
                        <span className="text-muted-foreground">
                          Due: {formatNaira(m.outstandingTotal)}
                        </span>
                        {m.openDefaultsCount > 0 && (
                          <Badge variant="destructive" className="ml-2 text-[10px]">
                            {m.openDefaultsCount} default(s)
                          </Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 3: Financial Activity (Strict Read-Only) */}
        <TabsContent value="financial" className="space-y-4">
          <Card className="border-primary/20 bg-muted/20">
            <CardContent className="p-4 flex items-center justify-between gap-3 text-xs sm:text-sm">
              <div className="flex items-center gap-2.5">
                <Lock className="h-4 w-4 text-primary flex-shrink-0" />
                <span>
                  {group.financialActivity.accessPolicy.canInspectTransactions ? (
                    <>
                      <strong>Immutable Financial Oversight:</strong> Platform administrators can inspect all group financial records here, but cannot casually rewrite contribution statuses or mark unpaid obligations as paid.
                    </>
                  ) : (
                    <>
                      <strong>Role-Restricted Financial View:</strong>{' '}
                      {group.financialActivity.accessPolicy.restrictionReason}
                    </>
                  )}
                </span>
              </div>
              <Badge variant="outline">
                {group.financialActivity.accessPolicy.canInspectTransactions
                  ? 'Read-Only'
                  : 'Role Restricted'}
              </Badge>
            </CardContent>
          </Card>

          {group.financialActivity.accessPolicy.canInspectTransactions &&
            group.financialActivity.accessPolicy.memberPrivacyMasked &&
            group.financialActivity.accessPolicy.restrictionReason && (
              <Card className="border-amber-300/70 bg-amber-50/50 dark:bg-amber-950/20">
                <CardContent className="p-3.5 text-xs flex items-center gap-2.5">
                  <ShieldAlert className="h-4 w-4 text-amber-700 dark:text-amber-300 flex-shrink-0" />
                  <span>{group.financialActivity.accessPolicy.restrictionReason}</span>
                </CardContent>
              </Card>
            )}

          {!group.financialActivity.accessPolicy.canInspectTransactions ? (
            <Card>
              <CardContent className="py-10 text-center text-sm text-muted-foreground space-y-1">
                <p className="font-medium text-foreground">
                  Group transaction ledgers are minimized for your role ({adminRole}).
                </p>
                <p className="text-xs">
                  Only Super Admin, Finance Ops, and Read-Only Auditor roles may inspect member contribution, expense, and payout ledgers.
                </p>
              </CardContent>
            </Card>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
                {[
                  { label: 'Expected', val: group.financialActivity.summary.expected },
                  { label: 'Submitted', val: group.financialActivity.summary.submittedPending },
                  { label: 'Confirmed', val: group.financialActivity.summary.confirmed },
                  { label: 'Paid Out', val: group.financialActivity.summary.paidOut },
                  { label: 'Outstanding', val: group.financialActivity.summary.outstandingBalance },
                  { label: 'Disputed', val: group.financialActivity.summary.disputedAmount },
                ].map((b) => (
                  <Card key={b.label}>
                    <CardHeader className="pb-1">
                      <CardTitle className="text-xs text-muted-foreground">{b.label}</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <p className="text-lg font-bold">{formatNaira(b.val)}</p>
                    </CardContent>
                  </Card>
                ))}
              </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Landmark className="h-4 w-4 text-primary" />
                  Contributions ({group.financialActivity.contributions.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Member</TableHead>
                      <TableHead>Paid / Due</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {group.financialActivity.contributions.slice(0, 15).map((c) => (
                      <TableRow key={c.id}>
                        <TableCell className="text-xs font-medium">{c.memberName}</TableCell>
                        <TableCell className="text-xs">
                          ₦{c.amountPaid.toLocaleString()} / ₦{c.amountDue.toLocaleString()}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-[10px]">{c.status}</Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                    {group.financialActivity.contributions.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={3} className="text-center py-6 text-xs text-muted-foreground">
                          No contribution records.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Expenses ({group.financialActivity.expenses.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Expense</TableHead>
                      <TableHead>Amount</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {group.financialActivity.expenses.slice(0, 15).map((e) => (
                      <TableRow key={e.id}>
                        <TableCell className="text-xs">
                          <p className="font-medium">{e.title}</p>
                          <p className="text-muted-foreground">{e.payerName}</p>
                        </TableCell>
                        <TableCell className="text-xs font-semibold">
                          ₦{e.amount.toLocaleString()}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-[10px]">{e.status}</Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                    {group.financialActivity.expenses.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={3} className="text-center py-6 text-xs text-muted-foreground">
                          No shared expenses recorded.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Payouts ({group.financialActivity.payouts.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Recipient</TableHead>
                      <TableHead>Amount</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {group.financialActivity.payouts.slice(0, 12).map((p) => (
                      <TableRow key={p.id}>
                        <TableCell className="text-xs">
                          <p className="font-medium">{p.recipientName}</p>
                          <p className="text-muted-foreground">{p.type}</p>
                        </TableCell>
                        <TableCell className="text-xs font-semibold">
                          ₦{p.amount.toLocaleString()}
                        </TableCell>
                        <TableCell>
                          <Badge variant="secondary" className="text-[10px]">{p.status}</Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                    {group.financialActivity.payouts.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={3} className="text-center py-6 text-xs text-muted-foreground">
                          No payouts recorded.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base text-destructive">
                  Disputed Payments &amp; Defaults ({group.financialActivity.disputedPayments.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Member</TableHead>
                      <TableHead>Amount</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {group.financialActivity.disputedPayments.map((d) => (
                      <TableRow key={d.id}>
                        <TableCell className="text-xs">
                          <p className="font-medium">{d.memberName}</p>
                          <p className="text-muted-foreground">{d.type}</p>
                        </TableCell>
                        <TableCell className="text-xs font-semibold">
                          ₦{d.amount.toLocaleString()}
                        </TableCell>
                        <TableCell>
                          <Badge variant="destructive" className="text-[10px]">{d.status}</Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                    {group.financialActivity.disputedPayments.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={3} className="text-center py-6 text-xs text-muted-foreground">
                          No disputed payments or defaults.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>
          </>
          )}
        </TabsContent>

        {/* Tab 4: Contribution Cycles */}
        <TabsContent value="cycles" className="space-y-4">
          <div className="grid gap-4 md:grid-cols-3">
            {[
              { title: 'Current Cycles', items: group.contributionCycles.currentCycles },
              { title: 'Completed Cycles', items: group.contributionCycles.completedCycles },
              { title: 'Cancelled Cycles', items: group.contributionCycles.cancelledCycles },
            ].map((bucket) => (
              <Card key={bucket.title}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">
                    {bucket.title} ({bucket.items.length})
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  {bucket.items.map((c) => (
                    <div key={c.id} className="rounded border p-2.5 space-y-1">
                      <div className="flex justify-between gap-2">
                        <span className="font-semibold">{c.kind}</span>
                        <Badge variant="outline" className="text-[10px]">{c.status}</Badge>
                      </div>
                      <p>₦{c.contributionAmount.toLocaleString()} • {c.frequency}</p>
                      <p className="text-muted-foreground">{c.progressLabel}</p>
                    </div>
                  ))}
                  {bucket.items.length === 0 && (
                    <p className="text-muted-foreground">None</p>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-primary" />
                Payout Schedule ({group.contributionCycles.payoutSchedule.length} rounds)
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Round</TableHead>
                    <TableHead>Recipient</TableHead>
                    <TableHead>Expected Pool</TableHead>
                    <TableHead>Contribution Deadline</TableHead>
                    <TableHead>Payout Date</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {group.contributionCycles.payoutSchedule.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="font-medium text-xs">Round {r.roundNumber}</TableCell>
                      <TableCell className="text-xs">{r.recipientName}</TableCell>
                      <TableCell className="text-xs font-semibold">
                        ₦{r.expectedTotal.toLocaleString()}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {r.contributionDeadline || '—'}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {r.payoutDate || '—'}
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary" className="text-[10px]">{r.payoutStatus}</Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                  {group.contributionCycles.payoutSchedule.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-6 text-xs text-muted-foreground">
                        No rotational payout rounds scheduled.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Default Records ({group.contributionCycles.defaults.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Member</TableHead>
                    <TableHead>Amount Owed</TableHead>
                    <TableHead>Late Fee</TableHead>
                    <TableHead>Stage</TableHead>
                    <TableHead>Created</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {group.contributionCycles.defaults.map((d) => (
                    <TableRow key={d.id}>
                      <TableCell className="text-xs font-medium">{d.memberName}</TableCell>
                      <TableCell className="text-xs font-semibold">
                        ₦{d.amountOwed.toLocaleString()}
                      </TableCell>
                      <TableCell className="text-xs">₦{d.lateFee.toLocaleString()}</TableCell>
                      <TableCell>
                        <Badge variant={d.status === 'resolved' ? 'secondary' : 'destructive'}>
                          {d.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatAdminDate(d.createdAt)}
                      </TableCell>
                    </TableRow>
                  ))}
                  {group.contributionCycles.defaults.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-6 text-xs text-muted-foreground">
                        No default records for this group.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 5: Group Activity */}
        <TabsContent value="activity" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Activity className="h-5 w-5 text-primary" />
                Group Activity Timeline
              </CardTitle>
              <CardDescription>
                Invitations sent, members added/removed, setting or order changes, transactions, and governance actions.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {group.groupActivity.length > 0 ? (
                <ul className="space-y-3">
                  {group.groupActivity.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-start justify-between gap-3 border-b pb-2.5 last:border-b-0 last:pb-0"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-xs font-semibold">{item.title}</p>
                        <p className="text-xs text-muted-foreground">{item.detail}</p>
                        <p className="text-[10px] text-muted-foreground">
                          {formatAdminDateTime(item.timestamp)}
                        </p>
                      </div>
                      <Badge variant="outline" className="text-[10px] flex-shrink-0">
                        {item.badge}
                      </Badge>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground">No activity recorded for this group yet.</p>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* C. Administrative Group Actions Dialog */}
      <Dialog open={actionOpen} onOpenChange={setActionOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-primary" />
              Administrative Group Actions
            </DialogTitle>
            <DialogDescription>
              Governance controls for <strong>{group.overview.name}</strong>. Historical financial records remain read-only.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitAction} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Governance Action</Label>
              <Select
                value={actionMode}
                onValueChange={(v) => setActionMode(v as GroupActionMode)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="investigate_complaint">Investigate a group complaint</SelectItem>
                  <SelectItem value="escalate_dispute">Escalate a group dispute</SelectItem>
                  <SelectItem value="flag_suspicious">Flag suspicious activity</SelectItem>
                  <SelectItem value="clear_suspicious">Clear suspicious activity flag</SelectItem>
                  <SelectItem value="restrict">Restrict certain operations</SelectItem>
                  <SelectItem value="suspend">Suspend group activity</SelectItem>
                  <SelectItem value="archive">Archive group</SelectItem>
                  <SelectItem value="restore">Restore archived / suspended group</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {actionMode === 'restrict' && (
              <div className="space-y-2 rounded-lg border p-3">
                <Label className="text-xs font-semibold">Select Operations to Restrict</Label>
                <div className="space-y-2">
                  {RESTRICTABLE_OPS.map((op) => {
                    const checked = restrictedOps.includes(op.id);
                    return (
                      <div key={op.id} className="flex items-center space-x-2">
                        <Checkbox
                          id={`op-${op.id}`}
                          checked={checked}
                          onCheckedChange={(val) => {
                            if (val) {
                              setRestrictedOps((prev) => Array.from(new Set([...prev, op.id])));
                            } else {
                              setRestrictedOps((prev) => prev.filter((item) => item !== op.id));
                            }
                          }}
                        />
                        <Label htmlFor={`op-${op.id}`} className="text-xs font-normal">
                          {op.label}
                        </Label>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {(actionMode === 'investigate_complaint' || actionMode === 'escalate_dispute') && (
              <div className="space-y-1.5">
                <Label htmlFor="group-case-subject">Case Subject</Label>
                <Input
                  id="group-case-subject"
                  value={actionSubject}
                  onChange={(e) => setActionSubject(e.target.value)}
                  placeholder="e.g. Disputed Round 2 contribution claim"
                  required
                />
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="group-action-reason">Operational Audit Reason (Required)</Label>
              <Textarea
                id="group-action-reason"
                rows={3}
                value={actionReason}
                onChange={(e) => setActionReason(e.target.value)}
                placeholder="Document findings, ticket references, or governance justification..."
                required
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setActionOpen(false)}>
                Close
              </Button>
              <Button type="submit" disabled={busy || actionReason.trim().length < 3}>
                {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Confirm Governance Action
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <SafeSensitiveActionModal
        open={safeSuspendOpen}
        onOpenChange={setSafeSuspendOpen}
        adminRole={adminRole}
        spec={SAFE_ACTION_SPECS.suspend_group}
        targetLabel={group.overview.name}
        onExecute={async (fullReason) => {
          const res = await manageGroupGovernanceAction({
            groupId: group.overview.id,
            mode: 'suspend',
            reason: fullReason,
          });
          if (res?.error) return { error: res.error };
          toast({ title: 'Group suspended safely' });
          router.refresh();
          return {
            summary: `Group "${group.overview.name}" has been suspended. Historical ledger records remain intact and the action was recorded in platform_admin_audit_logs.`,
          };
        }}
      />
    </div>
  );
}
