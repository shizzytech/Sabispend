'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import {
  extendInviteExpiryAction,
  investigateFailedInviteAction,
  replaceInviteAdminAction,
  resendEligibleInviteAdminAction,
  revokePlatformInviteAction,
} from '@/app/platform-admin/actions';
import type { InvitationDetail } from '@/lib/platform-admin/invites-ops';
import type { PlatformAdminRole } from '@/lib/platform-admin/auth';
import { formatAdminDateTime } from '@/lib/platform-admin/format';
import { ConfirmReasonActionButton } from '@/components/platform-admin/trust-and-support-sections';
import {
  AlertTriangle,
  ArrowLeft,
  CalendarPlus,
  Copy,
  KeyRound,
  Link2,
  Loader2,
  RefreshCw,
  Send,
  ShieldAlert,
  Ticket,
  UserPlus,
  Users,
} from 'lucide-react';

interface InvitationDetailViewProps {
  detail: InvitationDetail;
  adminRole: PlatformAdminRole;
}

export function InvitationDetailView({ detail, adminRole }: InvitationDetailViewProps) {
  const router = useRouter();
  const { toast } = useToast();
  const { invite } = detail;

  const canSupportMutate = adminRole === 'super_admin' || adminRole === 'support';

  const [resendReason, setResendReason] = React.useState('');
  const [resendBusy, setResendBusy] = React.useState(false);
  const [resentUrl, setResentUrl] = React.useState<string | null>(null);

  const [extendDays, setExtendDays] = React.useState('7');
  const [extendReason, setExtendReason] = React.useState('');
  const [extendBusy, setExtendBusy] = React.useState(false);

  const [replaceDays, setReplaceDays] = React.useState('7');
  const [replaceReason, setReplaceReason] = React.useState('');
  const [replaceBusy, setReplaceBusy] = React.useState(false);
  const [replacementResult, setReplacementResult] = React.useState<{
    newInviteId: string;
    token: string;
    invitePath: string;
  } | null>(null);

  const [investigatePriority, setInvestigatePriority] = React.useState<'high' | 'urgent'>('high');
  const [investigateNotes, setInvestigateNotes] = React.useState('');
  const [investigateBusy, setInvestigateBusy] = React.useState(false);
  const [createdTicket, setCreatedTicket] = React.useState<{
    id: string;
    ticketNumber: string;
  } | null>(null);

  const isUsageExhausted =
    invite.maxUses !== null && invite.usedCount >= invite.maxUses;
  const isResendEligible =
    invite.effectiveStatus === 'pending' && !isUsageExhausted;
  const isExtendEligible =
    (invite.effectiveStatus === 'pending' || invite.effectiveStatus === 'expired') &&
    !isUsageExhausted;

  const copyPath = (path: string) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const full = `${origin}${path}`;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(full);
      toast({ title: 'Copied invitation link', description: full });
    }
  };

  async function handleResend(e: React.FormEvent) {
    e.preventDefault();
    setResendBusy(true);
    try {
      const res = await resendEligibleInviteAdminAction({
        inviteId: invite.id,
        reason: resendReason,
      });
      if ('error' in res && res.error) {
        toast({ variant: 'destructive', title: 'Error', description: res.error });
        return;
      }
      if ('invitePath' in res && res.invitePath) {
        setResentUrl(res.invitePath);
        setResendReason('');
        toast({
          title: 'Eligible invitation prepared for resend',
          description: `Audit logged. Link ready: ${res.invitePath}`,
        });
        router.refresh();
      }
    } finally {
      setResendBusy(false);
    }
  }

  async function handleExtend(e: React.FormEvent) {
    e.preventDefault();
    setExtendBusy(true);
    try {
      const res = await extendInviteExpiryAction({
        inviteId: invite.id,
        extendDays: Number(extendDays),
        reason: extendReason,
      });
      if ('error' in res && res.error) {
        toast({ variant: 'destructive', title: 'Error', description: res.error });
        return;
      }
      setExtendReason('');
      toast({
        title: `Expiry extended by ${extendDays} days`,
        description:
          'expiresAt' in res && res.expiresAt
            ? `New deadline: ${formatAdminDateTime(res.expiresAt)}`
            : undefined,
      });
      router.refresh();
    } finally {
      setExtendBusy(false);
    }
  }

  async function handleReplace(e: React.FormEvent) {
    e.preventDefault();
    setReplaceBusy(true);
    try {
      const res = await replaceInviteAdminAction({
        inviteId: invite.id,
        extendDays: Number(replaceDays),
        reason: replaceReason,
      });
      if ('error' in res && res.error) {
        toast({ variant: 'destructive', title: 'Error', description: res.error });
        return;
      }
      if ('newInviteId' in res && res.newInviteId && res.token && res.invitePath) {
        setReplacementResult({
          newInviteId: res.newInviteId,
          token: res.token,
          invitePath: res.invitePath,
        });
        setReplaceReason('');
        toast({
          title: 'Replacement invitation generated',
          description: `Token ${res.token} created (${replaceDays}d expiry).`,
        });
        router.refresh();
      }
    } finally {
      setReplaceBusy(false);
    }
  }

  async function handleInvestigate(e: React.FormEvent) {
    e.preventDefault();
    setInvestigateBusy(true);
    try {
      const res = await investigateFailedInviteAction({
        inviteId: invite.id,
        notes: investigateNotes,
        priority: investigatePriority,
      });
      if ('error' in res && res.error) {
        toast({ variant: 'destructive', title: 'Error', description: res.error });
        return;
      }
      if ('ticketId' in res && res.ticketId && res.ticketNumber) {
        setCreatedTicket({ id: res.ticketId, ticketNumber: res.ticketNumber });
        setInvestigateNotes('');
        toast({
          title: `Investigation ticket ${res.ticketNumber} opened`,
        });
        router.refresh();
      }
    } finally {
      setInvestigateBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <Link
            href="/platform-admin?section=invitations"
            className="inline-flex items-center text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="mr-1 h-3.5 w-3.5" />
            Back to Invitation Management
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-headline text-2xl font-bold font-mono">{invite.token}</h1>
            <Badge
              variant={
                invite.effectiveStatus === 'pending'
                  ? 'default'
                  : invite.effectiveStatus === 'revoked' || invite.effectiveStatus === 'declined'
                    ? 'destructive'
                    : 'secondary'
              }
              className="capitalize"
            >
              {invite.effectiveStatus}
            </Badge>
            <Badge variant="outline">
              {invite.inviteType === 'group'
                ? 'Reusable Group Invitation'
                : 'Direct Invitation'}
            </Badge>
            {invite.isStaleExpired && (
              <Badge variant="destructive">Stale DB active past expiry</Badge>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            Created {formatAdminDateTime(invite.createdAt)} • Group:{' '}
            <span className="font-medium text-foreground">{invite.groupName}</span>
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => copyPath(`/i/${invite.token}`)}
          >
            <Copy className="mr-1.5 h-3.5 w-3.5" />
            Copy /i/{invite.token}
          </Button>
          {canSupportMutate &&
            invite.effectiveStatus !== 'revoked' &&
            invite.effectiveStatus !== 'accepted' && (
              <ConfirmReasonActionButton
                triggerLabel="Revoke Invitation"
                title={`Revoke invitation ${invite.token}?`}
                description="This immediately blocks future acceptance on this token and records an administrative audit entry."
                actionLabel="Confirm Revoke"
                onConfirm={async (reason) => {
                  const res = await revokePlatformInviteAction(invite.id, reason);
                  if (res?.error) {
                    toast({ variant: 'destructive', title: 'Error', description: res.error });
                  } else {
                    toast({ title: 'Invitation revoked' });
                    router.refresh();
                  }
                }}
              />
            )}
        </div>
      </div>

      {/* Security Mechanism Distinction Callout */}
      <Card className="border-primary/30 bg-primary/5">
        <CardContent className="p-4 flex flex-wrap items-start justify-between gap-3 text-xs">
          <div className="space-y-1 max-w-3xl">
            <p className="font-semibold flex items-center gap-1.5 text-sm">
              {invite.inviteType === 'group' ? (
                <Link2 className="h-4 w-4 text-blue-600" />
              ) : (
                <UserPlus className="h-4 w-4 text-primary" />
              )}
              Mechanism Classification:{' '}
              {invite.inviteType === 'group'
                ? 'Reusable Group Invitation'
                : 'Direct Single-User Invitation'}
            </p>
            <p className="text-muted-foreground">
              {invite.inviteType === 'group'
                ? 'This multi-use community link invites participants into this group. If an existing Guest changed phones and lost access to groups they already belong to, do NOT instruct them to rejoin via this group link — issue or redeem a Guest Recovery Credential instead.'
                : 'This single-use invitation is bound to one intended recipient and target phone number to create or verify membership in a single group. It is separate from Guest Recovery Credentials, which restore an entire member session across devices.'}
            </p>
          </div>
          {detail.recipient && (
            <Button asChild variant="outline" size="sm" className="shrink-0">
              <Link href={`/platform-admin/recovery/${detail.recipient.id}`}>
                <KeyRound className="mr-1.5 h-3.5 w-3.5" />
                Inspect Guest Recovery Profile
              </Link>
            </Button>
          )}
        </CardContent>
      </Card>

      {/* Entities Overview */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-1.5">
              <Users className="h-4 w-4 text-primary" />
              Target Group
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5 text-xs">
            {detail.group ? (
              <>
                <Link
                  href={`/platform-admin/groups/${detail.group.id}`}
                  className="text-sm font-semibold hover:underline block"
                >
                  {detail.group.name}
                </Link>
                <p className="text-muted-foreground capitalize">
                  Kind: {detail.group.groupKind} • Members: {detail.group.memberCount}
                </p>
                <p className="text-muted-foreground">
                  Owner: <span className="text-foreground">{detail.group.ownerName}</span>
                </p>
                <p className="text-muted-foreground capitalize">
                  Assigned Role: <span className="text-foreground">{invite.role}</span>
                </p>
              </>
            ) : (
              <p className="text-muted-foreground">Group record unavailable.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Inviter</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5 text-xs">
            {detail.inviter ? (
              <>
                <Link
                  href={`/platform-admin/users/${detail.inviter.id}`}
                  className="text-sm font-semibold hover:underline block"
                >
                  {detail.inviter.displayName}
                </Link>
                <Badge variant="outline">{detail.inviter.accountType}</Badge>
                {detail.inviter.maskedPhone && (
                  <p className="font-mono text-muted-foreground">
                    Phone: {detail.inviter.maskedPhone}
                  </p>
                )}
              </>
            ) : (
              <p className="text-sm font-medium">{invite.inviterName}</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Intended Recipient &amp; Limits</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5 text-xs">
            {detail.recipient ? (
              <>
                <Link
                  href={`/platform-admin/users/${detail.recipient.id}`}
                  className="text-sm font-semibold hover:underline block"
                >
                  {detail.recipient.displayName}
                </Link>
                <div className="flex flex-wrap gap-1">
                  <Badge variant="outline">{detail.recipient.accountType}</Badge>
                  <Badge variant={detail.recipient.isGroupMember ? 'default' : 'secondary'}>
                    {detail.recipient.isGroupMember ? 'In Group' : 'Not Joined Yet'}
                  </Badge>
                </div>
                {invite.maskedPhone && (
                  <p className="font-mono text-muted-foreground">
                    Invite Phone: {invite.maskedPhone}
                  </p>
                )}
              </>
            ) : (
              <>
                <p className="text-muted-foreground">
                  {invite.inviteType === 'group'
                    ? 'Open reusable group invitation (any eligible member)'
                    : 'No linked user ID'}
                </p>
                {invite.maskedPhone && (
                  <p className="font-mono text-muted-foreground">
                    Target Phone: {invite.maskedPhone}
                  </p>
                )}
              </>
            )}
            <p className="text-muted-foreground">
              Uses: {invite.usedCount} / {invite.maxUses === null ? 'Unlimited' : invite.maxUses}
            </p>
            <p className="text-muted-foreground">
              Expires:{' '}
              {invite.expiresAt
                ? formatAdminDateTime(invite.expiresAt)
                : 'No expiry set'}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Failed Acceptance Diagnostic Hints */}
      {detail.diagnosisHints.length > 0 && (
        <Card className="border-amber-500/40 bg-amber-50/40 dark:bg-amber-950/15">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              Acceptance &amp; Security Diagnostics
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            <ul className="list-disc pl-5 space-y-1">
              {detail.diagnosisHints.map((hint, idx) => (
                <li key={idx}>{hint}</li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {/* Administrative Actions Workbench */}
      {canSupportMutate ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* 1. Resend Eligible Invitation */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Send className="h-4 w-4 text-primary" />
                Resend Eligible Invitation
              </CardTitle>
              <CardDescription className="text-xs">
                Log an administrative resend and reveal the verified link for outreach. Only active, unexpired invitations within usage caps are eligible.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleResend} className="space-y-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">Operational Reason</Label>
                  <Textarea
                    value={resendReason}
                    onChange={(e) => setResendReason(e.target.value)}
                    placeholder="e.g., Member reported not receiving original WhatsApp link..."
                    rows={2}
                    disabled={!isResendEligible || resendBusy}
                  />
                </div>
                {!isResendEligible && (
                  <p className="text-xs text-muted-foreground">
                    Ineligible right now because status is &ldquo;{invite.effectiveStatus}&rdquo;
                    {isUsageExhausted ? ' or usage cap is reached' : ''}. Use Extend Expiry or Generate Replacement below.
                  </p>
                )}
                {resentUrl && (
                  <div className="rounded-md border p-2.5 bg-muted/40 flex items-center justify-between gap-2 text-xs">
                    <code className="font-mono truncate">{resentUrl}</code>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7"
                      onClick={() => copyPath(resentUrl)}
                    >
                      <Copy className="mr-1 h-3 w-3" />
                      Copy
                    </Button>
                  </div>
                )}
                <Button
                  type="submit"
                  size="sm"
                  disabled={!isResendEligible || resendBusy || resendReason.trim().length < 3}
                >
                  {resendBusy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                  Log Resend &amp; Prepare Link
                </Button>
              </form>
            </CardContent>
          </Card>

          {/* 2. Extend Invitation Expiry */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <CalendarPlus className="h-4 w-4 text-primary" />
                Extend Invitation Expiry
              </CardTitle>
              <CardDescription className="text-xs">
                Push forward the expiry window and reactivate an expired unused token without changing its URL.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleExtend} className="space-y-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">Extension Duration</Label>
                  <Select
                    value={extendDays}
                    onValueChange={setExtendDays}
                    disabled={!isExtendEligible || extendBusy}
                  >
                    <SelectTrigger className="h-9">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="3">3 days</SelectItem>
                      <SelectItem value="7">7 days</SelectItem>
                      <SelectItem value="14">14 days</SelectItem>
                      <SelectItem value="30">30 days</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Operational Reason</Label>
                  <Textarea
                    value={extendReason}
                    onChange={(e) => setExtendReason(e.target.value)}
                    placeholder="e.g., Invitee requested more time to verify phone number..."
                    rows={2}
                    disabled={!isExtendEligible || extendBusy}
                  />
                </div>
                {!isExtendEligible && (
                  <p className="text-xs text-muted-foreground">
                    Revoked, accepted, declined, or maxed-out invitations cannot be extended; generate a replacement instead.
                  </p>
                )}
                <Button
                  type="submit"
                  size="sm"
                  disabled={!isExtendEligible || extendBusy || extendReason.trim().length < 3}
                >
                  {extendBusy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                  Extend Expiry (+{extendDays}d)
                </Button>
              </form>
            </CardContent>
          </Card>

          {/* 3. Generate Replacement Invitation */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <RefreshCw className="h-4 w-4 text-primary" />
                Generate Replacement Invitation
              </CardTitle>
              <CardDescription className="text-xs">
                Revokes active/expired prior token and issues a clean replacement token preserving mechanism ({invite.inviteType}) and group assignment.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleReplace} className="space-y-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">Replacement Expiry Window</Label>
                  <Select value={replaceDays} onValueChange={setReplaceDays} disabled={replaceBusy}>
                    <SelectTrigger className="h-9">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="3">3 days</SelectItem>
                      <SelectItem value="7">7 days</SelectItem>
                      <SelectItem value="14">14 days</SelectItem>
                      <SelectItem value="30">30 days</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Operational Reason</Label>
                  <Textarea
                    value={replaceReason}
                    onChange={(e) => setReplaceReason(e.target.value)}
                    placeholder="e.g., Old invite corrupted or accidentally revoked; replacing cleanly..."
                    rows={2}
                    disabled={replaceBusy}
                  />
                </div>
                {replacementResult && (
                  <div className="rounded-md border p-2.5 bg-emerald-50/50 dark:bg-emerald-950/20 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">
                        New Token: <code className="font-mono">{replacementResult.token}</code>
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7"
                        onClick={() => copyPath(replacementResult.invitePath)}
                      >
                        <Copy className="mr-1 h-3 w-3" />
                        Copy Link
                      </Button>
                    </div>
                    <Button asChild size="sm" variant="secondary" className="h-7 text-xs">
                      <Link href={`/platform-admin/invitations/${replacementResult.newInviteId}`}>
                        Open Replacement Invitation
                      </Link>
                    </Button>
                  </div>
                )}
                <Button
                  type="submit"
                  size="sm"
                  disabled={replaceBusy || replaceReason.trim().length < 3}
                >
                  {replaceBusy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                  Generate Replacement Token
                </Button>
              </form>
            </CardContent>
          </Card>

          {/* 4. Investigate Failed Acceptance */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Ticket className="h-4 w-4 text-amber-600" />
                Investigate Failed Acceptance
              </CardTitle>
              <CardDescription className="text-xs">
                Open a linked Support Desk investigation ticket under Groups &rarr; Invitation not working and record diagnostic findings.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleInvestigate} className="space-y-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">Priority</Label>
                  <Select
                    value={investigatePriority}
                    onValueChange={(v) => setInvestigatePriority(v as 'high' | 'urgent')}
                    disabled={investigateBusy}
                  >
                    <SelectTrigger className="h-9">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="high">High</SelectItem>
                      <SelectItem value="urgent">Urgent</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Investigation Findings / Member Report</Label>
                  <Textarea
                    value={investigateNotes}
                    onChange={(e) => setInvestigateNotes(e.target.value)}
                    placeholder="e.g., User saw 'link doesn't look right' after switching devices..."
                    rows={2}
                    disabled={investigateBusy}
                  />
                </div>
                {createdTicket && (
                  <div className="rounded-md border p-2.5 bg-muted/40 flex items-center justify-between text-xs">
                    <span>Opened ticket {createdTicket.ticketNumber}</span>
                    <Button asChild size="sm" variant="outline" className="h-7">
                      <Link href={`/platform-admin/support/${createdTicket.id}`}>
                        Open Ticket
                      </Link>
                    </Button>
                  </div>
                )}
                <Button
                  type="submit"
                  size="sm"
                  variant="secondary"
                  disabled={investigateBusy || investigateNotes.trim().length < 3}
                >
                  {investigateBusy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                  Log Failed Acceptance Investigation
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      ) : (
        <Card>
          <CardContent className="p-4 text-xs text-muted-foreground flex items-center gap-2">
            <ShieldAlert className="h-4 w-4" />
            Read-only role ({adminRole}): invitation mutations require support or super_admin access.
          </CardContent>
        </Card>
      )}

      {/* Related Support Tickets */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Related Support Tickets</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Ticket</TableHead>
                <TableHead>Subject</TableHead>
                <TableHead>Subcategory</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {detail.relatedTickets.map((t) => (
                <TableRow key={t.id}>
                  <TableCell className="font-mono text-xs">{t.ticketNumber}</TableCell>
                  <TableCell className="text-xs">{t.subject}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {t.subcategory || t.category}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className="capitalize">
                      {t.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button asChild size="sm" variant="outline" className="h-7 text-xs">
                      <Link href={`/platform-admin/support/${t.id}`}>Open</Link>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {detail.relatedTickets.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-6 text-xs text-muted-foreground">
                    No support tickets linked to this invitation yet.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Other Group Invitations & Audit Log */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Other Invitations in {invite.groupName}</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Token</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Inspect</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {detail.siblingGroupInvites.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="font-mono text-xs">{s.token}</TableCell>
                    <TableCell className="text-xs capitalize">{s.inviteType}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className="capitalize">
                        {s.effectiveStatus}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button asChild size="sm" variant="ghost" className="h-7 text-xs">
                        <Link href={`/platform-admin/invitations/${s.id}`}>View</Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
                {detail.siblingGroupInvites.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center py-6 text-xs text-muted-foreground">
                      No other invitations found for this group.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Administrative Audit Trail</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Action</TableHead>
                  <TableHead>Admin</TableHead>
                  <TableHead>Reason</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {detail.auditLogs.map((log) => (
                  <TableRow key={log.id}>
                    <TableCell className="text-xs font-mono">{log.action}</TableCell>
                    <TableCell className="text-xs">{log.adminEmail}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {log.reason || '—'}
                    </TableCell>
                  </TableRow>
                ))}
                {detail.auditLogs.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={3} className="text-center py-6 text-xs text-muted-foreground">
                      No Control Centre audit actions recorded for this invitation yet.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
