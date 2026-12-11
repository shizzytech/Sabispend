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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import {
  savePlatformConfigSectionAction,
  updatePlatformSettingAction,
} from '@/app/platform-admin/actions';
import type { PlatformControlCentreSnapshot } from '@/lib/platform-admin/data';
import type { PlatformAdminRole } from '@/lib/platform-admin/auth';
import { formatAdminDateTime } from '@/lib/platform-admin/format';
import {
  CODE_LOCKED_INVARIANTS,
  DEFAULT_PLATFORM_CONFIG,
  type AccountSettingsConfig,
  type ConfigSectionKey,
  type ContributionFrequencyOption,
  type ContributionSettingsConfig,
  type InvitationSettingsConfig,
  type MaintenanceSettingsConfig,
  type RestrictableFeatureKey,
  type SupportCategoryOption,
  type SupportSettingsConfig,
} from '@/lib/platform-config/schema';
import { MigrationNotice } from '@/components/platform-admin/trust-and-support-sections';
import { FeatureRolloutManager } from '@/components/platform-admin/feature-rollout-manager';
import {
  AlertTriangle,
  Headphones,
  Landmark,
  Loader2,
  Lock,
  Mail,
  Save,
  Settings2,
  ShieldAlert,
  Sparkles,
  UserCheck,
  Wrench,
} from 'lucide-react';

interface PlatformConfigSectionProps {
  snapshot: PlatformControlCentreSnapshot;
  adminRole: PlatformAdminRole;
}

const FREQUENCY_OPTIONS: Array<{ id: ContributionFrequencyOption; label: string }> = [
  { id: 'daily', label: 'Daily' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'biweekly', label: 'Bi-weekly' },
  { id: 'monthly', label: 'Monthly' },
];

const CURRENCY_OPTIONS = ['NGN', 'USD', 'GBP', 'GHS', 'KES', 'EUR'];

const SUPPORT_CATEGORY_OPTIONS: Array<{ id: SupportCategoryOption; label: string }> = [
  { id: 'account', label: 'Account' },
  { id: 'groups', label: 'Groups' },
  { id: 'contributions', label: 'Contributions' },
  { id: 'payouts', label: 'Payouts' },
  { id: 'technical', label: 'Technical' },
];

const RESTRICTABLE_FEATURES: Array<{
  id: RestrictableFeatureKey;
  label: string;
  description: string;
}> = [
  {
    id: 'new_registrations',
    label: 'Restrict New Registrations',
    description: 'Pause new Supabase Auth email/phone registrations temporarily.',
  },
  {
    id: 'guest_creation',
    label: 'Restrict Guest Account Creation',
    description: 'Stop creating new guest profiles during maintenance windows.',
  },
  {
    id: 'new_groups',
    label: 'Restrict New Group Creation',
    description: 'Prevent creating new rotational or expense groups.',
  },
  {
    id: 'new_contributions',
    label: 'Restrict New Contributions',
    description: 'Pause new contribution submissions while keeping read access open.',
  },
  {
    id: 'payout_requests',
    label: 'Restrict Payout Authorisations',
    description: 'Hold new payout disbursements during settlement maintenance.',
  },
  {
    id: 'group_invitations',
    label: 'Restrict Group Invitations',
    description: 'Pause accepting direct or reusable invitation links.',
  },
];

export function PlatformConfigSection({
  snapshot,
  adminRole,
}: PlatformConfigSectionProps) {
  const router = useRouter();
  const { toast } = useToast();
  const isSuperAdmin = adminRole === 'super_admin';

  const initialCfg = snapshot.platformConfig.config;
  const updatedMeta = snapshot.platformConfig.updatedMeta;

  const [accountCfg, setAccountCfg] = React.useState<AccountSettingsConfig>(initialCfg.account);
  const [inviteCfg, setInviteCfg] = React.useState<InvitationSettingsConfig>(initialCfg.invitations);
  const [contribCfg, setContribCfg] = React.useState<ContributionSettingsConfig>(
    initialCfg.contributions
  );
  const [supportCfg, setSupportCfg] = React.useState<SupportSettingsConfig>(initialCfg.support);
  const [maintCfg, setMaintCfg] = React.useState<MaintenanceSettingsConfig>(
    initialCfg.maintenance
  );

  const [auditReason, setAuditReason] = React.useState('');
  const [savingSection, setSavingSection] = React.useState<ConfigSectionKey | null>(null);

  // Raw inspector state
  const [editingSettingKey, setEditingSettingKey] = React.useState<string | null>(null);
  const [editingSettingJson, setEditingSettingJson] = React.useState('');
  const [savingRaw, setSavingRaw] = React.useState(false);

  React.useEffect(() => {
    setAccountCfg(snapshot.platformConfig.config.account);
    setInviteCfg(snapshot.platformConfig.config.invitations);
    setContribCfg(snapshot.platformConfig.config.contributions);
    setSupportCfg(snapshot.platformConfig.config.support);
    setMaintCfg(snapshot.platformConfig.config.maintenance);
  }, [snapshot.platformConfig.config]);

  async function saveSection(section: ConfigSectionKey, payload: unknown) {
    setSavingSection(section);
    try {
      const reasonToSend =
        auditReason.trim().length >= 3
          ? auditReason.trim()
          : `Updated ${section} configuration via Control Centre`;
      const res = await savePlatformConfigSectionAction({
        section,
        payload,
        reason: reasonToSend,
      });
      if ('error' in res && res.error) {
        toast({ variant: 'destructive', title: 'Configuration save failed', description: res.error });
        return;
      }
      setAuditReason('');
      toast({
        title: `Saved ${section} configuration`,
        description: 'Live platform configuration service updated and audit-logged.',
      });
      router.refresh();
    } finally {
      setSavingSection(null);
    }
  }

  function renderSectionFooter(section: ConfigSectionKey, onSave: () => void, onReset: () => void) {
    const meta = updatedMeta[section];
    return (
      <div className="pt-4 mt-4 border-t space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>
            {meta?.updatedAt
              ? `Last updated ${formatAdminDateTime(meta.updatedAt)} by ${meta.updatedBy || 'admin'}`
              : 'Using default baseline configuration (not yet overridden in DB)'}
          </span>
        </div>

        {isSuperAdmin ? (
          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={auditReason}
              onChange={(e) => setAuditReason(e.target.value)}
              placeholder="Optional audit note (defaults to section update)..."
              className="h-9 flex-1 min-w-[220px]"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onReset}
              disabled={savingSection !== null}
            >
              Reset Form to Defaults
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={onSave}
              disabled={savingSection !== null}
            >
              {savingSection === section ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="mr-1.5 h-3.5 w-3.5" />
              )}
              Save {section.charAt(0).toUpperCase() + section.slice(1)} Settings
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-xs text-muted-foreground rounded-md border p-2.5 bg-muted/40">
            <Lock className="h-3.5 w-3.5" />
            Read-only view ({adminRole}). Super Admin privileges are required to modify platform configuration.
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-2xl font-bold">Platform Configuration</h1>
          <p className="text-sm text-muted-foreground">
            Centralised runtime configuration manager backed by <code className="font-mono">platform_settings</code>. Adjust supported controls without deploying code changes.
          </p>
        </div>
        <Badge variant={maintCfg.enabled ? 'destructive' : 'outline'} className="gap-1.5">
          <Wrench className="h-3.5 w-3.5" />
          {maintCfg.enabled ? 'Maintenance Mode Active' : 'Normal Operation'}
        </Badge>
      </div>

      {!snapshot.platformConfig.tableReady && (
        <MigrationNotice tableName="platform_settings" />
      )}

      {/* Code-Locked Non-Editable Rules Guardrail */}
      <Card className="border-amber-500/40 bg-amber-50/40 dark:bg-amber-950/15">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <Lock className="h-4 w-4 text-amber-600" />
            Code-Locked Security &amp; Financial Integrity Rules (Non-Editable)
          </CardTitle>
          <CardDescription className="text-xs">
            To protect members and financial records, core integrity, authentication, and audit rules remain strictly enforced in backend code and cannot be disabled through Platform Configuration.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          {CODE_LOCKED_INVARIANTS.map((inv) => (
            <div key={inv.id} className="rounded-lg border bg-background/80 p-3 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold flex items-center gap-1.5">
                  <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
                  {inv.title}
                </span>
                <Badge variant="secondary" className="text-[10px]">
                  <Lock className="mr-1 h-2.5 w-2.5" />
                  Code-Locked
                </Badge>
              </div>
              <p className="text-muted-foreground">{inv.description}</p>
              <p className="text-[10px] font-mono text-muted-foreground">
                Enforced at: {inv.enforcedAt}
              </p>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Main 6-Domain Tabbed Configuration Manager */}
      <Tabs defaultValue="account" className="space-y-4">
        <TabsList className="grid w-full grid-cols-2 md:grid-cols-3 lg:grid-cols-6 h-auto gap-1">
          <TabsTrigger value="account" className="text-xs gap-1.5 py-2">
            <UserCheck className="h-3.5 w-3.5" />
            A. Account
          </TabsTrigger>
          <TabsTrigger value="invitations" className="text-xs gap-1.5 py-2">
            <Mail className="h-3.5 w-3.5" />
            B. Invitations
          </TabsTrigger>
          <TabsTrigger value="contributions" className="text-xs gap-1.5 py-2">
            <Landmark className="h-3.5 w-3.5" />
            C. Contributions
          </TabsTrigger>
          <TabsTrigger value="support" className="text-xs gap-1.5 py-2">
            <Headphones className="h-3.5 w-3.5" />
            D. Support
          </TabsTrigger>
          <TabsTrigger value="maintenance" className="text-xs gap-1.5 py-2">
            <Wrench className="h-3.5 w-3.5" />
            E. Maintenance
          </TabsTrigger>
          <TabsTrigger value="rollouts" className="text-xs gap-1.5 py-2">
            <Sparkles className="h-3.5 w-3.5" />
            F. Feature Rollouts
          </TabsTrigger>
        </TabsList>

        {/* A. Account Settings */}
        <TabsContent value="account">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">A. Account Settings</CardTitle>
              <CardDescription>
                Control guest identity lifecycle, recovery credential issuance, Auth registration, email verification, and device session limits.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex items-center justify-between rounded-lg border p-3.5">
                  <div className="space-y-0.5 pr-4">
                    <Label className="text-sm">Guest Account Access</Label>
                    <p className="text-xs text-muted-foreground">
                      Allow existing guest profiles to access groups using valid device sessions.
                    </p>
                  </div>
                  <Switch
                    checked={accountCfg.guestAccountAccessEnabled}
                    disabled={!isSuperAdmin}
                    onCheckedChange={(v) =>
                      setAccountCfg((prev) => ({ ...prev, guestAccountAccessEnabled: v }))
                    }
                  />
                </div>

                <div className="flex items-center justify-between rounded-lg border p-3.5">
                  <div className="space-y-0.5 pr-4">
                    <Label className="text-sm">Guest Recovery Links</Label>
                    <p className="text-xs text-muted-foreground">
                      Allow generating and redeeming <code className="font-mono">/recover/[token]</code> links.
                    </p>
                  </div>
                  <Switch
                    checked={accountCfg.guestRecoveryLinksEnabled}
                    disabled={!isSuperAdmin}
                    onCheckedChange={(v) =>
                      setAccountCfg((prev) => ({ ...prev, guestRecoveryLinksEnabled: v }))
                    }
                  />
                </div>

                <div className="flex items-center justify-between rounded-lg border p-3.5">
                  <div className="space-y-0.5 pr-4">
                    <Label className="text-sm">Guest Account Creation</Label>
                    <p className="text-xs text-muted-foreground">
                      Allow new users joining groups to onboard as anonymous guest profiles.
                    </p>
                  </div>
                  <Switch
                    checked={accountCfg.guestAccountCreationEnabled}
                    disabled={!isSuperAdmin}
                    onCheckedChange={(v) =>
                      setAccountCfg((prev) => ({ ...prev, guestAccountCreationEnabled: v }))
                    }
                  />
                </div>

                <div className="flex items-center justify-between rounded-lg border p-3.5">
                  <div className="space-y-0.5 pr-4">
                    <Label className="text-sm">Supabase Auth Registration</Label>
                    <p className="text-xs text-muted-foreground">
                      Enable new full registered sign-ups and guest-to-registered linking.
                    </p>
                  </div>
                  <Switch
                    checked={accountCfg.supabaseAuthRegistrationEnabled}
                    disabled={!isSuperAdmin}
                    onCheckedChange={(v) =>
                      setAccountCfg((prev) => ({ ...prev, supabaseAuthRegistrationEnabled: v }))
                    }
                  />
                </div>

                <div className="flex items-center justify-between rounded-lg border p-3.5">
                  <div className="space-y-0.5 pr-4">
                    <Label className="text-sm">Email Verification</Label>
                    <p className="text-xs text-muted-foreground">
                      Require verified email confirmation for new registered credentials.
                    </p>
                  </div>
                  <Switch
                    checked={accountCfg.emailVerificationEnabled}
                    disabled={!isSuperAdmin}
                    onCheckedChange={(v) =>
                      setAccountCfg((prev) => ({ ...prev, emailVerificationEnabled: v }))
                    }
                  />
                </div>

                <div className="rounded-lg border p-3.5 space-y-1.5">
                  <Label className="text-sm">Maximum Active Guest Sessions (per Member)</Label>
                  <p className="text-xs text-muted-foreground">
                    Configurable device cap (1–50 concurrent browser sessions per guest profile).
                  </p>
                  <Input
                    type="number"
                    min={1}
                    max={50}
                    disabled={!isSuperAdmin}
                    value={accountCfg.maxActiveGuestSessions}
                    onChange={(e) =>
                      setAccountCfg((prev) => ({
                        ...prev,
                        maxActiveGuestSessions: Number(e.target.value) || 1,
                      }))
                    }
                    className="h-9 max-w-[140px]"
                  />
                </div>
              </div>

              {renderSectionFooter(
                'account',
                () => saveSection('account', accountCfg),
                () => setAccountCfg(DEFAULT_PLATFORM_CONFIG.account)
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* B. Invitation Settings */}
        <TabsContent value="invitations">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">B. Invitation Settings</CardTitle>
              <CardDescription>
                Configure invitation lifetimes, acceptance attempt caps, link mechanisms, and sharing message templates.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-lg border p-3.5 space-y-1.5">
                  <Label className="text-sm">Default Invitation Expiry (Days)</Label>
                  <p className="text-xs text-muted-foreground">
                    Applied when issuing or replacing direct and group invitations (1–90 days).
                  </p>
                  <Input
                    type="number"
                    min={1}
                    max={90}
                    disabled={!isSuperAdmin}
                    value={inviteCfg.defaultExpiryDays}
                    onChange={(e) =>
                      setInviteCfg((prev) => ({
                        ...prev,
                        defaultExpiryDays: Number(e.target.value) || 7,
                      }))
                    }
                    className="h-9 max-w-[140px]"
                  />
                </div>

                <div className="rounded-lg border p-3.5 space-y-1.5">
                  <Label className="text-sm">Maximum Invitation Attempts</Label>
                  <p className="text-xs text-muted-foreground">
                    Maximum failed/retry invitation attempts before flagging for review (1–25).
                  </p>
                  <Input
                    type="number"
                    min={1}
                    max={25}
                    disabled={!isSuperAdmin}
                    value={inviteCfg.maxInvitationAttempts}
                    onChange={(e) =>
                      setInviteCfg((prev) => ({
                        ...prev,
                        maxInvitationAttempts: Number(e.target.value) || 5,
                      }))
                    }
                    className="h-9 max-w-[140px]"
                  />
                </div>

                <div className="flex items-center justify-between rounded-lg border p-3.5">
                  <div className="space-y-0.5 pr-4">
                    <Label className="text-sm">Allow Direct Invitations</Label>
                    <p className="text-xs text-muted-foreground">
                      Permit single-use person-bound invitations (<code className="font-mono">invite_type=&apos;direct&apos;</code>).
                    </p>
                  </div>
                  <Switch
                    checked={inviteCfg.allowDirectInvitations}
                    disabled={!isSuperAdmin}
                    onCheckedChange={(v) =>
                      setInviteCfg((prev) => ({ ...prev, allowDirectInvitations: v }))
                    }
                  />
                </div>

                <div className="flex items-center justify-between rounded-lg border p-3.5">
                  <div className="space-y-0.5 pr-4">
                    <Label className="text-sm">Allow Reusable Group Invitations</Label>
                    <p className="text-xs text-muted-foreground">
                      Permit multi-use shareable community group links (<code className="font-mono">invite_type=&apos;group&apos;</code>).
                    </p>
                  </div>
                  <Switch
                    checked={inviteCfg.allowReusableGroupInvitations}
                    disabled={!isSuperAdmin}
                    onCheckedChange={(v) =>
                      setInviteCfg((prev) => ({ ...prev, allowReusableGroupInvitations: v }))
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs">Direct Invitation Message Template</Label>
                  <Textarea
                    rows={3}
                    disabled={!isSuperAdmin}
                    value={inviteCfg.directInviteTemplate}
                    onChange={(e) =>
                      setInviteCfg((prev) => ({ ...prev, directInviteTemplate: e.target.value }))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Reusable Group Invitation Template</Label>
                  <Textarea
                    rows={3}
                    disabled={!isSuperAdmin}
                    value={inviteCfg.reusableGroupInviteTemplate}
                    onChange={(e) =>
                      setInviteCfg((prev) => ({
                        ...prev,
                        reusableGroupInviteTemplate: e.target.value,
                      }))
                    }
                  />
                </div>
              </div>

              {renderSectionFooter(
                'invitations',
                () => saveSection('invitations', inviteCfg),
                () => setInviteCfg(DEFAULT_PLATFORM_CONFIG.invitations)
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* C. Contribution Settings */}
        <TabsContent value="contributions">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">C. Contribution Settings</CardTitle>
              <CardDescription>
                Manage available contribution cadences, grace windows, partial payments, payout authorisation rules, reminders, and currencies.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-lg border p-3.5 space-y-2.5">
                  <Label className="text-sm">Available Contribution Frequencies</Label>
                  <div className="grid grid-cols-2 gap-2">
                    {FREQUENCY_OPTIONS.map((freq) => {
                      const checked = contribCfg.availableFrequencies.includes(freq.id);
                      return (
                        <label
                          key={freq.id}
                          className="flex items-center gap-2 text-xs cursor-pointer"
                        >
                          <Checkbox
                            checked={checked}
                            disabled={!isSuperAdmin}
                            onCheckedChange={(isChecked) => {
                              setContribCfg((prev) => {
                                const next = isChecked
                                  ? Array.from(new Set([...prev.availableFrequencies, freq.id]))
                                  : prev.availableFrequencies.filter((f) => f !== freq.id);
                                return {
                                  ...prev,
                                  availableFrequencies:
                                    next.length > 0 ? next : prev.availableFrequencies,
                                };
                              });
                            }}
                          />
                          {freq.label}
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-lg border p-3.5 space-y-3">
                  <div className="space-y-1">
                    <Label className="text-sm">Default Grace Period (Hours)</Label>
                    <Input
                      type="number"
                      min={0}
                      max={336}
                      disabled={!isSuperAdmin}
                      value={contribCfg.defaultGracePeriodHours}
                      onChange={(e) =>
                        setContribCfg((prev) => ({
                          ...prev,
                          defaultGracePeriodHours: Number(e.target.value) || 0,
                        }))
                      }
                      className="h-9 max-w-[140px]"
                    />
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <Label className="text-sm">Allow Partial Payments</Label>
                    <Switch
                      checked={contribCfg.allowPartialPayments}
                      disabled={!isSuperAdmin}
                      onCheckedChange={(v) =>
                        setContribCfg((prev) => ({ ...prev, allowPartialPayments: v }))
                      }
                    />
                  </div>
                </div>
              </div>

              {/* Payout Authorisation & Reminders */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-lg border p-3.5 space-y-3">
                  <p className="text-sm font-semibold">Payout Authorisation Requirements</p>
                  <div className="flex items-center justify-between">
                    <span className="text-xs">Require full cycle funding before payout authorisation</span>
                    <Switch
                      checked={contribCfg.payoutAuthorisation.requireFullFundingBeforeAuthorisation}
                      disabled={!isSuperAdmin}
                      onCheckedChange={(v) =>
                        setContribCfg((prev) => ({
                          ...prev,
                          payoutAuthorisation: {
                            ...prev.payoutAuthorisation,
                            requireFullFundingBeforeAuthorisation: v,
                          },
                        }))
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs">Require dual approval above threshold</span>
                    <Switch
                      checked={contribCfg.payoutAuthorisation.requireDualAdminApprovalAboveThreshold}
                      disabled={!isSuperAdmin}
                      onCheckedChange={(v) =>
                        setContribCfg((prev) => ({
                          ...prev,
                          payoutAuthorisation: {
                            ...prev.payoutAuthorisation,
                            requireDualAdminApprovalAboveThreshold: v,
                          },
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Dual-Approval Threshold Amount</Label>
                    <Input
                      type="number"
                      min={1000}
                      disabled={!isSuperAdmin}
                      value={contribCfg.payoutAuthorisation.dualApprovalThresholdAmount}
                      onChange={(e) =>
                        setContribCfg((prev) => ({
                          ...prev,
                          payoutAuthorisation: {
                            ...prev.payoutAuthorisation,
                            dualApprovalThresholdAmount: Number(e.target.value) || 100000,
                          },
                        }))
                      }
                      className="h-9 max-w-[180px]"
                    />
                  </div>
                  <div className="rounded border bg-muted/40 p-2 text-[11px] text-muted-foreground flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                    Recipient payout confirmation cannot be disabled here (enforced by core ledger logic).
                  </div>
                </div>

                <div className="rounded-lg border p-3.5 space-y-3">
                  <p className="text-sm font-semibold">Contribution Reminder Settings</p>
                  <div className="flex items-center justify-between">
                    <span className="text-xs">Enable automated contribution reminders</span>
                    <Switch
                      checked={contribCfg.reminders.enabled}
                      disabled={!isSuperAdmin}
                      onCheckedChange={(v) =>
                        setContribCfg((prev) => ({
                          ...prev,
                          reminders: { ...prev.reminders, enabled: v },
                        }))
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs">Send overdue notices after deadline</span>
                    <Switch
                      checked={contribCfg.reminders.sendOverdueNotices}
                      disabled={!isSuperAdmin}
                      onCheckedChange={(v) =>
                        setContribCfg((prev) => ({
                          ...prev,
                          reminders: { ...prev.reminders, sendOverdueNotices: v },
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Reminder Lead Time (Hours Before Due)</Label>
                    <Input
                      type="number"
                      min={1}
                      max={168}
                      disabled={!isSuperAdmin}
                      value={contribCfg.reminders.hoursBeforeDue}
                      onChange={(e) =>
                        setContribCfg((prev) => ({
                          ...prev,
                          reminders: {
                            ...prev.reminders,
                            hoursBeforeDue: Number(e.target.value) || 24,
                          },
                        }))
                      }
                      className="h-9 max-w-[140px]"
                    />
                  </div>
                </div>
              </div>

              {/* Supported Currencies */}
              <div className="rounded-lg border p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <Label className="text-sm">Supported Currencies</Label>
                    <p className="text-xs text-muted-foreground">
                      Select active currencies and choose the platform default currency.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Label className="text-xs">Default Currency:</Label>
                    <Select
                      value={contribCfg.defaultCurrency}
                      disabled={!isSuperAdmin}
                      onValueChange={(v) =>
                        setContribCfg((prev) => ({ ...prev, defaultCurrency: v }))
                      }
                    >
                      <SelectTrigger className="h-8 w-24 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {contribCfg.supportedCurrencies.map((c) => (
                          <SelectItem key={c} value={c}>
                            {c}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="flex flex-wrap gap-4">
                  {CURRENCY_OPTIONS.map((curr) => {
                    const checked = contribCfg.supportedCurrencies.includes(curr);
                    return (
                      <label key={curr} className="flex items-center gap-1.5 text-xs cursor-pointer">
                        <Checkbox
                          checked={checked}
                          disabled={!isSuperAdmin}
                          onCheckedChange={(isChecked) => {
                            setContribCfg((prev) => {
                              const next = isChecked
                                ? Array.from(new Set([...prev.supportedCurrencies, curr]))
                                : prev.supportedCurrencies.filter((c) => c !== curr);
                              const safeNext = next.length > 0 ? next : prev.supportedCurrencies;
                              return {
                                ...prev,
                                supportedCurrencies: safeNext,
                                defaultCurrency: safeNext.includes(prev.defaultCurrency)
                                  ? prev.defaultCurrency
                                  : safeNext[0],
                              };
                            });
                          }}
                        />
                        {curr}
                      </label>
                    );
                  })}
                </div>
              </div>

              {renderSectionFooter(
                'contributions',
                () => saveSection('contributions', contribCfg),
                () => setContribCfg(DEFAULT_PLATFORM_CONFIG.contributions)
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* D. Support Settings */}
        <TabsContent value="support">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">D. Support Settings</CardTitle>
              <CardDescription>
                Manage active ticket categories, SLA priority definitions, default assignment routing, and automatic acknowledgement replies.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-lg border p-3.5 space-y-2.5">
                  <Label className="text-sm">Enabled Ticket Categories</Label>
                  <div className="grid grid-cols-2 gap-2">
                    {SUPPORT_CATEGORY_OPTIONS.map((cat) => {
                      const checked = supportCfg.enabledCategories.includes(cat.id);
                      return (
                        <label key={cat.id} className="flex items-center gap-2 text-xs cursor-pointer">
                          <Checkbox
                            checked={checked}
                            disabled={!isSuperAdmin}
                            onCheckedChange={(isChecked) => {
                              setSupportCfg((prev) => {
                                const next = isChecked
                                  ? Array.from(new Set([...prev.enabledCategories, cat.id]))
                                  : prev.enabledCategories.filter((c) => c !== cat.id);
                                return {
                                  ...prev,
                                  enabledCategories:
                                    next.length > 0 ? next : prev.enabledCategories,
                                };
                              });
                            }}
                          />
                          {cat.label}
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-lg border p-3.5 space-y-1.5">
                  <Label className="text-sm">Default Ticket Assignment Email</Label>
                  <p className="text-xs text-muted-foreground">
                    Optional admin email for auto-routing newly logged tickets (leave blank for triage queue).
                  </p>
                  <Input
                    type="email"
                    disabled={!isSuperAdmin}
                    placeholder="support@sabisspend.com (optional)"
                    value={supportCfg.defaultAssignmentEmail}
                    onChange={(e) =>
                      setSupportCfg((prev) => ({
                        ...prev,
                        defaultAssignmentEmail: e.target.value,
                      }))
                    }
                    className="h-9"
                  />
                </div>
              </div>

              {/* Priority Definitions */}
              <div className="rounded-lg border p-3.5 space-y-3">
                <Label className="text-sm">Priority Definitions &amp; Target SLAs</Label>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {(['low', 'medium', 'high', 'urgent'] as const).map((level) => {
                    const def = supportCfg.priorityDefinitions[level];
                    return (
                      <div key={level} className="rounded border p-3 space-y-2 bg-muted/20">
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant={level === 'urgent' ? 'destructive' : 'outline'} className="capitalize">
                            {def.label}
                          </Badge>
                          <div className="flex items-center gap-1.5 text-xs">
                            <span>SLA (hrs):</span>
                            <Input
                              type="number"
                              min={1}
                              max={720}
                              disabled={!isSuperAdmin}
                              value={def.slaHours}
                              onChange={(e) =>
                                setSupportCfg((prev) => ({
                                  ...prev,
                                  priorityDefinitions: {
                                    ...prev.priorityDefinitions,
                                    [level]: {
                                      ...prev.priorityDefinitions[level],
                                      slaHours: Number(e.target.value) || 24,
                                    },
                                  },
                                }))
                              }
                              className="h-7 w-20 text-xs"
                            />
                          </div>
                        </div>
                        <Input
                          disabled={!isSuperAdmin}
                          value={def.description}
                          onChange={(e) =>
                            setSupportCfg((prev) => ({
                              ...prev,
                              priorityDefinitions: {
                                ...prev.priorityDefinitions,
                                [level]: {
                                  ...prev.priorityDefinitions[level],
                                  description: e.target.value,
                                },
                              },
                            }))
                          }
                          className="h-8 text-xs"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Automatic Acknowledgement */}
              <div className="rounded-lg border p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <Label className="text-sm">Automatic Acknowledgement Message</Label>
                    <p className="text-xs text-muted-foreground">
                      Sent or pre-filled when members log new Support Desk tickets.
                    </p>
                  </div>
                  <Switch
                    checked={supportCfg.autoAcknowledgement.enabled}
                    disabled={!isSuperAdmin}
                    onCheckedChange={(v) =>
                      setSupportCfg((prev) => ({
                        ...prev,
                        autoAcknowledgement: { ...prev.autoAcknowledgement, enabled: v },
                      }))
                    }
                  />
                </div>
                <Textarea
                  rows={2}
                  disabled={!isSuperAdmin}
                  value={supportCfg.autoAcknowledgement.messageTemplate}
                  onChange={(e) =>
                    setSupportCfg((prev) => ({
                      ...prev,
                      autoAcknowledgement: {
                        ...prev.autoAcknowledgement,
                        messageTemplate: e.target.value,
                      },
                    }))
                  }
                />
              </div>

              {renderSectionFooter(
                'support',
                () => saveSection('support', supportCfg),
                () => setSupportCfg(DEFAULT_PLATFORM_CONFIG.support)
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* E. Maintenance Settings */}
        <TabsContent value="maintenance">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">E. Maintenance &amp; Feature Flags</CardTitle>
              <CardDescription>
                Toggle maintenance mode, display user-facing notices, restrict selected operations during incidents, or enable selected experimental features.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-lg border p-4 space-y-3 border-amber-500/30 bg-amber-50/30 dark:bg-amber-950/10">
                <div className="flex items-center justify-between">
                  <div>
                    <Label className="text-sm font-semibold flex items-center gap-1.5">
                      <AlertTriangle className="h-4 w-4 text-amber-600" />
                      Enable Maintenance Mode
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      Displays a platform-wide maintenance notice banner to visitors and pauses restricted invite/onboarding paths.
                    </p>
                  </div>
                  <Switch
                    checked={maintCfg.enabled}
                    disabled={!isSuperAdmin}
                    onCheckedChange={(v) =>
                      setMaintCfg((prev) => ({ ...prev, enabled: v }))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Maintenance Banner Message</Label>
                  <Textarea
                    rows={2}
                    disabled={!isSuperAdmin}
                    value={maintCfg.message}
                    onChange={(e) =>
                      setMaintCfg((prev) => ({ ...prev, message: e.target.value }))
                    }
                  />
                </div>
              </div>

              <div className="rounded-lg border p-3.5 space-y-3">
                <Label className="text-sm">Restrict Selected Features</Label>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {RESTRICTABLE_FEATURES.map((feat) => {
                    const checked = maintCfg.restrictedFeatures.includes(feat.id);
                    return (
                      <label
                        key={feat.id}
                        className="flex items-start gap-2.5 rounded border p-2.5 cursor-pointer text-xs"
                      >
                        <Checkbox
                          checked={checked}
                          disabled={!isSuperAdmin}
                          onCheckedChange={(isChecked) => {
                            setMaintCfg((prev) => ({
                              ...prev,
                              restrictedFeatures: isChecked
                                ? Array.from(new Set([...prev.restrictedFeatures, feat.id]))
                                : prev.restrictedFeatures.filter((r) => r !== feat.id),
                            }));
                          }}
                          className="mt-0.5"
                        />
                        <div className="space-y-0.5">
                          <span className="font-medium block">{feat.label}</span>
                          <span className="text-muted-foreground">{feat.description}</span>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-lg border p-3.5 space-y-3">
                <Label className="text-sm">Experimental Features</Label>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="flex items-center justify-between rounded border p-2.5">
                    <div>
                      <p className="font-medium">Smart Receipt OCR</p>
                      <p className="text-muted-foreground">Auto-extract payment reference hints.</p>
                    </div>
                    <Switch
                      checked={maintCfg.experimentalFeatures.smartReceiptOcr}
                      disabled={!isSuperAdmin}
                      onCheckedChange={(v) =>
                        setMaintCfg((prev) => ({
                          ...prev,
                          experimentalFeatures: {
                            ...prev.experimentalFeatures,
                            smartReceiptOcr: v,
                          },
                        }))
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between rounded border p-2.5">
                    <div>
                      <p className="font-medium">WhatsApp Reminder Previews</p>
                      <p className="text-muted-foreground">Rich reminder preview cards in groups.</p>
                    </div>
                    <Switch
                      checked={maintCfg.experimentalFeatures.whatsappReminderPreviews}
                      disabled={!isSuperAdmin}
                      onCheckedChange={(v) =>
                        setMaintCfg((prev) => ({
                          ...prev,
                          experimentalFeatures: {
                            ...prev.experimentalFeatures,
                            whatsappReminderPreviews: v,
                          },
                        }))
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between rounded border p-2.5">
                    <div>
                      <p className="font-medium">Auto Duplicate Account Hints</p>
                      <p className="text-muted-foreground">Proactive duplicate guest suggestions.</p>
                    </div>
                    <Switch
                      checked={maintCfg.experimentalFeatures.autoDuplicateAccountHints}
                      disabled={!isSuperAdmin}
                      onCheckedChange={(v) =>
                        setMaintCfg((prev) => ({
                          ...prev,
                          experimentalFeatures: {
                            ...prev.experimentalFeatures,
                            autoDuplicateAccountHints: v,
                          },
                        }))
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between rounded border p-2.5">
                    <div>
                      <p className="font-medium">Enhanced Dispute Timeline</p>
                      <p className="text-muted-foreground">Unified audit + member evidence feed.</p>
                    </div>
                    <Switch
                      checked={maintCfg.experimentalFeatures.enhancedDisputeTimeline}
                      disabled={!isSuperAdmin}
                      onCheckedChange={(v) =>
                        setMaintCfg((prev) => ({
                          ...prev,
                          experimentalFeatures: {
                            ...prev.experimentalFeatures,
                            enhancedDisputeTimeline: v,
                          },
                        }))
                      }
                    />
                  </div>
                </div>
              </div>

              {renderSectionFooter(
                'maintenance',
                () => saveSection('maintenance', maintCfg),
                () => setMaintCfg(DEFAULT_PLATFORM_CONFIG.maintenance)
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* F. Feature Rollout Manager */}
        <TabsContent value="rollouts">
          <FeatureRolloutManager
            flags={snapshot.featureRollouts}
            groups={snapshot.groups}
            users={snapshot.users}
            adminRole={adminRole}
          />
        </TabsContent>
      </Tabs>

      {/* Legacy / Raw platform_settings Records Inspector */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <Settings2 className="h-4 w-4 text-primary" />
            Stored Configuration Records (<code className="font-mono">platform_settings</code>)
          </CardTitle>
          <CardDescription className="text-xs">
            Direct inspection of active keys persisted in the central settings table.
          </CardDescription>
        </CardHeader>
        <CardContent className="divide-y pt-2">
          {snapshot.platformSettings.items.map((setting) => {
            const isEditing = editingSettingKey === setting.key;
            return (
              <div key={setting.key} className="py-3 first:pt-0 last:pb-0 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-mono text-xs font-semibold">{setting.key}</p>
                    <p className="text-[11px] text-muted-foreground">{setting.description}</p>
                  </div>
                  {isSuperAdmin && !isEditing && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={() => {
                        setEditingSettingKey(setting.key);
                        setEditingSettingJson(JSON.stringify(setting.value, null, 2));
                      }}
                    >
                      Edit JSON
                    </Button>
                  )}
                </div>
                {isEditing ? (
                  <div className="space-y-2 pt-1">
                    <Textarea
                      rows={3}
                      className="font-mono text-xs"
                      value={editingSettingJson}
                      onChange={(e) => setEditingSettingJson(e.target.value)}
                    />
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        disabled={savingRaw}
                        onClick={async () => {
                          setSavingRaw(true);
                          const res = await updatePlatformSettingAction(
                            setting.key,
                            editingSettingJson,
                            'Updated via Platform Configuration JSON inspector'
                          );
                          setSavingRaw(false);
                          if (res?.error) {
                            toast({
                              variant: 'destructive',
                              title: 'Error',
                              description: res.error,
                            });
                          } else {
                            toast({ title: `Updated ${setting.key}` });
                            setEditingSettingKey(null);
                            router.refresh();
                          }
                        }}
                      >
                        Save
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setEditingSettingKey(null)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <pre className="rounded bg-muted p-2 text-[11px] font-mono overflow-x-auto">
                    {JSON.stringify(setting.value)}
                  </pre>
                )}
              </div>
            );
          })}
          {snapshot.platformSettings.items.length === 0 && (
            <p className="text-xs text-muted-foreground py-3">
              No custom rows persisted yet — active controls above use safe code defaults until saved.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
