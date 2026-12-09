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
import type { IdentityRecoveryInvestigationDetail } from '@/lib/platform-admin/identity-recovery';
import type { PlatformAdminRole } from '@/lib/platform-admin/auth';
import { formatAdminDateTime } from '@/lib/platform-admin/format';
import {
  createIdentityReconciliationAction,
  initiateRecoveryAssistanceAdminAction,
  reviewIdentityReconciliationAction,
} from '@/app/platform-admin/actions';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Loader2,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';

interface IdentityInvestigationViewProps {
  detail: IdentityRecoveryInvestigationDetail;
  adminRole: PlatformAdminRole;
}

function formatNaira(amount: number) {
  return `₦${Math.round(amount).toLocaleString()}`;
}

export function IdentityInvestigationView({
  detail,
  adminRole,
}: IdentityInvestigationViewProps) {
  const router = useRouter();
  const { toast } = useToast();
  const canOperate =
    adminRole === 'super_admin' || adminRole === 'support' || adminRole === 'finance_ops';
  const canApproveLinking = adminRole === 'super_admin';

  const [caseType, setCaseType] = React.useState<
    'recovery_assistance' | 'duplicate_investigation' | 'controlled_linking' | 'ownership_escalation'
  >(detail.comparisonAccounts.length > 1 ? 'duplicate_investigation' : 'recovery_assistance');
  const [ownershipConfirmed, setOwnershipConfirmed] = React.useState(false);
  const [obligationsReviewed, setObligationsReviewed] = React.useState(false);
  const [payoutsChecked, setPayoutsChecked] = React.useState(false);
  const [reason, setReason] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const secondaryIds = detail.comparisonAccounts
    .slice(1)
    .map((acc) => acc.userId);

  const handleSubmitReconciliation = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const res = await createIdentityReconciliationAction({
      primaryUserId: detail.primaryUser.userId,
      secondaryUserIds: secondaryIds,
      caseType,
      checklist: {
        ownershipConfirmed,
        obligationsReviewed,
        payoutsChecked,
      },
      reason,
    });
    setBusy(false);

    if (res?.error) {
      toast({ variant: 'destructive', title: 'Action blocked', description: res.error });
      return;
    }

    toast({
      title: `Reconciliation case ${res.caseNumber} logged`,
      description:
        caseType === 'controlled_linking'
          ? 'Submitted for Super Admin approval with permanent audit trail.'
          : undefined,
    });
    setReason('');
    router.refresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button asChild variant="link" className="p-0 h-auto text-muted-foreground">
          <Link href="/platform-admin?section=recovery">
            <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
            Back to Identity &amp; Recovery Management
          </Link>
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link href={`/platform-admin/users/${detail.primaryUser.userId}`}>
            Open Full Member Profile
          </Link>
        </Button>
      </div>

      {/* Diagnostic Assessment Banner */}
      <Card
        className={
          detail.diagnosis.classification === 'duplicate_split' ||
          detail.diagnosis.classification === 'credential_locked'
            ? 'border-amber-500/40 bg-amber-50/40 dark:bg-amber-950/20'
            : detail.diagnosis.classification === 'authentication_issue'
            ? 'border-primary/40 bg-primary/5'
            : 'border-emerald-500/30 bg-emerald-50/30 dark:bg-emerald-950/10'
        }
      >
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            {detail.diagnosis.classification === 'healthy' ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            ) : detail.diagnosis.classification === 'authentication_issue' ? (
              <KeyRound className="h-5 w-5 text-primary" />
            ) : (
              <AlertTriangle className="h-5 w-5 text-amber-600" />
            )}
            <CardTitle className="text-lg">{detail.diagnosis.headline}</CardTitle>
          </div>
          <CardDescription className="text-sm text-foreground/85 pt-1">
            {detail.diagnosis.explanation}
          </CardDescription>
        </CardHeader>
        <CardContent className="text-xs text-muted-foreground border-t pt-3">
          <strong>Recommended Procedure:</strong> {detail.diagnosis.recommendedProcedure}
        </CardContent>
      </Card>

      {/* Side-by-Side Duplicate Account Comparison */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-headline text-xl font-bold flex items-center gap-2">
              {detail.comparisonAccounts.length > 1 && (
                <AlertTriangle className="h-5 w-5 text-amber-600" />
              )}
              {detail.comparisonAccounts.length > 1
                ? `Possible Duplicate Identity Comparison (${detail.comparisonAccounts.length} Accounts)`
                : 'Account Identity, Groups & Financial Footprint'}
            </h2>
            <p className="text-xs text-muted-foreground">
              Compare group memberships, recorded transactions, obligations, and payouts across candidate records. Blind one-click account merging is prohibited.
            </p>
          </div>
          <Badge variant="outline" className="gap-1">
            <Lock className="h-3 w-3" />
            Approval Required for Linking
          </Badge>
        </div>

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {detail.comparisonAccounts.map((acc, index) => (
            <Card
              key={acc.userId}
              className={index === 0 ? 'border-primary/40' : 'border-amber-500/40'}
            >
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <Badge variant={index === 0 ? 'default' : 'outline'}>
                    {index === 0 ? 'Primary Profile' : `Duplicate Candidate #${index}`}
                  </Badge>
                  <Badge variant={acc.accountType === 'Registered' ? 'default' : 'secondary'}>
                    {acc.accountType}
                  </Badge>
                </div>
                <CardTitle className="text-base pt-2">{acc.displayName}</CardTitle>
                <CardDescription className="text-xs font-mono">
                  {acc.maskedPhone || 'No phone'} • {acc.userId.slice(0, 8)}...
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded bg-muted/40 p-2">
                    <p className="text-muted-foreground">Status</p>
                    <p className="font-semibold capitalize">{acc.accountStatus}</p>
                  </div>
                  <div className="rounded bg-muted/40 p-2">
                    <p className="text-muted-foreground">Sessions / Key</p>
                    <p className="font-semibold">
                      {acc.activeSessionsCount} sess • {acc.hasActiveRecoveryKey ? 'Key' : 'No Key'}
                    </p>
                  </div>
                  <div className="rounded bg-muted/40 p-2">
                    <p className="text-muted-foreground">Confirmed Paid</p>
                    <p className="font-semibold text-emerald-700 dark:text-emerald-300">
                      {formatNaira(acc.confirmedContributionsTotal)}
                    </p>
                  </div>
                  <div className="rounded bg-muted/40 p-2">
                    <p className="text-muted-foreground">Obligations Owed</p>
                    <p className="font-semibold text-amber-700 dark:text-amber-300">
                      {formatNaira(acc.outstandingObligationsTotal)}
                    </p>
                  </div>
                  <div className="rounded bg-muted/40 p-2">
                    <p className="text-muted-foreground">Payouts Received</p>
                    <p className="font-semibold">{formatNaira(acc.payoutsReceivedTotal)}</p>
                  </div>
                  <div className="rounded bg-muted/40 p-2">
                    <p className="text-muted-foreground">Transactions / Defaults</p>
                    <p className="font-semibold">
                      {acc.transactionsCount} tx • {acc.openDefaultsCount} default(s)
                    </p>
                  </div>
                </div>

                <div className="border-t pt-2.5 space-y-1">
                  <p className="font-semibold">Joined Groups ({acc.groups.length})</p>
                  {acc.groups.length > 0 ? (
                    <ul className="space-y-1">
                      {acc.groups.map((g) => (
                        <li key={g.groupId} className="flex justify-between gap-2">
                          <Link
                            href={`/platform-admin/groups/${g.groupId}`}
                            className="text-primary hover:underline truncate"
                          >
                            {g.name}
                          </Link>
                          <span className="text-muted-foreground">{g.role}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-muted-foreground">No group memberships</p>
                  )}
                </div>

                <Button asChild size="sm" variant="outline" className="w-full h-8 text-xs">
                  <Link href={`/platform-admin/users/${acc.userId}`}>Open Member Profile</Link>
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>

      {/* Controlled Recovery & Reconciliation Workflow */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-primary" />
              Controlled Recovery &amp; Linking Reconciliation
            </CardTitle>
            <CardDescription className="text-xs">
              Requires explicit ownership verification, financial obligation audit, and payout check before requesting controlled account linking.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {!detail.reconciliationTableReady && (
              <div className="rounded border border-amber-500/40 bg-amber-50/40 p-3 text-xs">
                Run <code>supabase/migrations/20261208_platform_control_centre.sql</code> to persist reconciliation cases in <code>identity_reconciliation_cases</code>.
              </div>
            )}

            <form onSubmit={handleSubmitReconciliation} className="space-y-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Procedure</Label>
                <Select
                  value={caseType}
                  onValueChange={(v) => setCaseType(v as typeof caseType)}
                  disabled={!canOperate}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="recovery_assistance">
                      Initiate Recovery Assistance
                    </SelectItem>
                    <SelectItem value="duplicate_investigation">
                      Investigate Ownership &amp; Duplicate Records
                    </SelectItem>
                    <SelectItem value="controlled_linking">
                      Start Controlled Account Linking (Requires Approval)
                    </SelectItem>
                    <SelectItem value="ownership_escalation">
                      Escalate for Manual Review
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="rounded-lg border p-3 space-y-2">
                <p className="text-xs font-semibold">Reconciliation Verification Checklist</p>
                <label className="flex items-center gap-2 text-xs">
                  <Checkbox
                    checked={ownershipConfirmed}
                    onCheckedChange={(v) => setOwnershipConfirmed(Boolean(v))}
                    disabled={!canOperate}
                  />
                  Member ownership verified out-of-band / via trusted evidence
                </label>
                <label className="flex items-center gap-2 text-xs">
                  <Checkbox
                    checked={obligationsReviewed}
                    onCheckedChange={(v) => setObligationsReviewed(Boolean(v))}
                    disabled={!canOperate}
                  />
                  Financial obligations, unpaid shares, and defaults reviewed
                </label>
                <label className="flex items-center gap-2 text-xs">
                  <Checkbox
                    checked={payoutsChecked}
                    onCheckedChange={(v) => setPayoutsChecked(Boolean(v))}
                    disabled={!canOperate}
                  />
                  Payout history and slot collection status audited
                </label>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="rec-reason" className="text-xs">
                  Audit Justification &amp; Evidence Notes (Required)
                </Label>
                <Textarea
                  id="rec-reason"
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Document verification evidence, secondary account behavior, and expected reconciliation plan..."
                  disabled={!canOperate}
                  required
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <Button type="submit" size="sm" disabled={!canOperate || busy}>
                  {busy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                  Submit Reconciliation Record
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!canOperate}
                  onClick={async () => {
                    const res = await initiateRecoveryAssistanceAdminAction({
                      userId: detail.primaryUser.userId,
                      mode: 'send_instructions',
                      reason:
                        reason.trim() ||
                        'Sent controlled guest recovery guidance from Identity Investigation view',
                    });
                    if (res?.error) {
                      toast({ variant: 'destructive', title: 'Error', description: res.error });
                    } else {
                      toast({ title: 'Guided recovery instructions logged', description: res.note });
                      router.refresh();
                    }
                  }}
                >
                  Log Guided Recovery Instructions
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Existing Reconciliation Cases & Approval Trail */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-primary" />
              Reconciliation Audit Trail ({detail.reconciliationCases.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {detail.reconciliationCases.length > 0 ? (
              detail.reconciliationCases.map((rc) => (
                <div key={rc.id} className="rounded-lg border p-3 text-xs space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-semibold">{rc.caseNumber}</span>
                    <div className="flex gap-1.5">
                      <Badge variant="outline">{rc.caseType}</Badge>
                      <Badge
                        variant={
                          rc.status === 'approved' || rc.status === 'resolved'
                            ? 'default'
                            : rc.status === 'rejected'
                            ? 'destructive'
                            : 'secondary'
                        }
                      >
                        {rc.status}
                      </Badge>
                    </div>
                  </div>
                  <p>{rc.reason}</p>
                  <p className="text-[10px] text-muted-foreground">
                    Requested by {rc.requestedByEmail} • {formatAdminDateTime(rc.createdAt)}
                  </p>
                  {rc.approvedByEmail && (
                    <p className="text-[10px] text-emerald-700 dark:text-emerald-300">
                      Reviewed by {rc.approvedByEmail}: {rc.approvalNotes}
                    </p>
                  )}
                  {rc.status === 'pending_approval' && canApproveLinking && (
                    <div className="flex gap-2 pt-1">
                      <Button
                        size="sm"
                        className="h-7 text-xs"
                        onClick={async () => {
                          const res = await reviewIdentityReconciliationAction({
                            caseId: rc.id,
                            decision: 'approved',
                            approvalNotes: 'Approved by Super Admin after reconciliation audit',
                            primaryUserId: detail.primaryUser.userId,
                          });
                          if (res?.error) {
                            toast({ variant: 'destructive', title: 'Error', description: res.error });
                          } else {
                            toast({ title: `${rc.caseNumber} approved` });
                            router.refresh();
                          }
                        }}
                      >
                        Approve Linking
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        className="h-7 text-xs"
                        onClick={async () => {
                          const res = await reviewIdentityReconciliationAction({
                            caseId: rc.id,
                            decision: 'rejected',
                            approvalNotes: 'Rejected — requires additional ownership verification',
                            primaryUserId: detail.primaryUser.userId,
                          });
                          if (res?.error) {
                            toast({ variant: 'destructive', title: 'Error', description: res.error });
                          } else {
                            toast({ title: `${rc.caseNumber} rejected` });
                            router.refresh();
                          }
                        }}
                      >
                        Reject
                      </Button>
                    </div>
                  )}
                </div>
              ))
            ) : (
              <p className="text-xs text-muted-foreground">No reconciliation cases opened for this profile yet.</p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Credential & Security Event Table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Recovery Credentials, OTP Challenges &amp; Security Events
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 lg:grid-cols-2 p-4 pt-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Key Prefix</TableHead>
                <TableHead>Failures</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {detail.recoveryCredentials.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="font-mono text-xs">{c.tokenPrefix}...</TableCell>
                  <TableCell>{c.failedAttempts}</TableCell>
                  <TableCell>
                    <Badge variant={c.revokedAt ? 'secondary' : 'default'}>
                      {c.revokedAt ? 'Revoked' : 'Active'}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
              {detail.recoveryCredentials.length === 0 && (
                <TableRow>
                  <TableCell colSpan={3} className="text-center text-xs text-muted-foreground py-4">
                    No recovery credentials generated.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Security Event</TableHead>
                <TableHead>Timestamp</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {detail.securityEvents.slice(0, 8).map((ev) => (
                <TableRow key={ev.id}>
                  <TableCell className="font-mono text-xs">{ev.eventType}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {formatAdminDateTime(ev.createdAt)}
                  </TableCell>
                </TableRow>
              ))}
              {detail.securityEvents.length === 0 && (
                <TableRow>
                  <TableCell colSpan={2} className="text-center text-xs text-muted-foreground py-4">
                    No security events logged.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
