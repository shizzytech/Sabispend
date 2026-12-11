'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import {
  manageGroupGovernanceAction,
  revokeAllGuestSessionsAdminAction,
  revokePlatformInviteAction,
  updateMemberModerationProfileAction,
} from '@/app/platform-admin/actions';
import type { PlatformAdminRole } from '@/lib/platform-admin/auth';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';

export interface SafeActionImpactConfig {
  title: string;
  explanation: string;
  affectedFunctionality: string[];
  requiredRoles: PlatformAdminRole[];
  presetReasons: string[];
}

export const SAFE_ACTION_SPECS: Record<
  | 'suspend_group'
  | 'archive_group'
  | 'restrict_member'
  | 'revoke_invite'
  | 'revoke_member_sessions',
  SafeActionImpactConfig
> = {
  suspend_group: {
    title: 'Suspend Group Activity',
    explanation:
      'Immediately pauses operational activity in this group while keeping all historical contribution and payout ledgers immutable.',
    affectedFunctionality: [
      'New member contributions and payment claims are paused',
      'New invitation links for this group are blocked',
      'Group status switches to "suspended" across Control Centre and member views',
      'Existing ledger history and member balances remain untouched',
    ],
    requiredRoles: ['super_admin', 'platform_admin', 'finance_ops', 'support'],
    presetReasons: [
      'Pending financial dispute investigation',
      'Suspected coordinated fraudulent activity',
      'Inactive or compromised group administrator',
      'Compliance hold requested by members',
    ],
  },
  archive_group: {
    title: 'Archive Group',
    explanation:
      'Moves the group out of active member dashboards into read-only archived status.',
    affectedFunctionality: [
      'Hidden from active member dashboard views',
      'No new cycles, splits, or invitations can be started',
      'Group can be restored later via Control Centre Governance',
    ],
    requiredRoles: ['super_admin', 'platform_admin', 'support'],
    presetReasons: [
      'Contribution cycle completed cleanly',
      'Duplicate or test group cleanup',
      'Requested by group owner after settlement',
    ],
  },
  restrict_member: {
    title: 'Restrict Member Account',
    explanation:
      'Applies an operational restriction on a member profile without deleting financial records or group memberships.',
    affectedFunctionality: [
      'Flags member account as "restricted" in directory and support views',
      'Records restriction justification in member support & audit timeline',
      'Member retains read access to existing records unless suspended',
    ],
    requiredRoles: ['super_admin', 'platform_admin', 'support'],
    presetReasons: [
      'Pending identity / duplicate account verification',
      'Unresolved payment dispute or default inquiry',
      'Suspicious recovery attempts reported by member',
    ],
  },
  revoke_invite: {
    title: 'Revoke Group Invitation',
    explanation:
      'Immediately invalidates an active invitation token so no additional users can join through that link.',
    affectedFunctionality: [
      'Visitors opening /i/[token] see an inactive/revoked notice',
      'Existing group members who already joined are unaffected',
      'A replacement token can be issued later if needed',
    ],
    requiredRoles: ['super_admin', 'platform_admin', 'support'],
    presetReasons: [
      'Link leaked or shared outside intended group',
      'Wrong recipient phone number attached',
      'Replacing expired/stale invitation cleanly',
    ],
  },
  revoke_member_sessions: {
    title: 'Terminate All Guest Device Sessions',
    explanation:
      'Revokes all active guest browser sessions for a member after a lost phone or suspected unauthorized device access.',
    affectedFunctionality: [
      'All browsers holding guest cookies for this user lose access immediately',
      'Member must re-authenticate using their Guest Recovery Credential or Auth link',
      'Saved recovery credentials remain active unless separately revoked',
    ],
    requiredRoles: ['super_admin', 'platform_admin', 'support'],
    presetReasons: [
      'Member reported lost or stolen phone',
      'Unauthorized device access reported',
      'Security precaution during account recovery assistance',
    ],
  },
};

interface SafeSensitiveActionModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  adminRole: PlatformAdminRole;
  spec: SafeActionImpactConfig;
  targetLabel: string;
  onExecute: (fullReason: string) => Promise<{ error?: string; summary?: string }>;
}

/**
 * Reusable 6-step Safe Action modal enforcing:
 * 1) Explanation & Affected Functionality
 * 2) Reason Preset + Custom Justification
 * 3) Permission Check
 * 4) Explicit Confirmation Screen
 * 5) Server Audit Execution
 * 6) Clear Result Summary
 */
export function SafeSensitiveActionModal({
  open,
  onOpenChange,
  adminRole,
  spec,
  targetLabel,
  onExecute,
}: SafeSensitiveActionModalProps) {
  const [step, setStep] = React.useState<'compose' | 'confirm' | 'result'>('compose');
  const [presetReason, setPresetReason] = React.useState(spec.presetReasons[0] || '');
  const [customNotes, setCustomNotes] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [resultSummary, setResultSummary] = React.useState<string | null>(null);

  const hasPermission = spec.requiredRoles.includes(adminRole);

  React.useEffect(() => {
    if (open) {
      setStep('compose');
      setPresetReason(spec.presetReasons[0] || '');
      setCustomNotes('');
      setErrorMsg(null);
      setResultSummary(null);
    }
  }, [open, spec]);

  const combinedReason = [presetReason, customNotes.trim()]
    .filter(Boolean)
    .join(' — ');

  async function handleConfirmAndRun() {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await onExecute(combinedReason);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setResultSummary(
        res.summary ||
          `Completed "${spec.title}" on ${targetLabel}. Action recorded in platform_admin_audit_logs.`
      );
      setStep('result');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-amber-600" />
            Safe Action Centre: {spec.title}
          </DialogTitle>
          <DialogDescription>
            Target: <strong className="text-foreground">{targetLabel}</strong>
          </DialogDescription>
        </DialogHeader>

        {/* Step 1 & 3: Explanation + Permission Check */}
        <div className="rounded-lg border p-3 bg-muted/30 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">1. Operational Impact</span>
            <Badge variant={hasPermission ? 'default' : 'destructive'} className="text-[10px]">
              <Lock className="mr-1 h-2.5 w-2.5" />
              {hasPermission
                ? `Role Permitted (${adminRole})`
                : `Restricted: Requires ${spec.requiredRoles.join(' / ')}`}
            </Badge>
          </div>
          <p className="text-muted-foreground">{spec.explanation}</p>
          <ul className="list-disc pl-4 space-y-0.5 text-muted-foreground">
            {spec.affectedFunctionality.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </div>

        {step === 'compose' && (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs">2. Standard Reason</Label>
              <Select value={presetReason} onValueChange={setPresetReason}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {spec.presetReasons.map((r) => (
                    <SelectItem key={r} value={r}>
                      {r}
                    </SelectItem>
                  ))}
                  <SelectItem value="Other operational investigation">
                    Other operational investigation
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Additional Context / Ticket Reference</Label>
              <Textarea
                rows={2}
                value={customNotes}
                onChange={(e) => setCustomNotes(e.target.value)}
                placeholder="Add case details or member verification summary..."
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={!hasPermission || combinedReason.trim().length < 5}
                onClick={() => setStep('confirm')}
              >
                Review &amp; Confirm
                <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        )}

        {step === 'confirm' && (
          <div className="space-y-4">
            <div className="rounded-lg border border-amber-500/40 bg-amber-50/40 dark:bg-amber-950/20 p-3 space-y-1.5 text-xs">
              <p className="font-semibold flex items-center gap-1.5 text-amber-800 dark:text-amber-300">
                <AlertTriangle className="h-4 w-4" />
                4. Final Confirmation Required
              </p>
              <p>
                <strong>Action:</strong> {spec.title}
              </p>
              <p>
                <strong>Target:</strong> {targetLabel}
              </p>
              <p>
                <strong>Audit Reason:</strong> {combinedReason}
              </p>
            </div>

            {errorMsg && (
              <p className="text-xs text-destructive font-medium">{errorMsg}</p>
            )}

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => setStep('compose')}
              >
                Back
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={busy}
                onClick={handleConfirmAndRun}
              >
                {busy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                Execute &amp; Record Audit Log
              </Button>
            </div>
          </div>
        )}

        {step === 'result' && (
          <div className="space-y-4">
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-50/50 dark:bg-emerald-950/20 p-3.5 space-y-1.5 text-xs">
              <p className="font-semibold flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4" />
                5 &amp; 6. Audited &amp; Completed
              </p>
              <p>{resultSummary}</p>
            </div>
            <div className="flex justify-end">
              <Button type="button" size="sm" onClick={() => onOpenChange(false)}>
                Done
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

interface SafeActionCentreCardProps {
  adminRole: PlatformAdminRole;
  groups: Array<{ id: string; name: string }>;
  users: Array<{ id: string; display_name: string | null }>;
  activeInvites: Array<{ id: string; token: string; groupName: string }>;
}

export function SafeActionCentreCard({
  adminRole,
  groups,
  users,
  activeInvites,
}: SafeActionCentreCardProps) {
  const router = useRouter();
  const { toast } = useToast();

  const [selectedAction, setSelectedAction] = React.useState<
    keyof typeof SAFE_ACTION_SPECS
  >('suspend_group');
  const [targetGroupId, setTargetGroupId] = React.useState(groups[0]?.id || '');
  const [targetUserId, setTargetUserId] = React.useState(users[0]?.id || '');
  const [targetInviteId, setTargetInviteId] = React.useState(activeInvites[0]?.id || '');
  const [modalOpen, setModalOpen] = React.useState(false);

  const spec = SAFE_ACTION_SPECS[selectedAction];

  const selectedTargetLabel = React.useMemo(() => {
    if (selectedAction === 'suspend_group' || selectedAction === 'archive_group') {
      return groups.find((g) => g.id === targetGroupId)?.name || 'Select a group';
    }
    if (selectedAction === 'revoke_invite') {
      const inv = activeInvites.find((i) => i.id === targetInviteId);
      return inv ? `${inv.token} (${inv.groupName})` : 'No active invite selected';
    }
    return users.find((u) => u.id === targetUserId)?.display_name || 'Select a member';
  }, [selectedAction, targetGroupId, targetUserId, targetInviteId, groups, users, activeInvites]);

  const canLaunch =
    ((selectedAction === 'suspend_group' || selectedAction === 'archive_group') &&
      Boolean(targetGroupId)) ||
    (selectedAction === 'revoke_invite' && Boolean(targetInviteId)) ||
    ((selectedAction === 'restrict_member' || selectedAction === 'revoke_member_sessions') &&
      Boolean(targetUserId));

  async function executeSelectedAction(reason: string) {
    if (selectedAction === 'suspend_group') {
      const res = await manageGroupGovernanceAction({
        groupId: targetGroupId,
        mode: 'suspend',
        reason,
      });
      if (res?.error) return { error: res.error };
      toast({ title: 'Group suspended safely' });
      router.refresh();
      return { summary: `Group "${selectedTargetLabel}" was suspended and logged to Audit Logs.` };
    }

    if (selectedAction === 'archive_group') {
      const res = await manageGroupGovernanceAction({
        groupId: targetGroupId,
        mode: 'archive',
        reason,
      });
      if (res?.error) return { error: res.error };
      toast({ title: 'Group archived safely' });
      router.refresh();
      return { summary: `Group "${selectedTargetLabel}" moved to archived status and logged.` };
    }

    if (selectedAction === 'restrict_member') {
      const res = await updateMemberModerationProfileAction({
        userId: targetUserId,
        accountStatus: 'restricted',
        reason,
      });
      if (res?.error) return { error: res.error };
      toast({ title: 'Member restricted safely' });
      router.refresh();
      return { summary: `Member "${selectedTargetLabel}" marked restricted and audit-logged.` };
    }

    if (selectedAction === 'revoke_invite') {
      const res = await revokePlatformInviteAction(targetInviteId, reason);
      if (res?.error) return { error: res.error };
      toast({ title: 'Invitation revoked safely' });
      router.refresh();
      return { summary: `Invitation "${selectedTargetLabel}" revoked and audit-logged.` };
    }

    const res = await revokeAllGuestSessionsAdminAction(targetUserId, reason);
    if (res?.error) return { error: res.error };
    toast({ title: 'Guest device sessions terminated' });
    router.refresh();
    return {
      summary: `Terminated all active guest device sessions for "${selectedTargetLabel}" and logged.`,
    };
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-primary" />
          Safe Action Centre
        </CardTitle>
        <CardDescription className="text-xs">
          Standardized sensitive operations pipeline: explanation, required reason, role permission gate, confirmation screen, audit record, and clear result.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
          <div className="space-y-1.5">
            <Label className="text-xs">Sensitive Action</Label>
            <Select
              value={selectedAction}
              onValueChange={(v) => setSelectedAction(v as keyof typeof SAFE_ACTION_SPECS)}
            >
              <SelectTrigger className="h-9 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="suspend_group">Suspend Group Activity</SelectItem>
                <SelectItem value="archive_group">Archive Group</SelectItem>
                <SelectItem value="restrict_member">Restrict Member Account</SelectItem>
                <SelectItem value="revoke_invite">Revoke Invitation Token</SelectItem>
                <SelectItem value="revoke_member_sessions">
                  Terminate Guest Device Sessions
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Target Record</Label>
            {(selectedAction === 'suspend_group' || selectedAction === 'archive_group') && (
              <Select value={targetGroupId} onValueChange={setTargetGroupId}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Choose group..." />
                </SelectTrigger>
                <SelectContent>
                  {groups.map((g) => (
                    <SelectItem key={g.id} value={g.id}>
                      {g.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            {(selectedAction === 'restrict_member' ||
              selectedAction === 'revoke_member_sessions') && (
              <Select value={targetUserId} onValueChange={setTargetUserId}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Choose member..." />
                </SelectTrigger>
                <SelectContent>
                  {users.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.display_name || u.id.slice(0, 8)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            {selectedAction === 'revoke_invite' && (
              <Select value={targetInviteId} onValueChange={setTargetInviteId}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Choose active invite..." />
                </SelectTrigger>
                <SelectContent>
                  {activeInvites.map((inv) => (
                    <SelectItem key={inv.id} value={inv.id}>
                      {inv.token} — {inv.groupName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          <div>
            <Button
              type="button"
              size="sm"
              className="w-full h-9"
              disabled={!canLaunch}
              onClick={() => setModalOpen(true)}
            >
              Open Safe Action Workflow
            </Button>
          </div>
        </div>

        <SafeSensitiveActionModal
          open={modalOpen}
          onOpenChange={setModalOpen}
          adminRole={adminRole}
          spec={spec}
          targetLabel={selectedTargetLabel}
          onExecute={executeSelectedAction}
        />
      </CardContent>
    </Card>
  );
}
