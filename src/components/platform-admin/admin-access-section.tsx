'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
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
  grantPlatformAdminAction,
  reviewPendingSuperAdminAction,
  revokePlatformAdminSessionsAction,
  togglePlatformAdminActiveAction,
  updatePlatformAdminPolicyAction,
} from '@/app/platform-admin/actions';
import type { PlatformControlCentreSnapshot } from '@/lib/platform-admin/data';
import type { PlatformAdminRole } from '@/lib/platform-admin/auth';
import {
  PLATFORM_BOUNDARY_POLICIES,
  type BoundaryEnforcementLevel,
} from '@/lib/platform-admin/boundaries';
import { formatAdminDateTime } from '@/lib/platform-admin/format';
import {
  ALL_PLATFORM_ADMIN_ROLES,
  PLATFORM_ADMIN_ROLE_META,
} from '@/lib/platform-admin/rbac';
import {
  ConfirmReasonActionButton,
  MigrationNotice,
} from '@/components/platform-admin/trust-and-support-sections';
import {
  CheckCircle2,
  Clock,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';

interface AdminAccessSectionProps {
  snapshot: PlatformControlCentreSnapshot;
  adminRole: PlatformAdminRole;
  currentAdminEmail?: string;
}

const SECURITY_CONTROLS_CHECKLIST = [
  'All administrators require valid Supabase Auth accounts (guest sessions & group ownership never grant access).',
  'Dedicated server-managed roles stored in platform_admins or server-only env allowlists govern access.',
  'Every server action and /api/platform-admin/* endpoint enforces role checks on the server.',
  '/platform-admin and all sub-routes enforce per-module RBAC before loading data.',
  'Optional AAL2 MFA enforcement supported per administrator via Supabase Authenticator Assurance Level.',
  'Sensitive mutations require explicit audit reasons and secondary confirmation.',
  'Session lifetime limits (max_session_hours) and global session revocation invalidate stale tokens.',
];

const BOUNDARY_BADGE_MAP: Record<
  BoundaryEnforcementLevel,
  { label: string; className: string }
> = {
  role_gated: {
    label: 'Role Gated',
    className: 'border-sky-300 bg-sky-50 text-sky-800 dark:bg-sky-950/40 dark:text-sky-300',
  },
  restricted: {
    label: 'Restricted',
    className: 'border-amber-300 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
  },
  prohibited: {
    label: 'Prohibited',
    className: 'border-red-300 bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-300',
  },
  controlled_approval: {
    label: 'Controlled Approval',
    className: 'border-violet-300 bg-violet-50 text-violet-800 dark:bg-violet-950/40 dark:text-violet-300',
  },
  strong_approval: {
    label: 'Strong Approval',
    className: 'border-rose-300 bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300',
  },
};

export function AdminAccessSection({
  snapshot,
  adminRole,
  currentAdminEmail = '',
}: AdminAccessSectionProps) {
  const router = useRouter();
  const { toast } = useToast();
  const isSuperAdmin = adminRole === 'super_admin';

  // Grant admin form state
  const [newAdminEmail, setNewAdminEmail] = React.useState('');
  const [newAdminName, setNewAdminName] = React.useState('');
  const [newAdminRole, setNewAdminRole] = React.useState<PlatformAdminRole>('support');
  const [newRequireMfa, setNewRequireMfa] = React.useState(false);
  const [newMaxHours, setNewMaxHours] = React.useState('12');
  const [grantReason, setGrantReason] = React.useState('');
  const [confirmationPhrase, setConfirmationPhrase] = React.useState('');
  const [grantConfirmed, setGrantConfirmed] = React.useState(false);
  const [grantingAdmin, setGrantingAdmin] = React.useState(false);

  // Edit existing admin policy state
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editRole, setEditRole] = React.useState<PlatformAdminRole>('support');
  const [editRequireMfa, setEditRequireMfa] = React.useState(false);
  const [editMaxHours, setEditMaxHours] = React.useState('12');
  const [editReason, setEditReason] = React.useState('');
  const [savingPolicy, setSavingPolicy] = React.useState(false);

  async function handleGrantAdmin(e: React.FormEvent) {
    e.preventDefault();
    if (!grantConfirmed) {
      toast({
        variant: 'destructive',
        title: 'Confirmation required',
        description: 'Confirm the privilege grant checkbox before adding an administrator.',
      });
      return;
    }
    setGrantingAdmin(true);
    try {
      const res = await grantPlatformAdminAction({
        email: newAdminEmail,
        role: newAdminRole,
        displayName: newAdminName,
        requireMfa: newAdminRole === 'super_admin' ? true : newRequireMfa,
        maxSessionHours: Number(newMaxHours) || 12,
        reason: grantReason,
        confirmationPhrase: newAdminRole === 'super_admin' ? confirmationPhrase : undefined,
      });
      if ('error' in res && res.error) {
        toast({ variant: 'destructive', title: 'Could not grant access', description: res.error });
        return;
      }
      if ('pendingSecondApproval' in res && res.pendingSecondApproval) {
        toast({
          title: 'Super Admin elevation queued',
          description:
            res.message ||
            `Pending second Super Admin approval for ${newAdminEmail}.`,
        });
      } else {
        toast({
          title: `Granted ${PLATFORM_ADMIN_ROLE_META[newAdminRole].label} to ${newAdminEmail}`,
        });
      }
      setNewAdminEmail('');
      setNewAdminName('');
      setGrantReason('');
      setConfirmationPhrase('');
      setGrantConfirmed(false);
      router.refresh();
    } finally {
      setGrantingAdmin(false);
    }
  }

  async function handleSavePolicy(adminId: string) {
    setSavingPolicy(true);
    try {
      const res = await updatePlatformAdminPolicyAction({
        adminId,
        role: editRole,
        requireMfa: editRequireMfa,
        maxSessionHours: Number(editMaxHours) || 12,
        reason: editReason,
      });
      if ('error' in res && res.error) {
        toast({ variant: 'destructive', title: 'Policy update blocked', description: res.error });
        return;
      }
      toast({ title: 'Administrator role & security policy updated' });
      setEditingId(null);
      setEditReason('');
      router.refresh();
    } finally {
      setSavingPolicy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-headline text-2xl font-bold">
          Platform Administrator Management
        </h1>
        <p className="text-sm text-muted-foreground">
          Role-based access control, Supabase Auth MFA &amp; session expiration policies, and server-side administrative governance. Group ownership never grants Control Centre access.
        </p>
      </div>

      {!snapshot.adminAccess.tableReady && (
        <MigrationNotice tableName="platform_admins (20261208 & 20261209_admin_rbac_security.sql)" />
      )}

      {/* Server-Enforced Auth & Security Checklist */}
      <Card className="border-primary/30 bg-primary/5">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <Lock className="h-4 w-4 text-primary" />
            Server-Side Supabase Auth &amp; Security Controls
          </CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
          {SECURITY_CONTROLS_CHECKLIST.map((item, idx) => (
            <div key={idx} className="flex items-start gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 mt-0.5 shrink-0" />
              <span className="text-muted-foreground">{item}</span>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* 6-Role Permission Matrix */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Role Definitions &amp; Least-Privilege Boundaries (6 Roles)
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {ALL_PLATFORM_ADMIN_ROLES.map((roleKey) => {
            const meta = PLATFORM_ADMIN_ROLE_META[roleKey];
            const isCurrent = adminRole === roleKey;
            return (
              <Card key={roleKey} className={isCurrent ? 'border-primary' : undefined}>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-sm">{meta.label}</CardTitle>
                    <div className="flex items-center gap-1">
                      {meta.mfaRecommended && (
                        <Badge variant="outline" className="text-[10px]">
                          MFA Rec.
                        </Badge>
                      )}
                      {isCurrent && (
                        <Badge variant="default" className="text-[10px]">
                          Your Role
                        </Badge>
                      )}
                    </div>
                  </div>
                  <CardDescription className="text-xs">{meta.description}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 text-[11px]">
                  <div>
                    <p className="font-semibold text-emerald-700 dark:text-emerald-300">
                      Permitted:
                    </p>
                    <ul className="list-disc pl-4 text-muted-foreground space-y-0.5">
                      {meta.capabilities.map((cap, i) => (
                        <li key={i}>{cap}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="font-semibold text-amber-700 dark:text-amber-300">
                      Restricted:
                    </p>
                    <ul className="list-disc pl-4 text-muted-foreground space-y-0.5">
                      {meta.restrictions.map((res, i) => (
                        <li key={i}>{res}</li>
                      ))}
                    </ul>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      {/* Add Administrator + Active Directory */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <UserPlus className="h-4 w-4 text-primary" />
              Assign Platform Administrator Role
            </CardTitle>
            <CardDescription className="text-xs">
              Requires a valid Supabase Auth account and Super Admin confirmation.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {isSuperAdmin ? (
              <form onSubmit={handleGrantAdmin} className="space-y-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">Supabase Auth Email</Label>
                  <Input
                    type="email"
                    required
                    value={newAdminEmail}
                    onChange={(e) => setNewAdminEmail(e.target.value)}
                    placeholder="ops@sabisspend.com"
                    className="h-9"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Display Name (optional)</Label>
                  <Input
                    value={newAdminName}
                    onChange={(e) => setNewAdminName(e.target.value)}
                    placeholder="Operations Specialist"
                    className="h-9"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Assigned Role</Label>
                  <Select
                    value={newAdminRole}
                    onValueChange={(v) => {
                      const next = v as PlatformAdminRole;
                      setNewAdminRole(next);
                      setNewRequireMfa(
                        next === 'super_admin' ? true : PLATFORM_ADMIN_ROLE_META[next].mfaRecommended
                      );
                    }}
                  >
                    <SelectTrigger className="h-9">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ALL_PLATFORM_ADMIN_ROLES.map((rk) => (
                        <SelectItem key={rk} value={rk}>
                          {PLATFORM_ADMIN_ROLE_META[rk].label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="rounded border p-2.5 flex items-center justify-between">
                    <div className="space-y-0.5 pr-2">
                      <Label className="text-xs">Require MFA (AAL2)</Label>
                      <p className="text-[10px] text-muted-foreground">
                        Blocks AAL1 sessions
                      </p>
                    </div>
                    <Switch
                      checked={newAdminRole === 'super_admin' ? true : newRequireMfa}
                      disabled={newAdminRole === 'super_admin'}
                      onCheckedChange={setNewRequireMfa}
                    />
                  </div>
                  <div className="rounded border p-2.5 space-y-1">
                    <Label className="text-xs">Session Max (hrs)</Label>
                    <Input
                      type="number"
                      min={1}
                      max={72}
                      value={newMaxHours}
                      onChange={(e) => setNewMaxHours(e.target.value)}
                      className="h-7 text-xs"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">Operational Audit Reason</Label>
                  <Input
                    value={grantReason}
                    onChange={(e) => setGrantReason(e.target.value)}
                    placeholder="e.g., Onboarding support lead for Q4..."
                    className="h-9"
                  />
                </div>

                {newAdminRole === 'super_admin' && (
                  <div className="rounded-md border border-rose-300 bg-rose-50/70 dark:bg-rose-950/30 p-3 space-y-2">
                    <div className="flex items-start gap-2 text-xs text-rose-800 dark:text-rose-200">
                      <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold">Super Admin Strong Approval Required</p>
                        <p className="text-[11px] opacity-90">
                          Requires AAL2 MFA, a 10+ character justification, mandatory MFA on the target account, and second Super Admin sign-off when another active Super Admin exists.
                        </p>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px] text-rose-900 dark:text-rose-200">
                        Type confirmation phrase:{' '}
                        <code className="font-mono font-semibold">
                          GRANT SUPER ADMIN {(newAdminEmail.trim() || 'EMAIL@DOMAIN.COM').toUpperCase()}
                        </code>
                      </Label>
                      <Input
                        value={confirmationPhrase}
                        onChange={(e) => setConfirmationPhrase(e.target.value)}
                        placeholder={`GRANT SUPER ADMIN ${(newAdminEmail.trim() || 'EMAIL@DOMAIN.COM').toUpperCase()}`}
                        className="h-8 text-xs font-mono bg-background"
                      />
                    </div>
                  </div>
                )}

                <label className="flex items-start gap-2 text-xs cursor-pointer pt-1">
                  <Checkbox
                    checked={grantConfirmed}
                    onCheckedChange={(v) => setGrantConfirmed(Boolean(v))}
                    className="mt-0.5"
                  />
                  <span>
                    I confirm granting{' '}
                    <strong>{PLATFORM_ADMIN_ROLE_META[newAdminRole].label}</strong> access
                    to this verified Supabase Auth email.
                  </span>
                </label>

                <Button type="submit" size="sm" disabled={grantingAdmin} className="w-full">
                  {grantingAdmin && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Grant Platform Access
                </Button>
              </form>
            ) : (
              <div className="rounded-lg border p-3 text-xs text-muted-foreground flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                Only Super Admins can create, modify, suspend, or revoke platform administrators.
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-primary" />
              Authorized Administrators ({snapshot.adminAccess.dbAdmins.length})
            </CardTitle>
            <CardDescription className="text-xs">
              Env bootstrap allowlist: {snapshot.adminAccess.envEmailsCount} email(s),{' '}
              {snapshot.adminAccess.envAuthIdsCount} auth ID(s). Database rows take precedence over env allowlist.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Administrator</TableHead>
                  <TableHead>Role &amp; MFA</TableHead>
                  <TableHead>Session Policy</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Controls</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {snapshot.adminAccess.dbAdmins.map((adm) => {
                  const isSelf =
                    adm.email.toLowerCase() === currentAdminEmail.toLowerCase();
                  const roleMeta = PLATFORM_ADMIN_ROLE_META[adm.role];
                  const isEditingThis = editingId === adm.id;

                  return (
                    <TableRow key={adm.id}>
                      <TableCell>
                        <div className="space-y-0.5">
                          <p className="text-xs font-semibold">
                            {adm.display_name || adm.email}{' '}
                            {isSelf && (
                              <Badge variant="outline" className="text-[10px] ml-1">
                                You
                              </Badge>
                            )}
                          </p>
                          <p className="text-[11px] text-muted-foreground">{adm.email}</p>
                          <p className="text-[10px] font-mono text-muted-foreground">
                            {adm.auth_user_id
                              ? `auth:${adm.auth_user_id.slice(0, 8)}...`
                              : 'Pending first sign-in'}
                          </p>
                        </div>
                      </TableCell>

                      <TableCell className="text-xs">
                        <Badge variant="outline">
                          {roleMeta?.shortLabel || adm.role}
                        </Badge>
                        <div className="flex flex-wrap items-center gap-1 mt-1">
                          <Badge
                            variant={adm.require_mfa ? 'default' : 'secondary'}
                            className="text-[10px]"
                          >
                            <KeyRound className="mr-1 h-2.5 w-2.5" />
                            {adm.require_mfa ? 'MFA Required' : 'MFA Optional'}
                          </Badge>
                          {adm.last_aal && (
                            <span className="text-[10px] font-mono text-muted-foreground uppercase">
                              ({adm.last_aal})
                            </span>
                          )}
                        </div>
                      </TableCell>

                      <TableCell className="text-[11px] text-muted-foreground">
                        <p className="flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          Max: {adm.max_session_hours || 12}h
                        </p>
                        {adm.last_active_at && (
                          <p>Seen: {formatAdminDateTime(adm.last_active_at)}</p>
                        )}
                        {adm.session_revoked_after && (
                          <p className="text-amber-600 dark:text-amber-400">
                            Revoked: {formatAdminDateTime(adm.session_revoked_after)}
                          </p>
                        )}
                      </TableCell>

                      <TableCell>
                        <Badge variant={adm.is_active ? 'default' : 'destructive'}>
                          {adm.is_active ? 'Active' : 'Suspended'}
                        </Badge>
                      </TableCell>

                      <TableCell className="text-right space-y-1.5">
                        {isSuperAdmin && (
                          <div className="flex flex-wrap items-center justify-end gap-1">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs"
                              onClick={() => {
                                if (isEditingThis) {
                                  setEditingId(null);
                                } else {
                                  setEditingId(adm.id);
                                  setEditRole(adm.role);
                                  setEditRequireMfa(adm.require_mfa);
                                  setEditMaxHours(String(adm.max_session_hours || 12));
                                  setEditReason('');
                                }
                              }}
                            >
                              {isEditingThis ? 'Close' : 'Policy'}
                            </Button>

                            <ConfirmReasonActionButton
                              triggerLabel="Revoke Sessions"
                              variant="outline"
                              title={`Revoke active sessions for ${adm.email}?`}
                              description="Immediately invalidates existing tokens via session_revoked_after and triggers Supabase Auth global sign-out."
                              actionLabel="Revoke Sessions"
                              onConfirm={async (reason) => {
                                const res = await revokePlatformAdminSessionsAction({
                                  adminId: adm.id,
                                  reason,
                                });
                                if (res?.error) {
                                  toast({
                                    variant: 'destructive',
                                    title: 'Error',
                                    description: res.error,
                                  });
                                } else {
                                  toast({ title: `Sessions revoked for ${adm.email}` });
                                  router.refresh();
                                }
                              }}
                            />

                            {!isSelf && (
                              <ConfirmReasonActionButton
                                triggerLabel={adm.is_active ? 'Suspend' : 'Reactivate'}
                                variant={adm.is_active ? 'destructive' : 'outline'}
                                title={`${adm.is_active ? 'Suspend' : 'Reactivate'} ${adm.email}?`}
                                description={
                                  adm.is_active
                                    ? 'Immediately blocks this administrator from accessing /platform-admin or Control Centre actions.'
                                    : 'Restores Control Centre access under assigned role permissions.'
                                }
                                actionLabel={adm.is_active ? 'Confirm Suspend' : 'Reactivate'}
                                onConfirm={async (reason) => {
                                  const res = await togglePlatformAdminActiveAction(
                                    adm.id,
                                    !adm.is_active,
                                    reason
                                  );
                                  if (res?.error) {
                                    toast({
                                      variant: 'destructive',
                                      title: 'Error',
                                      description: res.error,
                                    });
                                  } else {
                                    toast({
                                      title: adm.is_active
                                        ? 'Admin suspended'
                                        : 'Admin reactivated',
                                    });
                                    router.refresh();
                                  }
                                }}
                              />
                            )}
                          </div>
                        )}

                        {isEditingThis && isSuperAdmin && (
                          <div className="mt-2 rounded-md border p-2.5 text-left space-y-2 bg-muted/30 min-w-[230px]">
                            <Select
                              value={editRole}
                              onValueChange={(v) => setEditRole(v as PlatformAdminRole)}
                            >
                              <SelectTrigger className="h-7 text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {ALL_PLATFORM_ADMIN_ROLES.map((rk) => (
                                  <SelectItem key={rk} value={rk}>
                                    {PLATFORM_ADMIN_ROLE_META[rk].label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <div className="flex items-center justify-between text-xs">
                              <span>Require MFA (AAL2)</span>
                              <Switch
                                checked={editRequireMfa}
                                onCheckedChange={setEditRequireMfa}
                              />
                            </div>
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span>Session max (hrs)</span>
                              <Input
                                type="number"
                                min={1}
                                max={72}
                                value={editMaxHours}
                                onChange={(e) => setEditMaxHours(e.target.value)}
                                className="h-7 w-16 text-xs"
                              />
                            </div>
                            <Input
                              value={editReason}
                              onChange={(e) => setEditReason(e.target.value)}
                              placeholder="Confirmation reason..."
                              className="h-7 text-xs"
                            />
                            <Button
                              size="sm"
                              className="h-7 w-full text-xs"
                              disabled={savingPolicy}
                              onClick={() => handleSavePolicy(adm.id)}
                            >
                              {savingPolicy && (
                                <Loader2 className="mr-1.5 h-3 w-3 animate-spin" />
                              )}
                              Save Policy
                            </Button>
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
                {snapshot.adminAccess.dbAdmins.length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={5}
                      className="text-center py-6 text-xs text-muted-foreground"
                    >
                      No database platform_admins entries yet (currently using env bootstrap allowlist).
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      {/* Pending Super Admin Elevation Queue (Dual-Control) */}
      {snapshot.adminAccess.pendingSuperAdminRequests.length > 0 && (
        <Card className="border-rose-300/80 bg-rose-50/30 dark:bg-rose-950/10">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2 text-rose-800 dark:text-rose-200">
              <ShieldAlert className="h-4 w-4" />
              Pending Super Admin Elevation Approvals (
              {snapshot.adminAccess.pendingSuperAdminRequests.length})
            </CardTitle>
            <CardDescription className="text-xs">
              Creating another Super Admin requires sign-off from a second independent Super Admin verified at AAL2.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {snapshot.adminAccess.pendingSuperAdminRequests.map((req) => {
              const isRequester =
                req.requestedByEmail.toLowerCase() === currentAdminEmail.toLowerCase();
              return (
                <div
                  key={req.id}
                  className="rounded-lg border bg-background p-3 flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm">{req.targetEmail}</span>
                      {req.displayName && (
                        <span className="text-xs text-muted-foreground">({req.displayName})</span>
                      )}
                      <Badge variant="outline" className="text-[10px]">
                        MFA Required · {req.maxSessionHours}h session cap
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Requested by <span className="font-medium text-foreground">{req.requestedByEmail}</span> ·{' '}
                      {formatAdminDateTime(req.createdAt)}
                    </p>
                    <p className="text-xs">Justification: {req.reason}</p>
                    {isRequester && (
                      <p className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                        Awaiting a different active Super Admin to review (dual-control separation enforced).
                      </p>
                    )}
                  </div>
                  {isSuperAdmin && (
                    <div className="flex items-center gap-2 shrink-0">
                      {!isRequester && (
                        <ConfirmReasonActionButton
                          triggerLabel="Approve Elevation"
                          variant="outline"
                          title={`Approve Super Admin for ${req.targetEmail}?`}
                          description="Grants full Super Admin governance privileges with mandatory MFA enforcement."
                          actionLabel="Approve Super Admin"
                          onConfirm={async (reason) => {
                            const res = await reviewPendingSuperAdminAction({
                              requestId: req.id,
                              decision: 'approved',
                              reason,
                            });
                            if ('error' in res && res.error) {
                              toast({
                                variant: 'destructive',
                                title: 'Approval blocked',
                                description: res.error,
                              });
                            } else {
                              toast({ title: `Approved Super Admin for ${req.targetEmail}` });
                              router.refresh();
                            }
                          }}
                        />
                      )}
                      {!isRequester && (
                        <ConfirmReasonActionButton
                          triggerLabel="Reject"
                          variant="outline"
                          title={`Reject Super Admin request for ${req.targetEmail}?`}
                          description="Removes this pending elevation request from the approval queue."
                          actionLabel="Confirm Reject"
                          onConfirm={async (reason) => {
                            const res = await reviewPendingSuperAdminAction({
                              requestId: req.id,
                              decision: 'rejected',
                              reason,
                            });
                            if ('error' in res && res.error) {
                              toast({
                                variant: 'destructive',
                                title: 'Action failed',
                                description: res.error,
                              });
                            } else {
                              toast({ title: `Rejected elevation request for ${req.targetEmail}` });
                              router.refresh();
                            }
                          }}
                        />
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* Hard Platform Boundaries & Data Minimization Policy */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Lock className="h-4 w-4 text-primary" />
            Platform Hard Boundaries &amp; Operational Safeguards
          </CardTitle>
          <CardDescription className="text-xs">
            Server-enforced boundaries that apply even to the platform owner and Super Admins. Private member-to-member activity outside legitimate operational issues remains hidden by default.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-md border border-amber-300/70 bg-amber-50/50 dark:bg-amber-950/20 p-3 text-xs flex items-start gap-2">
            <ShieldCheck className="h-4 w-4 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">Member Privacy &amp; Data Minimization Principle: </span>
              Platform administrators cannot browse private member-to-member messages, personal notes, full bank account numbers, recovery secrets, or raw payment credentials. Sensitive views require specific operational roles and are recorded in the immutable audit log.
            </div>
          </div>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Operation</TableHead>
                <TableHead>Policy</TableHead>
                <TableHead>Classification</TableHead>
                <TableHead>Enforced Technical Control</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {PLATFORM_BOUNDARY_POLICIES.map((policy) => {
                const badgeMeta = BOUNDARY_BADGE_MAP[policy.level];
                return (
                  <TableRow key={policy.operation}>
                    <TableCell className="font-medium text-xs">{policy.operation}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {policy.recommendedPolicy}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className={`text-[10px] ${badgeMeta.className}`}>
                        {badgeMeta.label}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs font-mono text-muted-foreground">
                      {policy.enforcedControl}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
