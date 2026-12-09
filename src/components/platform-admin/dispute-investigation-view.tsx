'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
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
import { performDisputeWorkflowAction } from '@/app/platform-admin/actions';
import type { DisputeInvestigationDetail } from '@/lib/platform-admin/disputes-ops';
import type { PlatformAdminRole } from '@/lib/platform-admin/auth';
import { formatAdminDate, formatAdminDateTime } from '@/lib/platform-admin/format';
import {
  ArrowLeft,
  CalendarClock,
  Landmark,
  Loader2,
  Lock,
  MessageSquare,
  Scale,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';

interface DisputeInvestigationViewProps {
  detail: DisputeInvestigationDetail;
  adminRole: PlatformAdminRole;
}

const RESTRICT_OPS = [
  { id: 'new_contributions', label: 'Restrict New Contributions' },
  { id: 'payout_disbursements', label: 'Hold Payout Disbursements' },
  { id: 'new_invitations', label: 'Block New Invitations' },
];

function formatNaira(amount: number) {
  return `₦${Math.round(amount).toLocaleString()}`;
}

export function DisputeInvestigationView({
  detail,
  adminRole,
}: DisputeInvestigationViewProps) {
  const router = useRouter();
  const { toast } = useToast();

  const canOperate =
    adminRole === 'super_admin' || adminRole === 'support' || adminRole === 'finance_ops';

  const [actionType, setActionType] = React.useState<
    | 'open_investigation'
    | 'request_info'
    | 'member_explanation'
    | 'escalate'
    | 'documented_resolution_partial'
    | 'documented_resolution_full'
    | 'restrict_operations'
  >('open_investigation');
  const [notes, setNotes] = React.useState('');
  const [restrictedOps, setRestrictedOps] = React.useState<string[]>(['payout_disbursements']);
  const [restrictMember, setRestrictMember] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  const handleSubmitWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const res = await performDisputeWorkflowAction({
      kind: detail.kind,
      targetId: detail.targetId,
      defaultId: detail.defaultId,
      disputeCaseId: detail.disputeCaseId,
      userId: detail.member.id,
      groupId: detail.group.id,
      actionType,
      notes,
      restrictedOperations:
        actionType === 'restrict_operations' ? restrictedOps : undefined,
      restrictMemberAccount:
        actionType === 'restrict_operations' ? restrictMember : undefined,
    });
    setBusy(false);

    if (res?.error) {
      toast({ variant: 'destructive', title: 'Action failed', description: res.error });
      return;
    }

    toast({ title: 'Dispute record updated' });
    setNotes('');
    router.refresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button asChild variant="link" className="p-0 h-auto text-muted-foreground">
          <Link href="/platform-admin?section=disputes">
            <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
            Back to Disputes &amp; Defaults
          </Link>
        </Button>
        <Badge variant="outline" className="gap-1">
          <Lock className="h-3 w-3" />
          Facilitates Recordkeeping — Non-Guarantor
        </Badge>
      </div>

      {/* Header */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Scale className="h-5 w-5 text-primary" />
                <Badge variant="outline" className="font-mono">
                  {detail.referenceCode}
                </Badge>
                <Badge
                  variant={
                    detail.statusNormalized === 'resolved'
                      ? 'secondary'
                      : detail.statusNormalized === 'escalated' ||
                        detail.statusNormalized === 'overdue'
                      ? 'destructive'
                      : 'default'
                  }
                >
                  {detail.statusLabel}
                </Badge>
                <Badge variant="outline">{detail.disputeType.replace(/_/g, ' ')}</Badge>
              </div>
              <CardTitle className="font-headline text-2xl pt-1">
                <Link
                  href={`/platform-admin/users/${detail.member.id}`}
                  className="hover:underline"
                >
                  {detail.member.displayName}
                </Link>{' '}
                —{' '}
                <Link
                  href={`/platform-admin/groups/${detail.group.id}`}
                  className="text-primary hover:underline"
                >
                  {detail.group.name}
                </Link>
              </CardTitle>
              <CardDescription className="text-xs">
                {detail.member.accountType} ({detail.member.maskedPhone || 'No phone'}) • Group Status:{' '}
                {detail.group.moderationStatus}
              </CardDescription>
            </div>
          </div>
        </CardHeader>

        {detail.resolutionSummary && (
          <CardContent className="border-t pt-4">
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-50/40 dark:bg-emerald-950/20 p-3 text-xs space-y-1">
              <p className="font-semibold text-emerald-900 dark:text-emerald-200">
                Documented Resolution Summary
              </p>
              <p>{detail.resolutionSummary}</p>
            </div>
          </CardContent>
        )}
      </Card>

      {/* 1. Original Contribution Obligation & 2. Scheduled Due Dates */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Landmark className="h-4 w-4 text-primary" />
              Original Contribution Obligation
            </CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded border p-2.5">
              <p className="text-muted-foreground">Original Amount Due</p>
              <p className="text-base font-bold">
                {formatNaira(detail.obligation.originalAmountDue)}
              </p>
            </div>
            <div className="rounded border p-2.5">
              <p className="text-muted-foreground">Amount Paid</p>
              <p className="text-base font-bold text-emerald-700 dark:text-emerald-300">
                {formatNaira(detail.obligation.amountPaid)}
              </p>
            </div>
            <div className="rounded border p-2.5">
              <p className="text-muted-foreground">Amount Outstanding</p>
              <p className="text-base font-bold text-destructive">
                {formatNaira(detail.obligation.amountOutstanding)}
              </p>
            </div>
            <div className="rounded border p-2.5">
              <p className="text-muted-foreground">Late Fee &amp; Payout Status</p>
              <p className="font-semibold">
                Fee: {formatNaira(detail.obligation.lateFeeApplied)}
              </p>
              <p className="text-muted-foreground">
                {detail.obligation.alreadyCollectedPayout
                  ? 'Already collected payout'
                  : 'Has not collected payout'}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-primary" />
              Scheduled Due Dates &amp; Group Admin Actions
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded border p-2">
                <p className="text-muted-foreground">Contribution Deadline</p>
                <p className="font-medium">
                  {detail.schedule.contributionDeadline || '—'}
                  {detail.schedule.roundNumber ? ` (Round ${detail.schedule.roundNumber})` : ''}
                </p>
              </div>
              <div className="rounded border p-2">
                <p className="text-muted-foreground">Grace / Extended Deadline</p>
                <p className="font-medium">
                  {detail.schedule.extendedDeadline || detail.schedule.graceDeadline || '—'}
                </p>
              </div>
            </div>
            <div className="rounded border p-2.5 space-y-1">
              <p className="font-semibold">Group Administrator Actions</p>
              <p>{detail.groupAdminActions.adminSummary}</p>
              {detail.groupAdminActions.recordedByAdminName && (
                <p className="text-muted-foreground">
                  Admin: {detail.groupAdminActions.recordedByAdminName}
                </p>
              )}
              {detail.groupAdminActions.defaultNotes && (
                <p className="text-muted-foreground italic">
                  &ldquo;{detail.groupAdminActions.defaultNotes}&rdquo;
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 3. Payment History & 4. Payout History */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Member Payment History in Group ({detail.paymentHistory.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Amount</TableHead>
                  <TableHead>Reference</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Date</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {detail.paymentHistory.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="text-xs font-semibold">{formatNaira(p.amount)}</TableCell>
                    <TableCell className="text-xs font-mono">{p.reference || p.method || '—'}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-[10px]">{p.status}</Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatAdminDate(p.createdAt)}
                    </TableCell>
                  </TableRow>
                ))}
                {detail.paymentHistory.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center py-6 text-xs text-muted-foreground">
                      No payment claims recorded for this member in this group.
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
              Member Payout History in Group ({detail.payoutHistory.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Amount</TableHead>
                  <TableHead>Reference</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Date</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {detail.payoutHistory.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="text-xs font-semibold">{formatNaira(p.amount)}</TableCell>
                    <TableCell className="text-xs font-mono">{p.reference || '—'}</TableCell>
                    <TableCell>
                      <Badge variant="default" className="text-[10px]">{p.status}</Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatAdminDate(p.paidAt)}
                    </TableCell>
                  </TableRow>
                ))}
                {detail.payoutHistory.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center py-6 text-xs text-muted-foreground">
                      No payouts recorded for this member in this group.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      {/* 5. Member Explanations & 6. Previous Resolutions */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-primary" />
              Member Explanations &amp; Information Requests ({detail.memberExplanations.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {detail.memberExplanations.length > 0 ? (
              detail.memberExplanations.map((ex) => (
                <div key={ex.id} className="rounded border p-2.5 space-y-1">
                  <div className="flex justify-between gap-2">
                    <Badge variant="outline" className="text-[10px]">{ex.source}</Badge>
                    <span className="text-[10px] text-muted-foreground">
                      {formatAdminDateTime(ex.createdAt)}
                    </span>
                  </div>
                  <p>{ex.text}</p>
                </div>
              ))
            ) : (
              <p className="text-muted-foreground">No member explanations recorded yet.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-primary" />
              Previous Group Resolutions ({detail.previousResolutions.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {detail.previousResolutions.length > 0 ? (
              detail.previousResolutions.map((res) => (
                <div key={res.id} className="rounded border p-2.5 space-y-1">
                  <div className="flex justify-between gap-2">
                    <span className="font-semibold">
                      {res.resolutionType} — {formatNaira(res.amountResolved)}
                    </span>
                    <span className="text-muted-foreground">{res.resolutionDate}</span>
                  </div>
                  {res.notes && <p className="text-muted-foreground">{res.notes}</p>}
                </div>
              ))
            ) : (
              <p className="text-muted-foreground">No prior resolution rows recorded in group ledger.</p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Controlled Dispute Workflow Actions & Timeline */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-primary" />
              Dispute &amp; Default Actions
            </CardTitle>
            <CardDescription className="text-xs">
              Every action is recorded for transparency without rewriting private contribution amounts or making SabiSpend guarantor.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmitWorkflow} className="space-y-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Action</Label>
                <Select
                  value={actionType}
                  onValueChange={(v) => setActionType(v as typeof actionType)}
                  disabled={!canOperate}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="open_investigation">Open investigation</SelectItem>
                    <SelectItem value="request_info">Request additional information</SelectItem>
                    <SelectItem value="member_explanation">Record member explanation</SelectItem>
                    <SelectItem value="escalate">Escalate the issue</SelectItem>
                    <SelectItem value="documented_resolution_partial">
                      Record documented resolution (Partially Resolved)
                    </SelectItem>
                    <SelectItem value="documented_resolution_full">
                      Record documented resolution (Resolved)
                    </SelectItem>
                    <SelectItem value="restrict_operations">
                      Restrict specific platform operations
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {actionType === 'restrict_operations' && (
                <div className="rounded-lg border p-3 space-y-2 text-xs">
                  <p className="font-semibold">Targeted Platform Restrictions</p>
                  {RESTRICT_OPS.map((op) => {
                    const checked = restrictedOps.includes(op.id);
                    return (
                      <label key={op.id} className="flex items-center gap-2">
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(val) => {
                            if (val) {
                              setRestrictedOps((prev) => Array.from(new Set([...prev, op.id])));
                            } else {
                              setRestrictedOps((prev) => prev.filter((item) => item !== op.id));
                            }
                          }}
                        />
                        {op.label}
                      </label>
                    );
                  })}
                  <label className="flex items-center gap-2 pt-1 border-t">
                    <Checkbox
                      checked={restrictMember}
                      onCheckedChange={(val) => setRestrictMember(Boolean(val))}
                    />
                    Also mark member account status as Restricted
                  </label>
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="dsp-wf-notes" className="text-xs">
                  Documentation / Audit Notes (Required)
                </Label>
                <Textarea
                  id="dsp-wf-notes"
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Record evidence reviewed, outreach details, or agreed resolution terms..."
                  disabled={!canOperate}
                  required
                />
              </div>

              <Button type="submit" size="sm" disabled={!canOperate || busy}>
                {busy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                Execute Action
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Control Centre Dispute Log ({detail.timelineEntries.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {!detail.timelineTableReady && (
              <div className="rounded border border-amber-500/40 bg-amber-50/40 p-2.5">
                Run <code>supabase/migrations/20261208_platform_control_centre.sql</code> to persist dispute timeline entries.
              </div>
            )}
            {detail.timelineEntries.length > 0 ? (
              detail.timelineEntries.map((entry) => (
                <div key={entry.id} className="rounded border p-2.5 space-y-1">
                  <div className="flex justify-between gap-2">
                    <Badge variant="outline" className="text-[10px]">
                      {entry.entryType.replace(/_/g, ' ')}
                    </Badge>
                    <span className="text-[10px] text-muted-foreground">
                      {formatAdminDateTime(entry.createdAt)}
                    </span>
                  </div>
                  <p>{entry.notes}</p>
                  <p className="text-[10px] text-muted-foreground">
                    By {entry.actorEmail} ({entry.actorRole})
                  </p>
                </div>
              ))
            ) : (
              <p className="text-muted-foreground">No Control Centre actions recorded on this dispute yet.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
