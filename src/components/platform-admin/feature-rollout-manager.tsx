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
import { useToast } from '@/hooks/use-toast';
import { saveFeatureRolloutRuleAction } from '@/app/platform-admin/actions';
import type { PlatformAdminRole } from '@/lib/platform-admin/auth';
import { formatAdminDateTime } from '@/lib/platform-admin/format';
import {
  evaluateFeatureRolloutFlag,
  isForbiddenSecurityFlagKey,
  type FeatureRolloutFlag,
  type FeatureRolloutStrategy,
} from '@/lib/platform-config/rollouts';
import {
  FlaskConical,
  Loader2,
  Lock,
  Plus,
  Save,
  Sparkles,
} from 'lucide-react';

interface FeatureRolloutManagerProps {
  flags: FeatureRolloutFlag[];
  groups: Array<{ id: string; name: string }>;
  users: Array<{ id: string; display_name: string | null; auth_id: string | null }>;
  adminRole: PlatformAdminRole;
}

const STRATEGY_LABELS: Record<FeatureRolloutStrategy, string> = {
  disabled: 'Disabled (0%)',
  internal_testers: 'Internal Testers',
  selected_groups: 'Selected Groups',
  percentage: 'Percentage of Users',
  everyone: 'Everyone (100%)',
};

export function FeatureRolloutManager({
  flags,
  groups,
  users,
  adminRole,
}: FeatureRolloutManagerProps) {
  const router = useRouter();
  const { toast } = useToast();
  const isSuperAdmin = adminRole === 'super_admin';

  const [selectedKey, setSelectedKey] = React.useState(flags[0]?.key || '');
  const activeFlag = flags.find((f) => f.key === selectedKey) || flags[0];

  const [strategy, setStrategy] = React.useState<FeatureRolloutStrategy>(
    activeFlag?.strategy || 'disabled'
  );
  const [percentage, setPercentage] = React.useState(String(activeFlag?.percentage ?? 10));
  const [targetGroupIds, setTargetGroupIds] = React.useState<string[]>(
    activeFlag?.targetGroupIds || []
  );
  const [testerEmailsRaw, setTesterEmailsRaw] = React.useState(
    (activeFlag?.testerEmails || []).join(', ')
  );
  const [reason, setReason] = React.useState('');
  const [saving, setSaving] = React.useState(false);

  // Add new flag state
  const [showNewForm, setShowNewForm] = React.useState(false);
  const [newKey, setNewKey] = React.useState('');
  const [newName, setNewName] = React.useState('');
  const [newDesc, setNewDesc] = React.useState('');

  // Simulator state
  const [simUserId, setSimUserId] = React.useState(users[0]?.id || 'user-demo-1');
  const [simEmail, setSimEmail] = React.useState('');
  const [simGroupId, setSimGroupId] = React.useState(groups[0]?.id || '');
  const [simIsAdmin, setSimIsAdmin] = React.useState(false);

  React.useEffect(() => {
    if (!activeFlag) return;
    setStrategy(activeFlag.strategy);
    setPercentage(String(activeFlag.percentage));
    setTargetGroupIds(activeFlag.targetGroupIds);
    setTesterEmailsRaw(activeFlag.testerEmails.join(', '));
  }, [activeFlag]);

  const parsedTesterEmails = React.useMemo(
    () =>
      testerEmailsRaw
        .split(',')
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean),
    [testerEmailsRaw]
  );

  const previewEvaluation = React.useMemo(() => {
    if (!activeFlag) return null;
    const simulatedFlag: FeatureRolloutFlag = {
      ...activeFlag,
      strategy,
      percentage: Number(percentage) || 0,
      targetGroupIds,
      testerEmails: parsedTesterEmails,
    };
    return evaluateFeatureRolloutFlag(simulatedFlag, {
      userId: simUserId,
      email: simEmail,
      groupIds: simGroupId ? [simGroupId] : [],
      isPlatformAdmin: simIsAdmin,
    });
  }, [
    activeFlag,
    strategy,
    percentage,
    targetGroupIds,
    parsedTesterEmails,
    simUserId,
    simEmail,
    simGroupId,
    simIsAdmin,
  ]);

  async function handleSaveCurrent(e: React.FormEvent) {
    e.preventDefault();
    if (!activeFlag) return;
    setSaving(true);
    try {
      const res = await saveFeatureRolloutRuleAction({
        key: activeFlag.key,
        name: activeFlag.name,
        description: activeFlag.description,
        strategy,
        percentage: Number(percentage) || 0,
        targetGroupIds,
        testerEmails: parsedTesterEmails,
        reason: reason.trim() || `Updated rollout strategy for ${activeFlag.key}`,
      });
      if ('error' in res && res.error) {
        toast({ variant: 'destructive', title: 'Rollout update blocked', description: res.error });
        return;
      }
      setReason('');
      toast({ title: `Saved rollout for ${activeFlag.name}` });
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateFlag(e: React.FormEvent) {
    e.preventDefault();
    if (isForbiddenSecurityFlagKey(newKey)) {
      toast({
        variant: 'destructive',
        title: 'Security Guardrail Blocked Flag',
        description: 'Feature flags may never target auth, RBAC, security, or audit checks.',
      });
      return;
    }
    setSaving(true);
    try {
      const res = await saveFeatureRolloutRuleAction({
        key: newKey,
        name: newName,
        description: newDesc,
        strategy: 'internal_testers',
        percentage: 0,
        targetGroupIds: [],
        testerEmails: [],
        reason: `Created new rollout flag ${newKey}`,
      });
      if ('error' in res && res.error) {
        toast({ variant: 'destructive', title: 'Error', description: res.error });
        return;
      }
      toast({ title: `Created feature flag ${newKey}` });
      setSelectedKey(res.flag?.key || newKey);
      setNewKey('');
      setNewName('');
      setNewDesc('');
      setShowNewForm(false);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card className="border-amber-500/40 bg-amber-50/40 dark:bg-amber-950/15">
        <CardContent className="p-3.5 text-xs flex items-center gap-2.5">
          <Lock className="h-4 w-4 text-amber-600 shrink-0" />
          <span>
            <strong>Security Non-Bypass Guarantee:</strong> Feature rollouts target UI and product workflows (Everyone, Percentage, Selected Groups, or Internal Testers) and strictly reject keys touching authentication, RBAC, audit logging, or financial confirmation gates.
          </span>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Flag List */}
        <Card className="lg:col-span-4">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-sm flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-primary" />
                Feature Flags ({flags.length})
              </CardTitle>
              {isSuperAdmin && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  onClick={() => setShowNewForm((v) => !v)}
                >
                  <Plus className="mr-1 h-3 w-3" />
                  New
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {showNewForm && isSuperAdmin && (
              <form onSubmit={handleCreateFlag} className="rounded-md border p-2.5 space-y-2 bg-muted/30">
                <Input
                  value={newKey}
                  onChange={(e) => setNewKey(e.target.value)}
                  placeholder="flag_key (e.g. cycle_pdf_export)"
                  className="h-8 text-xs font-mono"
                  required
                />
                <Input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Display name"
                  className="h-8 text-xs"
                  required
                />
                <Input
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Short description"
                  className="h-8 text-xs"
                />
                <Button type="submit" size="sm" className="h-7 w-full text-xs" disabled={saving}>
                  Create Flag (Internal Testers)
                </Button>
              </form>
            )}

            {flags.map((flag) => {
              const selected = flag.key === activeFlag?.key;
              return (
                <button
                  key={flag.key}
                  type="button"
                  onClick={() => setSelectedKey(flag.key)}
                  className={`w-full text-left rounded-md border p-2.5 transition-colors ${
                    selected ? 'border-primary bg-primary/5' : 'hover:bg-muted/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">{flag.name}</span>
                    <Badge variant="outline" className="text-[10px]">
                      {flag.strategy === 'percentage'
                        ? `${flag.percentage}%`
                        : STRATEGY_LABELS[flag.strategy]}
                    </Badge>
                  </div>
                  <p className="text-[10px] font-mono text-muted-foreground mt-0.5">
                    {flag.key}
                  </p>
                </button>
              );
            })}
          </CardContent>
        </Card>

        {/* Flag Editor & Simulator */}
        {activeFlag && (
          <Card className="lg:col-span-8">
            <CardHeader>
              <CardTitle className="text-base">{activeFlag.name}</CardTitle>
              <CardDescription className="text-xs">{activeFlag.description}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <form onSubmit={handleSaveCurrent} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Rollout Audience Target</Label>
                    <Select
                      value={strategy}
                      disabled={!isSuperAdmin}
                      onValueChange={(v) => setStrategy(v as FeatureRolloutStrategy)}
                    >
                      <SelectTrigger className="h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="disabled">Disabled (0%)</SelectItem>
                        <SelectItem value="internal_testers">Internal Testers</SelectItem>
                        <SelectItem value="selected_groups">Selected Groups</SelectItem>
                        <SelectItem value="percentage">Small Percentage of Users</SelectItem>
                        <SelectItem value="everyone">Everyone (100%)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {strategy === 'percentage' && (
                    <div className="space-y-1.5">
                      <Label className="text-xs">User Rollout Percentage (0–100%)</Label>
                      <Input
                        type="number"
                        min={0}
                        max={100}
                        disabled={!isSuperAdmin}
                        value={percentage}
                        onChange={(e) => setPercentage(e.target.value)}
                        className="h-9"
                      />
                    </div>
                  )}
                </div>

                {strategy === 'selected_groups' && (
                  <div className="rounded-lg border p-3 space-y-2 bg-muted/20">
                    <Label className="text-xs">Select Groups to Enable</Label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-36 overflow-y-auto">
                      {groups.map((g) => {
                        const checked = targetGroupIds.includes(g.id);
                        return (
                          <label key={g.id} className="flex items-center gap-2 text-xs cursor-pointer">
                            <Checkbox
                              checked={checked}
                              disabled={!isSuperAdmin}
                              onCheckedChange={(isChecked) => {
                                setTargetGroupIds((prev) =>
                                  isChecked
                                    ? Array.from(new Set([...prev, g.id]))
                                    : prev.filter((id) => id !== g.id)
                                );
                              }}
                            />
                            <span className="truncate">{g.name}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                {strategy === 'internal_testers' && (
                  <div className="space-y-1.5">
                    <Label className="text-xs">
                      Additional Internal Tester Emails (comma-separated; Platform Admins are always included)
                    </Label>
                    <Input
                      disabled={!isSuperAdmin}
                      value={testerEmailsRaw}
                      onChange={(e) => setTesterEmailsRaw(e.target.value)}
                      placeholder="qa@sabispend.com, beta@sabispend.com"
                      className="h-9"
                    />
                  </div>
                )}

                {activeFlag.updatedAt && (
                  <p className="text-[11px] text-muted-foreground">
                    Last updated {formatAdminDateTime(activeFlag.updatedAt)} by{' '}
                    {activeFlag.updatedBy || 'admin'}
                  </p>
                )}

                {isSuperAdmin && (
                  <div className="flex flex-wrap gap-2">
                    <Input
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="Optional rollout audit note..."
                      className="h-9 flex-1 min-w-[200px]"
                    />
                    <Button type="submit" size="sm" disabled={saving}>
                      {saving ? (
                        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Save className="mr-1.5 h-3.5 w-3.5" />
                      )}
                      Save Rollout Rule
                    </Button>
                  </div>
                )}
              </form>

              {/* Live Evaluation Simulator */}
              <div className="rounded-lg border p-3.5 space-y-3 bg-muted/20">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold flex items-center gap-1.5">
                    <FlaskConical className="h-3.5 w-3.5 text-primary" />
                    Test Rollout Evaluation
                  </span>
                  {previewEvaluation && (
                    <Badge variant={previewEvaluation.enabled ? 'default' : 'secondary'}>
                      {previewEvaluation.enabled ? 'ENABLED' : 'DISABLED'}
                    </Badge>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <Select value={simUserId} onValueChange={setSimUserId}>
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue placeholder="Test user..." />
                    </SelectTrigger>
                    <SelectContent>
                      {users.slice(0, 20).map((u) => (
                        <SelectItem key={u.id} value={u.id}>
                          {u.display_name || u.id.slice(0, 8)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select value={simGroupId || 'none'} onValueChange={(v) => setSimGroupId(v === 'none' ? '' : v)}>
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue placeholder="Test group..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">No Group</SelectItem>
                      {groups.slice(0, 20).map((g) => (
                        <SelectItem key={g.id} value={g.id}>
                          {g.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <label className="flex items-center gap-2 text-xs px-2">
                    <Checkbox
                      checked={simIsAdmin}
                      onCheckedChange={(v) => setSimIsAdmin(Boolean(v))}
                    />
                    Internal Tester / Admin
                  </label>
                </div>
                {previewEvaluation && (
                  <p className="text-[11px] text-muted-foreground">
                    Evaluation result: {previewEvaluation.reason}
                  </p>
                )}
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
