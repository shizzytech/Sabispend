'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import type { FinancialInvestigationDetail } from '@/lib/platform-admin/financial-ops';
import type { PlatformAdminRole } from '@/lib/platform-admin/auth';
import { formatAdminDateTime } from '@/lib/platform-admin/format';
import {
  createFinancialInvestigationAction,
  requestFinancialAdjustmentAction,
  reviewFinancialAdjustmentAction,
} from '@/app/platform-admin/actions';
import { ArrowLeft, Headphones, Landmark, Loader2, Lock, ShieldCheck } from 'lucide-react';

interface FinancialInvestigationViewProps {
  detail: FinancialInvestigationDetail;
  adminRole: PlatformAdminRole;
}

function formatNaira(amount: number) {
  return `₦${Math.round(amount).toLocaleString()}`;
}

export function FinancialInvestigationView({
  detail,
  adminRole,
}: FinancialInvestigationViewProps) {
  const router = useRouter();
  const { toast } = useToast();
  const canInvestigate =
    adminRole === 'super_admin' || adminRole === 'support' || adminRole === 'finance_ops';
  const canApproveAdjustment = adminRole === 'super_admin' || adminRole === 'finance_ops';

  // Investigation Ticket State
  const [ticketSubject, setTicketSubject] = React.useState(
    `Contribution discrepancy check — ${detail.member.displayName} (${detail.roundOrPeriod.label})`
  );
  const [ticketNotes, setTicketNotes] = React.useState('');
  const [markResolved, setMarkResolved] = React.useState(false);
  const [ticketBusy, setTicketBusy] = React.useState(false);

  // Controlled Adjustment Request State
  const [adjType, setAdjType] = React.useState<
    'correction' | 'reversal' | 'dispute_hold' | 'reconciliation_note'
  >('reconciliation_note');
  const [adjAmount, setAdjAmount] = React.useState('0');
  const [adjReason, setAdjReason] = React.useState('');
  const [adjBusy, setAdjBusy] = React.useState(false);

  const handleOpenInvestigation = async (e: React.FormEvent) => {
    e.preventDefault();
    setTicketBusy(true);
    const res = await createFinancialInvestigationAction({
      source: detail.source,
      contributionId: detail.contributionId,
      userId: detail.member.id,
      groupId: detail.group.id,
      subject: ticketSubject,
      notes: ticketNotes,
      markResolved,
    });
    setTicketBusy(false);

    if (res?.error) {
      toast({ variant: 'destructive', title: 'Could not log investigation', description: res.error });
      return;
    }

    toast({ title: `Investigation ${res.ticketNumber} recorded` });
    setTicketNotes('');
    router.refresh();
  };

  const handleRequestAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdjBusy(true);
    const res = await requestFinancialAdjustmentAction({
      source: detail.source,
      targetId: detail.contributionId,
      userId: detail.member.id,
      groupId: detail.group.id,
      adjustmentType: adjType,
      amountDelta: Number(adjAmount || 0),
      reason: adjReason,
    });
    setAdjBusy(false);

    if (res?.error) {
      toast({ variant: 'destructive', title: 'Could not submit adjustment', description: res.error });
      return;
    }

    toast({
      title: 'Controlled adjustment logged',
      description: 'Original contribution record remains untouched; pending authorized approval.',
    });
    setAdjReason('');
    setAdjAmount('0');
    router.refresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button asChild variant="link" className="p-0 h-auto text-muted-foreground">
          <Link href="/platform-admin?section=contributions">
            <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
            Back to Financial Operations Centre
          </Link>
        </Button>
        <Badge variant="outline" className="gap-1">
          <Lock className="h-3 w-3" />
          Original Record Immutable
        </Badge>
      </div>

      {/* Traceability Header */}
      <Card>
        <CardHeader>
          <CardTitle className="font-headline text-2xl flex items-center gap-2">
            <Landmark className="h-5 w-5 text-primary" />
            Contribution Financial Trace ({detail.roundOrPeriod.label})
          </CardTitle>
          <CardDescription className="text-xs font-mono">
            Record ID: {detail.contributionId} • Source: {detail.source} • Status: {detail.status}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <div className="rounded-lg border p-3 space-y-1">
            <p className="text-muted-foreground">Member</p>
            <Link
              href={`/platform-admin/users/${detail.member.id}`}
              className="text-sm font-semibold text-primary hover:underline block"
            >
              {detail.member.displayName}
            </Link>
            <p className="font-mono text-muted-foreground">
              {detail.member.maskedPhone || 'No phone'} • {detail.member.accountType}
            </p>
          </div>

          <div className="rounded-lg border p-3 space-y-1">
            <p className="text-muted-foreground">Group &amp; Cycle</p>
            <Link
              href={`/platform-admin/groups/${detail.group.id}`}
              className="text-sm font-semibold text-primary hover:underline block"
            >
              {detail.group.name}
            </Link>
            <p className="text-muted-foreground">
              {detail.cycleOrPlan.frequency} • {detail.roundOrPeriod.label}
            </p>
          </div>

          <div className="rounded-lg border p-3 space-y-1">
            <p className="text-muted-foreground">Responsible Group Admin</p>
            <Link
              href={`/platform-admin/users/${detail.responsibleAdmin.id}`}
              className="text-sm font-semibold text-primary hover:underline block"
            >
              {detail.responsibleAdmin.displayName}
            </Link>
            <p className="font-mono text-muted-foreground">
              {detail.responsibleAdmin.maskedPhone || 'No phone'}
            </p>
          </div>

          <div className="rounded-lg border p-3 space-y-1">
            <p className="text-muted-foreground">Amounts Breakdown</p>
            <p className="font-semibold text-sm">
              Confirmed: {formatNaira(detail.amounts.confirmed)} / {formatNaira(detail.amounts.expected)}
            </p>
            <p className="text-muted-foreground">
              Submitted: {formatNaira(detail.amounts.submitted)} • Due:{' '}
              {formatNaira(detail.amounts.outstanding)}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Payment Claims / Underlying Submission Evidence */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Underlying Payment Claims &amp; Verification Records ({detail.paymentClaims.length})
          </CardTitle>
          <CardDescription>
            Inspect submission timestamps, references, verification pending state, and any rejection reason.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Submitted</TableHead>
                <TableHead>Amount</TableHead>
                <TableHead>Method / Date</TableHead>
                <TableHead>Reference</TableHead>
                <TableHead>Verification Status</TableHead>
                <TableHead>Verified By / Notes</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {detail.paymentClaims.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="text-xs text-muted-foreground">
                    {formatAdminDateTime(c.createdAt)}
                  </TableCell>
                  <TableCell className="text-xs font-semibold">{formatNaira(c.amount)}</TableCell>
                  <TableCell className="text-xs">
                    {c.paymentMethod || '—'} • {c.paymentDate || '—'}
                  </TableCell>
                  <TableCell className="font-mono text-xs">{c.reference || '—'}</TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        c.status === 'confirmed' || c.status === 'verified'
                          ? 'default'
                          : c.status === 'rejected'
                          ? 'destructive'
                          : 'outline'
                      }
                    >
                      {c.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {c.rejectionReason || c.verifierName || 'Awaiting group admin confirmation'}
                  </TableCell>
                </TableRow>
              ))}
              {detail.paymentClaims.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-6 text-xs text-muted-foreground">
                    No payment claim submissions have been logged for this contribution yet.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Investigation Ticket & Resolution */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Headphones className="h-4 w-4 text-primary" />
              Open Investigation / Record Resolution
            </CardTitle>
            <CardDescription>
              Track member complaints (e.g., &ldquo;I paid last week, still showing unpaid&rdquo;) and document resolution.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleOpenInvestigation} className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="fin-ticket-subject">Investigation Subject</Label>
                <Input
                  id="fin-ticket-subject"
                  value={ticketSubject}
                  onChange={(e) => setTicketSubject(e.target.value)}
                  disabled={!canInvestigate}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="fin-ticket-notes">Findings / Resolution Notes</Label>
                <Textarea
                  id="fin-ticket-notes"
                  rows={3}
                  value={ticketNotes}
                  onChange={(e) => setTicketNotes(e.target.value)}
                  placeholder="Document transfer reference verification, group admin contact outcome, and resolution..."
                  disabled={!canInvestigate}
                  required
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={markResolved}
                    onChange={(e) => setMarkResolved(e.target.checked)}
                    disabled={!canInvestigate}
                  />
                  Mark investigation resolved immediately
                </label>
                <Button type="submit" size="sm" disabled={!canInvestigate || ticketBusy}>
                  {ticketBusy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                  Save Investigation
                </Button>
              </div>
            </form>

            {detail.supportTickets.length > 0 && (
              <div className="border-t pt-3 space-y-2">
                <p className="text-xs font-semibold">Recent Cases for This Member</p>
                <ul className="space-y-1.5 text-xs">
                  {detail.supportTickets.slice(0, 5).map((t) => (
                    <li key={t.id} className="flex justify-between gap-2 rounded border p-2">
                      <span className="truncate">
                        <strong className="font-mono">{t.ticketNumber}</strong>: {t.subject}
                      </span>
                      <Badge variant="outline" className="text-[10px]">{t.status}</Badge>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Controlled Adjustment Request (Non-Destructive Ledger) */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-primary" />
              Controlled Adjustment Mechanism
            </CardTitle>
            <CardDescription>
              Create an adjustment, reversal, dispute hold, or reconciliation note without mutating the original contribution record.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleRequestAdjustment} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <Label>Adjustment Type</Label>
                  <Select
                    value={adjType}
                    onValueChange={(v) => setAdjType(v as typeof adjType)}
                    disabled={!canInvestigate}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="reconciliation_note">Reconciliation Note</SelectItem>
                      <SelectItem value="correction">Correction Entry</SelectItem>
                      <SelectItem value="reversal">Reversal Entry</SelectItem>
                      <SelectItem value="dispute_hold">Dispute Hold</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="adj-amount">Amount Delta (₦)</Label>
                  <Input
                    id="adj-amount"
                    type="number"
                    value={adjAmount}
                    onChange={(e) => setAdjAmount(e.target.value)}
                    disabled={!canInvestigate}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="adj-reason">Documented Justification (Required)</Label>
                <Textarea
                  id="adj-reason"
                  rows={3}
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  placeholder="Why this correction/reversal/note is needed (original record stays preserved)..."
                  disabled={!canInvestigate}
                  required
                />
              </div>
              <Button type="submit" size="sm" variant="outline" disabled={!canInvestigate || adjBusy}>
                {adjBusy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                Submit Adjustment Request
              </Button>
            </form>

            {detail.adjustments.length > 0 && (
              <div className="border-t pt-3 space-y-2">
                <p className="text-xs font-semibold">Adjustment History</p>
                <ul className="space-y-2 text-xs">
                  {detail.adjustments.map((adj) => (
                    <li key={adj.id} className="rounded border p-2.5 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold capitalize">
                          {adj.adjustmentType} ({adj.amountDelta >= 0 ? '+' : ''}
                          {formatNaira(adj.amountDelta)})
                        </span>
                        <Badge variant={adj.status === 'approved' ? 'default' : 'outline'}>
                          {adj.status}
                        </Badge>
                      </div>
                      <p className="text-muted-foreground">{adj.reason}</p>
                      <p className="text-[10px] text-muted-foreground">
                        Requested by {adj.requestedByEmail} •{' '}
                        {formatAdminDateTime(adj.createdAt)}
                      </p>
                      {adj.status === 'pending_approval' && canApproveAdjustment && (
                        <div className="flex gap-2 pt-1">
                          <Button
                            type="button"
                            size="sm"
                            className="h-7 text-xs"
                            onClick={async () => {
                              const res = await reviewFinancialAdjustmentAction({
                                adjustmentId: adj.id,
                                decision: 'approved',
                                notes: 'Approved during financial investigation',
                                source: detail.source,
                                targetId: detail.contributionId,
                              });
                              if (res?.error) {
                                toast({ variant: 'destructive', title: 'Error', description: res.error });
                              } else {
                                toast({ title: 'Adjustment approved' });
                                router.refresh();
                              }
                            }}
                          >
                            Approve
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            className="h-7 text-xs"
                            onClick={async () => {
                              const res = await reviewFinancialAdjustmentAction({
                                adjustmentId: adj.id,
                                decision: 'rejected',
                                notes: 'Rejected during financial investigation',
                                source: detail.source,
                                targetId: detail.contributionId,
                              });
                              if (res?.error) {
                                toast({ variant: 'destructive', title: 'Error', description: res.error });
                              } else {
                                toast({ title: 'Adjustment rejected' });
                                router.refresh();
                              }
                            }}
                          >
                            Reject
                          </Button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

