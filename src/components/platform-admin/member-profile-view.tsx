'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
import type { PlatformMemberDetail } from '@/lib/platform-admin/member-detail';
import type { PlatformAdminRole } from '@/lib/platform-admin/auth';
import { formatAdminDate, formatAdminDateTime } from '@/lib/platform-admin/format';
import {
  createSupportTicketAction,
  initiateRecoveryAssistanceAdminAction,
  investigateDuplicateAccountAction,
  resendGroupInviteAdminAction,
  revokeAllGuestSessionsAdminAction,
  revokeGuestSessionAdminAction,
  revokeRecoveryCredentialAdminAction,
  updateMemberModerationProfileAction,
} from '@/app/platform-admin/actions';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Copy,
  Eye,
  Headphones,
  KeyRound,
  Landmark,
  Layers,
  LifeBuoy,
  Loader2,
  Lock,
  Mail,
  Shield,
  ShieldAlert,
  UserCheck,
  UserCog,
} from 'lucide-react';

type AssistActionId =
  | 'resend_invitation'
  | 'send_recovery_instructions'
  | 'revoke_old_sessions'
  | 'resolve_access_issue'
  | 'investigate_duplicate'
  | 'update_profile'
  | 'open_ticket';

interface MemberProfileViewProps {
  member: PlatformMemberDetail;
  adminRole: PlatformAdminRole;
}

function formatNaira(amount: number) {
  return `₦${Math.round(amount).toLocaleString()}`;
}

function getInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return name.replace(/[^a-zA-Z0-9]/g, '').slice(0, 2).toUpperCase() || 'M';
}

export function MemberProfileView({ member, adminRole }: MemberProfileViewProps) {
  const router = useRouter();
  const { toast } = useToast();
  const canAssist = adminRole === 'super_admin' || adminRole === 'support';

  const [assistOpen, setAssistOpen] = React.useState(false);
  const [journeyFilter, setJourneyFilter] = React.useState<
    'all' | 'account' | 'group' | 'financial' | 'security' | 'support'
  >('all');
  const [journeyChronological, setJourneyChronological] = React.useState(true);
  const [selectedAssist, setSelectedAssist] = React.useState<AssistActionId>('send_recovery_instructions');
  const [assistReason, setAssistReason] = React.useState('');
  const [assistBusy, setAssistBusy] = React.useState(false);
  const [generatedInvitePath, setGeneratedInvitePath] = React.useState<string | null>(null);

  // Assist sub-fields
  const [selectedGroupId, setSelectedGroupId] = React.useState(
    member.groups[0]?.groupId || ''
  );
  const [editDisplayName, setEditDisplayName] = React.useState(member.overview.displayName);
  const [editAccountStatus, setEditAccountStatus] = React.useState<'active' | 'restricted' | 'suspended'>(
    member.overview.accountStatus
  );
  const [ticketSubject, setTicketSubject] = React.useState('');
  const [ticketCategory, setTicketCategory] = React.useState<
    'account_recovery' | 'contribution_dispute' | 'payout_issue' | 'invite_problem' | 'general'
  >('account_recovery');
  const [ticketPriority, setTicketPriority] = React.useState<'low' | 'medium' | 'high' | 'urgent'>('medium');

  const openAssistModal = (mode: AssistActionId) => {
    setSelectedAssist(mode);
    setAssistReason('');
    setGeneratedInvitePath(null);
    setAssistOpen(true);
  };

  const handleRunAssistAction = async (e: React.FormEvent) => {
    e.preventDefault();
    setAssistBusy(true);
    setGeneratedInvitePath(null);

    try {
      if (selectedAssist === 'resend_invitation') {
        if (!selectedGroupId) {
          toast({ variant: 'destructive', title: 'Select a group first' });
          return;
        }
        const res = await resendGroupInviteAdminAction({
          userId: member.overview.id,
          groupId: selectedGroupId,
          reason: assistReason,
        });
        if (res?.error) {
          toast({ variant: 'destructive', title: 'Failed', description: res.error });
          return;
        }
        setGeneratedInvitePath(res.invitePath || null);
        toast({ title: 'Invitation prepared', description: `Path: ${res.invitePath}` });
      } else if (
        selectedAssist === 'send_recovery_instructions' ||
        selectedAssist === 'resolve_access_issue'
      ) {
        const res = await initiateRecoveryAssistanceAdminAction({
          userId: member.overview.id,
          mode:
            selectedAssist === 'send_recovery_instructions'
              ? 'send_instructions'
              : 'resolve_access_issue',
          reason: assistReason,
        });
        if (res?.error) {
          toast({ variant: 'destructive', title: 'Failed', description: res.error });
          return;
        }
        toast({
          title: 'Recovery assistance recorded',
          description: res.note || (res.ticketNumber ? `Ticket ${res.ticketNumber} created.` : undefined),
        });
        setAssistOpen(false);
      } else if (selectedAssist === 'revoke_old_sessions') {
        const res = await revokeAllGuestSessionsAdminAction(
          member.overview.id,
          assistReason
        );
        if (res?.error) {
          toast({ variant: 'destructive', title: 'Failed', description: res.error });
          return;
        }
        toast({ title: 'All active guest device sessions revoked' });
        setAssistOpen(false);
      } else if (selectedAssist === 'investigate_duplicate') {
        const res = await investigateDuplicateAccountAction({
          userId: member.overview.id,
          flagDuplicate: !member.overview.duplicateFlagged,
          notes: assistReason,
        });
        if (res?.error) {
          toast({ variant: 'destructive', title: 'Failed', description: res.error });
          return;
        }
        toast({
          title: member.overview.duplicateFlagged
            ? 'Duplicate investigation flag cleared'
            : 'Duplicate identity investigation flagged',
        });
        setAssistOpen(false);
      } else if (selectedAssist === 'update_profile') {
        const res = await updateMemberModerationProfileAction({
          userId: member.overview.id,
          displayName: editDisplayName,
          accountStatus: editAccountStatus,
          reason: assistReason,
        });
        if (res?.error) {
          toast({ variant: 'destructive', title: 'Failed', description: res.error });
          return;
        }
        toast({
          title: 'Authorized profile update saved',
          description: res.note,
        });
        setAssistOpen(false);
      } else if (selectedAssist === 'open_ticket') {
        const res = await createSupportTicketAction({
          subject: ticketSubject,
          category: ticketCategory,
          priority: ticketPriority,
          description: assistReason,
          userId: member.overview.id,
        });
        if (res?.error) {
          toast({ variant: 'destructive', title: 'Failed', description: res.error });
          return;
        }
        toast({ title: `Ticket ${res.ticketNumber} created` });
        setTicketSubject('');
        setAssistOpen(false);
      }

      router.refresh();
    } finally {
      setAssistBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Breadcrumb + Member Header */}
      <div className="flex flex-col gap-4">
        <div>
          <Button asChild variant="link" className="p-0 h-auto text-muted-foreground">
            <Link href="/platform-admin?section=users">
              <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
              Back to User Directory
            </Link>
          </Button>
        </div>

        <Card>
          <CardContent className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <Avatar className="h-16 w-16 border">
                <AvatarImage src={member.overview.avatarUrl || undefined} alt={member.overview.displayName} />
                <AvatarFallback className="text-lg font-semibold">
                  {getInitials(member.overview.displayName)}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-headline text-2xl font-bold truncate">
                    {member.overview.displayName}
                  </h1>
                  <Badge variant={member.overview.accountType === 'Registered' ? 'default' : 'secondary'}>
                    {member.overview.accountType}
                  </Badge>
                  <Badge
                    variant={
                      member.overview.accountStatus === 'suspended'
                        ? 'destructive'
                        : member.overview.accountStatus === 'restricted'
                        ? 'outline'
                        : 'secondary'
                    }
                  >
                    {member.overview.accountStatus}
                  </Badge>
                  {member.overview.duplicateFlagged && (
                    <Badge variant="destructive">Duplicate Investigation</Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground font-mono truncate">
                  User ID: {member.overview.id}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 flex-shrink-0">
              <Button asChild variant="outline">
                <Link href={`/platform-admin/users/${member.overview.id}/experience`}>
                  <Eye className="mr-2 h-4 w-4" />
                  Investigate User Experience
                </Link>
              </Button>
              {canAssist && (
                <Button onClick={() => openAssistModal('send_recovery_instructions')}>
                  <LifeBuoy className="mr-2 h-4 w-4" />
                  Assist Member
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 5-Tab Member Investigation View */}
      <Tabs defaultValue="overview" className="space-y-4">
        <TabsList className="flex flex-wrap h-auto gap-1 justify-start">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="journey">
            Journey Timeline ({member.journeyTimeline.length})
          </TabsTrigger>
          <TabsTrigger value="groups">Groups ({member.groups.length})</TabsTrigger>
          <TabsTrigger value="financial">Financial Activity</TabsTrigger>
          <TabsTrigger value="security">Account Security</TabsTrigger>
          <TabsTrigger value="support">
            Support History ({member.supportHistory.tickets.length})
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Overview */}
        <TabsContent value="overview">
          <Card>
            <CardHeader>
              <CardTitle>Member Overview</CardTitle>
              <CardDescription>
                Identity, verification, membership scope, and lifecycle summary.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 text-sm">
              <div className="rounded-lg border p-3.5 space-y-1">
                <p className="text-xs text-muted-foreground">Full Name</p>
                <p className="font-medium">{member.overview.displayName}</p>
              </div>
              <div className="rounded-lg border p-3.5 space-y-1">
                <p className="text-xs text-muted-foreground">Phone Number (Masked)</p>
                <p className="font-medium font-mono">
                  {member.overview.maskedPhone || 'Not registered'}
                </p>
              </div>
              <div className="rounded-lg border p-3.5 space-y-1">
                <p className="text-xs text-muted-foreground">Email</p>
                <p className="font-medium truncate">
                  {member.overview.email || 'Not linked (Guest)'}
                </p>
              </div>
              <div className="rounded-lg border p-3.5 space-y-1">
                <p className="text-xs text-muted-foreground">Account Type</p>
                <p className="font-medium">{member.overview.accountType}</p>
              </div>
              <div className="rounded-lg border p-3.5 space-y-1">
                <p className="text-xs text-muted-foreground">Account Creation Date</p>
                <p className="font-medium">
                  {formatAdminDateTime(member.overview.createdAt)}
                </p>
              </div>
              <div className="rounded-lg border p-3.5 space-y-1">
                <p className="text-xs text-muted-foreground">Account Status</p>
                <p className="font-medium capitalize">{member.overview.accountStatus}</p>
                {member.overview.statusReason && (
                  <p className="text-xs text-muted-foreground">{member.overview.statusReason}</p>
                )}
              </div>
              <div className="rounded-lg border p-3.5 space-y-1">
                <p className="text-xs text-muted-foreground">Last Active Date</p>
                <p className="font-medium">
                  {member.overview.lastActiveAt
                    ? formatAdminDateTime(member.overview.lastActiveAt)
                    : 'No activity recorded'}
                </p>
              </div>
              <div className="rounded-lg border p-3.5 space-y-1">
                <p className="text-xs text-muted-foreground">Verification Status</p>
                <p className="font-medium">{member.overview.verificationLabel}</p>
              </div>
              <div className="rounded-lg border p-3.5 space-y-1">
                <p className="text-xs text-muted-foreground">Groups &amp; Contribution Cycles</p>
                <p className="font-medium">
                  {member.overview.groupCount} group(s) • {member.overview.contributionCycleCount} cycle(s)
                </p>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 2: Groups */}
        <TabsContent value="groups">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Layers className="h-5 w-5 text-primary" />
                Group Memberships
              </CardTitle>
              <CardDescription>
                Click any group to open its detailed administrative profile.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Group</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Joined</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {member.groups.map((g) => (
                    <TableRow key={g.groupId}>
                      <TableCell>
                        <Link
                          href={`/platform-admin/groups/${g.groupId}`}
                          className="font-medium text-sm text-primary hover:underline"
                        >
                          {g.name}
                        </Link>
                        <p className="text-[11px] text-muted-foreground">{g.groupKind}</p>
                      </TableCell>
                      <TableCell>
                        <Badge variant={g.role === 'Admin' ? 'default' : 'outline'}>
                          {g.role}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary">{g.status}</Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatAdminDate(g.joinedAt)}
                      </TableCell>
                    </TableRow>
                  ))}
                  {member.groups.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={4} className="text-center py-8 text-sm text-muted-foreground">
                        Member does not belong to any groups.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 3: Financial Activity (Read-Only) */}
        <TabsContent value="financial" className="space-y-4">
          <Card className="border-primary/20 bg-muted/20">
            <CardContent className="p-4 flex items-center justify-between gap-3 text-xs sm:text-sm">
              <div className="flex items-center gap-2.5">
                <Lock className="h-4 w-4 text-primary flex-shrink-0" />
                <span>
                  {member.financialActivity.accessPolicy.canInspectTransactions ? (
                    <>
                      <strong>Read-Only Financial Ledger:</strong> Platform administrators can inspect contributions, shared expenses, confirmations, payouts, balances, and disputes here without altering historical financial records.
                    </>
                  ) : (
                    <>
                      <strong>Role-Restricted Financial View:</strong>{' '}
                      {member.financialActivity.accessPolicy.restrictionReason}
                    </>
                  )}
                </span>
              </div>
              <Badge variant="outline">
                {member.financialActivity.accessPolicy.canInspectTransactions
                  ? 'Read-Only'
                  : 'Role Restricted'}
              </Badge>
            </CardContent>
          </Card>

          {member.financialActivity.accessPolicy.canInspectTransactions &&
            member.financialActivity.accessPolicy.memberPrivacyMasked &&
            member.financialActivity.accessPolicy.restrictionReason && (
              <Card className="border-amber-300/70 bg-amber-50/50 dark:bg-amber-950/20">
                <CardContent className="p-3.5 text-xs flex items-center gap-2.5">
                  <ShieldAlert className="h-4 w-4 text-amber-700 dark:text-amber-300 flex-shrink-0" />
                  <span>{member.financialActivity.accessPolicy.restrictionReason}</span>
                </CardContent>
              </Card>
            )}

          {!member.financialActivity.accessPolicy.canInspectTransactions ? (
            <Card>
              <CardContent className="py-10 text-center text-sm text-muted-foreground space-y-1">
                <p className="font-medium text-foreground">
                  Individual financial history is minimized for your role ({adminRole}).
                </p>
                <p className="text-xs">
                  Only Super Admin, Finance Ops, and Read-Only Auditor roles may inspect member contribution and payout records.
                </p>
              </CardContent>
            </Card>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <Card>
                  <CardHeader className="pb-1">
                    <CardTitle className="text-xs text-muted-foreground">Confirmed Payments</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-xl font-bold text-emerald-700 dark:text-emerald-300">
                      {formatNaira(member.financialActivity.summary.confirmedContributions)}
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-1">
                    <CardTitle className="text-xs text-muted-foreground">Submitted (Pending)</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-xl font-bold text-amber-700 dark:text-amber-300">
                      {formatNaira(member.financialActivity.summary.submittedClaimsPending)}
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-1">
                    <CardTitle className="text-xs text-muted-foreground">Payouts Received</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-xl font-bold text-primary">
                      {formatNaira(member.financialActivity.summary.payoutsReceived)}
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-1">
                    <CardTitle className="text-xs text-muted-foreground">Outstanding Balances</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-xl font-bold">
                      {formatNaira(member.financialActivity.summary.outstandingObligations)}
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-1">
                    <CardTitle className="text-xs text-muted-foreground">Disputed / Defaulted</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-xl font-bold text-destructive">
                      {formatNaira(member.financialActivity.summary.disputedAmount)}
                    </p>
                  </CardContent>
                </Card>
              </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Landmark className="h-4 w-4 text-primary" />
                  Contribution Payments ({member.financialActivity.contributionPayments.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Group</TableHead>
                      <TableHead>Due / Paid</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {member.financialActivity.contributionPayments.slice(0, 12).map((c) => (
                      <TableRow key={c.id}>
                        <TableCell className="text-xs">
                          <p className="font-medium">{c.groupName}</p>
                          <p className="text-muted-foreground">{c.source}</p>
                        </TableCell>
                        <TableCell className="text-xs">
                          ₦{c.amountPaid.toLocaleString()} / ₦{c.amountDue.toLocaleString()}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-[10px]">{c.status}</Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                    {member.financialActivity.contributionPayments.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={3} className="text-center py-6 text-xs text-muted-foreground">
                          No contribution schedule records.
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
                  Shared Expenses ({member.financialActivity.sharedExpenses.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Expense</TableHead>
                      <TableHead>Share</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {member.financialActivity.sharedExpenses.slice(0, 12).map((e) => (
                      <TableRow key={e.id}>
                        <TableCell className="text-xs">
                          <p className="font-medium">{e.title}</p>
                          <p className="text-muted-foreground">{e.groupName}</p>
                        </TableCell>
                        <TableCell className="text-xs">
                          ₦{e.shareAmount.toLocaleString()}
                        </TableCell>
                        <TableCell>
                          <Badge variant={e.isPaid ? 'secondary' : 'outline'} className="text-[10px]">
                            {e.isPaid ? 'Settled' : 'Pending'}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                    {member.financialActivity.sharedExpenses.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={3} className="text-center py-6 text-xs text-muted-foreground">
                          No shared expense splits recorded.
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
                  Payment Confirmations &amp; Payouts ({member.financialActivity.paymentConfirmations.length + member.financialActivity.payoutRecords.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Item</TableHead>
                      <TableHead>Amount</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {member.financialActivity.payoutRecords.slice(0, 6).map((p) => (
                      <TableRow key={p.id}>
                        <TableCell className="text-xs">
                          <p className="font-medium">{p.type}</p>
                          <p className="text-muted-foreground">{p.groupName}</p>
                        </TableCell>
                        <TableCell className="text-xs font-semibold">
                          ₦{p.amount.toLocaleString()}
                        </TableCell>
                        <TableCell>
                          <Badge variant="default" className="text-[10px]">{p.status}</Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                    {member.financialActivity.paymentConfirmations.slice(0, 8).map((pc) => (
                      <TableRow key={pc.id}>
                        <TableCell className="text-xs">
                          <p className="font-medium">{pc.groupName}</p>
                          <p className="text-muted-foreground font-mono">{pc.reference || pc.method || 'Payment'}</p>
                        </TableCell>
                        <TableCell className="text-xs">₦{pc.amount.toLocaleString()}</TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-[10px]">{pc.status}</Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                    {member.financialActivity.payoutRecords.length === 0 &&
                      member.financialActivity.paymentConfirmations.length === 0 && (
                        <TableRow>
                          <TableCell colSpan={3} className="text-center py-6 text-xs text-muted-foreground">
                            No confirmations or payouts recorded.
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
                  Disputed Transactions &amp; Defaults ({member.financialActivity.disputedTransactions.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Group / Type</TableHead>
                      <TableHead>Amount</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {member.financialActivity.disputedTransactions.map((d) => (
                      <TableRow key={d.id}>
                        <TableCell className="text-xs">
                          <p className="font-medium">{d.groupName}</p>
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
                    {member.financialActivity.disputedTransactions.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={3} className="text-center py-6 text-xs text-muted-foreground">
                          No disputed transactions or defaults.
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

        {/* Tab 4: Account Security */}
        <TabsContent value="security" className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Shield className="h-4 w-4 text-primary" />
                  Identity &amp; Auth Linking
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5 text-xs">
                <div className="flex justify-between border-b pb-2">
                  <span className="text-muted-foreground">Account Classification</span>
                  <span className="font-medium">{member.overview.accountType}</span>
                </div>
                <div className="flex justify-between border-b pb-2">
                  <span className="text-muted-foreground">Linked Supabase Auth ID</span>
                  <span className="font-mono">{member.accountSecurity.authId || 'Not linked'}</span>
                </div>
                <div className="flex justify-between border-b pb-2">
                  <span className="text-muted-foreground">Phone Verification</span>
                  <span className="font-medium">
                    {member.accountSecurity.phoneVerified ? 'Verified' : 'Unverified'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Secret Exposure Policy</span>
                  <span className="font-medium text-emerald-700 dark:text-emerald-300">
                    Recovery secrets hidden from admins
                  </span>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-amber-600" />
                  Controlled Security Actions
                </CardTitle>
                <CardDescription>
                  Every action requires an operational reason and writes to audit logs.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={!canAssist || member.accountSecurity.activeSessions.length === 0}
                  onClick={() => openAssistModal('revoke_old_sessions')}
                >
                  Revoke All Guest Sessions
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!canAssist}
                  onClick={() => openAssistModal('resolve_access_issue')}
                >
                  Initiate Recovery Assistance
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!canAssist}
                  onClick={() => openAssistModal('investigate_duplicate')}
                >
                  {member.overview.duplicateFlagged ? 'Clear Duplicate Flag' : 'Flag Possible Duplicate'}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!canAssist}
                  onClick={async () => {
                    const res = await initiateRecoveryAssistanceAdminAction({
                      userId: member.overview.id,
                      mode: 'escalate_ownership',
                      reason: 'Escalated account ownership verification from Account Security tab',
                    });
                    if (res?.error) {
                      toast({ variant: 'destructive', title: 'Error', description: res.error });
                    } else {
                      toast({ title: 'Ownership verification escalated' });
                      router.refresh();
                    }
                  }}
                >
                  Escalate Ownership Verification
                </Button>
              </CardContent>
            </Card>
          </div>

          {member.accountSecurity.duplicateSiblings.length > 0 && (
            <Card className="border-amber-500/40 bg-amber-50/40 dark:bg-amber-950/20">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                  Possible Duplicate Accounts ({member.accountSecurity.duplicateSiblings.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {member.accountSecurity.duplicateSiblings.map((sib) => (
                  <div
                    key={sib.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-background p-3 text-xs"
                  >
                    <div>
                      <p className="font-medium">{sib.displayName || 'Unnamed'}</p>
                      <p className="text-muted-foreground font-mono">
                        {sib.maskedPhone} • {sib.id}
                      </p>
                    </div>
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/platform-admin/users/${sib.id}`}>Inspect Sibling</Link>
                    </Button>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-primary" />
                  Recovery Credentials (Prefix Only)
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Prefix</TableHead>
                      <TableHead>Failures</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {member.accountSecurity.recoveryCredentials.map((cred) => (
                      <TableRow key={cred.id}>
                        <TableCell className="font-mono text-xs">{cred.tokenPrefix}...</TableCell>
                        <TableCell>{cred.failedAttempts}</TableCell>
                        <TableCell>
                          <Badge variant={cred.revokedAt ? 'secondary' : 'default'}>
                            {cred.revokedAt ? 'Revoked' : 'Active'}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          {!cred.revokedAt && canAssist && (
                            <Button
                              size="sm"
                              variant="destructive"
                              onClick={async () => {
                                const res = await revokeRecoveryCredentialAdminAction(
                                  cred.id,
                                  member.overview.id,
                                  'Revoked from Member Security tab'
                                );
                                if (res?.error) {
                                  toast({ variant: 'destructive', title: 'Error', description: res.error });
                                } else {
                                  toast({ title: 'Recovery credential revoked' });
                                  router.refresh();
                                }
                              }}
                            >
                              Revoke
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                    {member.accountSecurity.recoveryCredentials.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={4} className="text-center py-6 text-xs text-muted-foreground">
                          No recovery credentials generated.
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
                  Active Device Sessions ({member.accountSecurity.activeSessions.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Device / Source</TableHead>
                      <TableHead>Last Seen</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {member.accountSecurity.activeSessions.map((sess) => (
                      <TableRow key={sess.id}>
                        <TableCell className="text-xs">
                          <p className="font-medium">{sess.deviceLabel || 'Browser Session'}</p>
                          <Badge variant="outline" className="text-[10px]">
                            {sess.recoverySource || 'invite'}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {formatAdminDateTime(sess.lastSeenAt)}
                        </TableCell>
                        <TableCell className="text-right">
                          {canAssist && (
                            <Button
                              size="sm"
                              variant="destructive"
                              onClick={async () => {
                                const res = await revokeGuestSessionAdminAction(
                                  sess.id,
                                  member.overview.id,
                                  'Revoked from Member Security tab'
                                );
                                if (res?.error) {
                                  toast({ variant: 'destructive', title: 'Error', description: res.error });
                                } else {
                                  toast({ title: 'Device session revoked' });
                                  router.refresh();
                                }
                              }}
                            >
                              Revoke
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                    {member.accountSecurity.activeSessions.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={3} className="text-center py-6 text-xs text-muted-foreground">
                          No active guest device sessions.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Recent Account Security &amp; Linking Events ({member.accountSecurity.securityEvents.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Event</TableHead>
                    <TableHead>Timestamp</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {member.accountSecurity.securityEvents.map((ev) => (
                    <TableRow key={ev.id}>
                      <TableCell className="font-mono text-xs">{ev.eventType}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatAdminDateTime(ev.createdAt)}
                      </TableCell>
                    </TableRow>
                  ))}
                  {member.accountSecurity.securityEvents.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={2} className="text-center py-6 text-xs text-muted-foreground">
                        No security events logged.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 5: Support History */}
        <TabsContent value="support" className="space-y-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Headphones className="h-5 w-5 text-primary" />
                  Support Tickets &amp; Cases
                </CardTitle>
                <CardDescription>
                  Complaints, access requests, disputes, and resolution notes linked to this member.
                </CardDescription>
              </div>
              {canAssist && (
                <Button size="sm" onClick={() => openAssistModal('open_ticket')}>
                  Open Support Ticket
                </Button>
              )}
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Ticket</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Priority</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Created</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {member.supportHistory.tickets.map((t) => (
                    <TableRow key={t.id}>
                      <TableCell>
                        <p className="font-mono text-xs text-muted-foreground">{t.ticketNumber}</p>
                        <p className="text-sm font-medium">{t.subject}</p>
                        {t.description && (
                          <p className="text-xs text-muted-foreground">{t.description}</p>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">{t.category}</TableCell>
                      <TableCell>
                        <Badge variant="outline">{t.priority}</Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary">{t.status}</Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatAdminDate(t.createdAt)}
                      </TableCell>
                    </TableRow>
                  ))}
                  {member.supportHistory.tickets.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-6 text-xs text-muted-foreground">
                        {member.supportHistory.ticketsReady
                          ? 'No support tickets linked to this member.'
                          : 'Support tickets table is pending migration.'}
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
                Internal Admin Notes &amp; Actions ({member.supportHistory.adminActions.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Admin</TableHead>
                    <TableHead>Action</TableHead>
                    <TableHead>Notes / Reason</TableHead>
                    <TableHead>Timestamp</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {member.supportHistory.adminActions.map((a) => (
                    <TableRow key={a.id}>
                      <TableCell className="text-xs">
                        <p className="font-medium">{a.adminEmail}</p>
                        <Badge variant="outline" className="text-[10px]">{a.adminRole}</Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs">{a.action}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{a.reason || '—'}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatAdminDateTime(a.createdAt)}
                      </TableCell>
                    </TableRow>
                  ))}
                  {member.supportHistory.adminActions.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={4} className="text-center py-6 text-xs text-muted-foreground">
                        No admin audit notes recorded for this member yet.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 6: Member Journey Timeline */}
        <TabsContent value="journey">
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <UserCheck className="h-5 w-5 text-primary" />
                    Member Journey Timeline
                  </CardTitle>
                  <CardDescription>
                    Complete chronological history from signup and group invitations through contributions, payouts, recovery credentials, and device sessions.
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs"
                  onClick={() => setJourneyChronological((v) => !v)}
                >
                  {journeyChronological ? 'Order: Oldest → Newest' : 'Order: Newest → Oldest'}
                </Button>
              </div>
              <div className="flex flex-wrap gap-1.5 pt-2">
                {(
                  [
                    { id: 'all', label: 'All Events' },
                    { id: 'account', label: 'Account' },
                    { id: 'group', label: 'Groups & Invites' },
                    { id: 'financial', label: 'Contributions & Payouts' },
                    { id: 'security', label: 'Recovery & Sessions' },
                    { id: 'support', label: 'Support & Admin' },
                  ] as const
                ).map((tab) => (
                  <Button
                    key={tab.id}
                    type="button"
                    size="sm"
                    variant={journeyFilter === tab.id ? 'default' : 'outline'}
                    className="h-7 text-xs"
                    onClick={() => setJourneyFilter(tab.id)}
                  >
                    {tab.label}
                  </Button>
                ))}
              </div>
            </CardHeader>
            <CardContent>
              {(() => {
                const filtered = member.journeyTimeline.filter(
                  (ev) => journeyFilter === 'all' || ev.category === journeyFilter
                );
                const ordered = journeyChronological ? [...filtered].reverse() : filtered;

                if (ordered.length === 0) {
                  return (
                    <p className="text-sm text-muted-foreground py-6 text-center">
                      No journey events match the selected filter.
                    </p>
                  );
                }

                return (
                  <ol className="relative border-l border-border ml-3 space-y-4 pl-6">
                    {ordered.map((ev) => (
                      <li key={ev.id} className="relative">
                        <span className="absolute -left-[31px] top-1.5 h-2.5 w-2.5 rounded-full bg-primary ring-4 ring-background" />
                        <div className="flex flex-wrap items-start justify-between gap-2 rounded-lg border p-3 bg-muted/20">
                          <div className="space-y-0.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-mono font-semibold text-primary">
                                {formatAdminDate(ev.timestamp)}
                              </span>
                              <span className="text-sm font-semibold capitalize">
                                {ev.title}
                              </span>
                            </div>
                            <p className="text-xs text-muted-foreground">{ev.detail}</p>
                            <p className="text-[10px] text-muted-foreground">
                              {formatAdminDateTime(ev.timestamp)}
                            </p>
                          </div>
                          <Badge variant="outline" className="text-[10px] capitalize shrink-0">
                            {ev.badge}
                          </Badge>
                        </div>
                      </li>
                    ))}
                  </ol>
                );
              })()}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* C. Assist Member Controlled Workflow Dialog */}
      <Dialog open={assistOpen} onOpenChange={setAssistOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <LifeBuoy className="h-5 w-5 text-primary" />
              Assist Member: {member.overview.displayName}
            </DialogTitle>
            <DialogDescription>
              Controlled support actions assist the member without transferring ownership of their account.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleRunAssistAction} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Support Action</Label>
              <Select
                value={selectedAssist}
                onValueChange={(v) => {
                  setSelectedAssist(v as AssistActionId);
                  setGeneratedInvitePath(null);
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="resend_invitation">Resend invitation</SelectItem>
                  <SelectItem value="send_recovery_instructions">
                    Send account recovery instructions
                  </SelectItem>
                  <SelectItem value="revoke_old_sessions">Revoke old sessions</SelectItem>
                  <SelectItem value="resolve_access_issue">Resolve account access issue</SelectItem>
                  <SelectItem value="investigate_duplicate">Investigate duplicate account</SelectItem>
                  <SelectItem value="update_profile">
                    Update verified profile information
                  </SelectItem>
                  <SelectItem value="open_ticket">Open support ticket</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {selectedAssist === 'resend_invitation' && (
              <div className="space-y-2">
                <Label>Target Joined Group</Label>
                <Select value={selectedGroupId} onValueChange={setSelectedGroupId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select group..." />
                  </SelectTrigger>
                  <SelectContent>
                    {member.groups.map((g) => (
                      <SelectItem key={g.groupId} value={g.groupId}>
                        {g.name} ({g.role})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {generatedInvitePath && (
                  <div className="rounded-lg border bg-emerald-50 dark:bg-emerald-950/30 p-3 flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-medium">{generatedInvitePath}</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        navigator.clipboard.writeText(
                          `${window.location.origin}${generatedInvitePath}`
                        );
                        toast({ title: 'Invite link copied' });
                      }}
                    >
                      <Copy className="h-3.5 w-3.5 mr-1" />
                      Copy URL
                    </Button>
                  </div>
                )}
              </div>
            )}

            {selectedAssist === 'update_profile' && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="assist-display-name">Display Name</Label>
                  <Input
                    id="assist-display-name"
                    value={editDisplayName}
                    onChange={(e) => setEditDisplayName(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Account Status</Label>
                  <Select
                    value={editAccountStatus}
                    onValueChange={(v) =>
                      setEditAccountStatus(v as 'active' | 'restricted' | 'suspended')
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="active">Active</SelectItem>
                      <SelectItem value="restricted">Restricted</SelectItem>
                      <SelectItem value="suspended">Suspended</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}

            {selectedAssist === 'open_ticket' && (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="assist-ticket-subject">Ticket Subject</Label>
                  <Input
                    id="assist-ticket-subject"
                    value={ticketSubject}
                    onChange={(e) => setTicketSubject(e.target.value)}
                    placeholder="Brief summary of member request..."
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1.5">
                    <Label>Category</Label>
                    <Select
                      value={ticketCategory}
                      onValueChange={(v) => setTicketCategory(v as typeof ticketCategory)}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="account_recovery">Account Recovery</SelectItem>
                        <SelectItem value="contribution_dispute">Contribution Dispute</SelectItem>
                        <SelectItem value="payout_issue">Payout Issue</SelectItem>
                        <SelectItem value="invite_problem">Invite Problem</SelectItem>
                        <SelectItem value="general">General</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Priority</Label>
                    <Select
                      value={ticketPriority}
                      onValueChange={(v) => setTicketPriority(v as typeof ticketPriority)}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="low">Low</SelectItem>
                        <SelectItem value="medium">Medium</SelectItem>
                        <SelectItem value="high">High</SelectItem>
                        <SelectItem value="urgent">Urgent</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="assist-reason">Operational Reason / Support Notes (Required)</Label>
              <Textarea
                id="assist-reason"
                rows={3}
                value={assistReason}
                onChange={(e) => setAssistReason(e.target.value)}
                placeholder="Document the verified member request or operational reason..."
                required
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setAssistOpen(false)}>
                Close
              </Button>
              <Button type="submit" disabled={assistBusy || assistReason.trim().length < 3}>
                {assistBusy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Execute Action
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
