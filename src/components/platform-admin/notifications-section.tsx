'use client';

import * as React from 'react';
import Link from 'next/link';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import {
  approveAndDispatchBroadcastAction,
  manageVerificationCodeAdminAction,
  previewBroadcastAudienceAction,
  retryNotificationDeliveryAction,
  saveNotificationTemplateAction,
  submitBroadcastAnnouncementAction,
} from '@/app/platform-admin/actions';
import type { PlatformControlCentreSnapshot } from '@/lib/platform-admin/data';
import type { PlatformAdminRole } from '@/lib/platform-admin/auth';
import { formatAdminDateTime } from '@/lib/platform-admin/format';
import type {
  AffectedCriteriaOption,
  BroadcastAudienceType,
  BroadcastCategory,
  NotificationChannel,
} from '@/lib/platform-admin/notifications-ops';
import {
  extractTemplateVariables,
  renderNotificationTemplate,
} from '@/lib/platform-admin/notification-templates';
import {
  ConfirmReasonActionButton,
  MigrationNotice,
} from '@/components/platform-admin/trust-and-support-sections';
import {
  Activity,
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  Loader2,
  Megaphone,
  RefreshCw,
  Save,
  Search,
  Send,
  ShieldCheck,
  XCircle,
} from 'lucide-react';

interface NotificationsSectionProps {
  snapshot: PlatformControlCentreSnapshot;
  adminRole: PlatformAdminRole;
  initialQuery?: string;
  initialFilter?: string;
}

const BROADCAST_CATEGORIES: Array<{ id: BroadcastCategory; label: string; sampleTitle: string }> = [
  {
    id: 'scheduled_maintenance',
    label: 'Scheduled maintenance',
    sampleTitle: 'Scheduled Platform Maintenance Notice',
  },
  {
    id: 'feature_announcement',
    label: 'New feature announcement',
    sampleTitle: 'New Feature Available on SabiSpend',
  },
  {
    id: 'security_notification',
    label: 'Important security notification',
    sampleTitle: 'Important Account & Recovery Security Update',
  },
  {
    id: 'policy_update',
    label: 'Platform policy updates',
    sampleTitle: 'Updated SabiSpend Contribution & Payout Guidelines',
  },
  {
    id: 'operational_notice',
    label: 'Operational notice',
    sampleTitle: 'Important Operational Update from SabiSpend',
  },
];

const AFFECTED_CRITERIA_OPTIONS: Array<{ id: AffectedCriteriaOption; label: string }> = [
  { id: 'recovery_problems', label: 'Members with failed/revoked recovery credentials' },
  { id: 'pending_verification', label: 'Members with unverified phone numbers' },
  { id: 'suspended_or_restricted', label: 'Suspended or restricted accounts' },
  { id: 'open_disputes', label: 'Members with unresolved defaults/disputes' },
  { id: 'failed_invitations', label: 'Members linked to expired/declined invitations' },
];

export function NotificationsSection({
  snapshot,
  adminRole,
  initialQuery = '',
  initialFilter = 'all',
}: NotificationsSectionProps) {
  const router = useRouter();
  const { toast } = useToast();

  const canSupportMutate = adminRole === 'super_admin' || adminRole === 'support';
  const isSuperAdmin = adminRole === 'super_admin';
  const { deliveriesTableReady, broadcastsTableReady, templates, deliveryStats, deliveries, broadcasts } =
    snapshot.notificationsOps;

  // Tab A: Notification Templates State
  const [selectedTplKey, setSelectedTplKey] = React.useState(
    templates[0]?.key || 'payment_confirmation'
  );
  const selectedTemplate =
    templates.find((t) => t.key === selectedTplKey) || templates[0];

  const [tplName, setTplName] = React.useState(selectedTemplate?.name || '');
  const [tplChannel, setTplChannel] = React.useState<NotificationChannel>(
    selectedTemplate?.channel || 'in_app'
  );
  const [tplSubject, setTplSubject] = React.useState(selectedTemplate?.subject || '');
  const [tplBody, setTplBody] = React.useState(selectedTemplate?.body || '');
  const [tplActive, setTplActive] = React.useState(selectedTemplate?.isActive ?? true);
  const [tplVars, setTplVars] = React.useState<Record<string, string>>(
    selectedTemplate?.sampleVariables || {}
  );
  const [tplReason, setTplReason] = React.useState('');
  const [savingTpl, setSavingTpl] = React.useState(false);

  React.useEffect(() => {
    if (!selectedTemplate) return;
    setTplName(selectedTemplate.name);
    setTplChannel(selectedTemplate.channel);
    setTplSubject(selectedTemplate.subject);
    setTplBody(selectedTemplate.body);
    setTplActive(selectedTemplate.isActive);
    setTplVars(selectedTemplate.sampleVariables);
  }, [selectedTemplate]);

  const detectedVars = React.useMemo(
    () =>
      Array.from(
        new Set([
          ...(selectedTemplate?.variables || []),
          ...extractTemplateVariables(tplSubject),
          ...extractTemplateVariables(tplBody),
        ])
      ),
    [selectedTemplate, tplSubject, tplBody]
  );

  // Tab B: Delivery Monitoring State
  const [deliveryFilter, setDeliveryFilter] = React.useState(
    ['sent', 'delivered', 'failed', 'pending', 'retried'].includes(initialFilter)
      ? initialFilter
      : 'all'
  );
  const [deliveryQuery, setDeliveryQuery] = React.useState(initialQuery);

  React.useEffect(() => {
    setDeliveryQuery(initialQuery);
  }, [initialQuery]);

  const filteredDeliveries = deliveries.filter((d) => {
    if (deliveryFilter !== 'all' && d.status !== deliveryFilter) return false;
    const q = deliveryQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      d.recipientName.toLowerCase().includes(q) ||
      d.templateKey.toLowerCase().includes(q) ||
      d.channel.toLowerCase().includes(q) ||
      (d.providerMessageId || '').toLowerCase().includes(q) ||
      (d.errorMessage || '').toLowerCase().includes(q) ||
      d.renderedPreview.toLowerCase().includes(q)
    );
  });

  // Tab C: Broadcast Announcements State
  const [bcCategory, setBcCategory] = React.useState<BroadcastCategory>('scheduled_maintenance');
  const [bcTitle, setBcTitle] = React.useState('Scheduled Platform Maintenance Notice');
  const [bcChannel, setBcChannel] = React.useState<NotificationChannel>('in_app');
  const [bcAudienceType, setBcAudienceType] =
    React.useState<BroadcastAudienceType>('all_users');
  const [bcSelectedGroupIds, setBcSelectedGroupIds] = React.useState<string[]>([]);
  const [bcAffectedCriteria, setBcAffectedCriteria] = React.useState<AffectedCriteriaOption[]>([
    'recovery_problems',
  ]);
  const [bcMessageBody, setBcMessageBody] = React.useState(
    'Hello {{member_name}},\n\nSabiSpend will perform scheduled maintenance shortly. All existing contributions and group ledgers remain secure.'
  );

  const [bcPreview, setBcPreview] = React.useState<{
    totalCount: number;
    registeredCount: number;
    guestCount: number;
    sampleRecipients: Array<{
      id: string;
      displayName: string;
      accountType: 'Registered' | 'Guest';
      maskedPhone: string | null;
    }>;
  } | null>(null);
  const [loadingPreview, setLoadingPreview] = React.useState(false);
  const [confirmCountInput, setConfirmCountInput] = React.useState('');
  const [approvalChecked, setApprovalChecked] = React.useState(false);
  const [bcAuditReason, setBcAuditReason] = React.useState('');
  const [submittingBroadcast, setSubmittingBroadcast] = React.useState(false);

  // Pending approval confirmation modal/inline state
  const [approvingId, setApprovingId] = React.useState<string | null>(null);
  const [pendingConfirmCount, setPendingConfirmCount] = React.useState('');
  const [pendingApproveReason, setPendingApproveReason] = React.useState('');

  // Invalidate preview whenever audience selection changes
  React.useEffect(() => {
    setBcPreview(null);
    setConfirmCountInput('');
    setApprovalChecked(false);
  }, [bcAudienceType, bcSelectedGroupIds, bcAffectedCriteria]);

  async function handleSaveTemplate(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedTemplate) return;
    setSavingTpl(true);
    try {
      const res = await saveNotificationTemplateAction({
        key: selectedTemplate.key,
        name: tplName,
        channel: tplChannel,
        subject: tplSubject,
        body: tplBody,
        isActive: tplActive,
        reason: tplReason.trim() || `Updated ${selectedTemplate.key} notification template`,
      });
      if ('error' in res && res.error) {
        toast({ variant: 'destructive', title: 'Save failed', description: res.error });
        return;
      }
      setTplReason('');
      toast({
        title: `Saved template "${tplName}"`,
        description: 'Variables validated and persisted to central settings.',
      });
      router.refresh();
    } finally {
      setSavingTpl(false);
    }
  }

  async function handlePreviewBroadcast() {
    setLoadingPreview(true);
    try {
      const res = await previewBroadcastAudienceAction({
        audienceType: bcAudienceType,
        groupIds: bcSelectedGroupIds,
        affectedCriteria: bcAffectedCriteria,
      });
      if ('error' in res && res.error) {
        toast({ variant: 'destructive', title: 'Preview failed', description: res.error });
        return;
      }
      if ('preview' in res && res.preview) {
        setBcPreview(res.preview);
        toast({
          title: `Preview ready: ${res.preview.totalCount} matched recipient(s)`,
        });
      }
    } finally {
      setLoadingPreview(false);
    }
  }

  async function handleSubmitBroadcast(dispatchImmediately: boolean) {
    if (!bcPreview) return;
    setSubmittingBroadcast(true);
    try {
      const res = await submitBroadcastAnnouncementAction({
        title: bcTitle,
        category: bcCategory,
        audienceType: bcAudienceType,
        groupIds: bcSelectedGroupIds,
        affectedCriteria: bcAffectedCriteria,
        channel: bcChannel,
        messageBody: bcMessageBody,
        confirmedRecipientCount: Number(confirmCountInput),
        approvalChecked,
        dispatchImmediately,
        reason: bcAuditReason,
      });
      if ('error' in res && res.error) {
        toast({ variant: 'destructive', title: 'Broadcast blocked', description: res.error });
        return;
      }
      toast({
        title: res.dispatched
          ? `Broadcast dispatched to ${res.recipientCount} recipient(s)`
          : `Broadcast submitted for approval (${res.recipientCount} recipients)`,
      });
      setBcPreview(null);
      setConfirmCountInput('');
      setApprovalChecked(false);
      setBcAuditReason('');
      router.refresh();
    } finally {
      setSubmittingBroadcast(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-headline text-2xl font-bold">Notifications Management</h1>
        <p className="text-sm text-muted-foreground">
          Manage platform message templates with dynamic variables, monitor delivery status, and issue safeguarded broadcast announcements.
        </p>
      </div>

      {(!deliveriesTableReady || !broadcastsTableReady) && (
        <MigrationNotice tableName="notification_deliveries / broadcast_announcements (20261209_notifications_management.sql)" />
      )}

      <Tabs defaultValue="templates" className="space-y-4">
        <TabsList className="grid w-full grid-cols-3 h-auto gap-1">
          <TabsTrigger value="templates" className="text-xs gap-1.5 py-2">
            <FileText className="h-3.5 w-3.5" />
            A. Notification Templates
          </TabsTrigger>
          <TabsTrigger value="delivery" className="text-xs gap-1.5 py-2">
            <Activity className="h-3.5 w-3.5" />
            B. Delivery Monitoring ({deliveryStats.total})
          </TabsTrigger>
          <TabsTrigger value="broadcasts" className="text-xs gap-1.5 py-2">
            <Megaphone className="h-3.5 w-3.5" />
            C. Broadcast Announcements
          </TabsTrigger>
        </TabsList>

        {/* A. Notification Templates */}
        <TabsContent value="templates" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Template Selector List */}
            <Card className="lg:col-span-4">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Templates ({templates.length})</CardTitle>
                <CardDescription className="text-xs">
                  Select a platform notification template to customize and test variable rendering.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-1.5">
                {templates.map((tpl) => {
                  const selected = tpl.key === selectedTemplate?.key;
                  return (
                    <button
                      key={tpl.key}
                      type="button"
                      onClick={() => setSelectedTplKey(tpl.key)}
                      className={`w-full text-left rounded-md border p-2.5 transition-colors ${
                        selected
                          ? 'border-primary bg-primary/5'
                          : 'hover:bg-muted/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold">{tpl.name}</span>
                        <Badge variant="outline" className="text-[10px] uppercase">
                          {tpl.channel}
                        </Badge>
                      </div>
                      <p className="text-[11px] text-muted-foreground line-clamp-1 mt-0.5">
                        {tpl.description}
                      </p>
                    </button>
                  );
                })}
              </CardContent>
            </Card>

            {/* Editor + Variable Preview */}
            <Card className="lg:col-span-8">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">{selectedTemplate?.name}</CardTitle>
                    <CardDescription className="text-xs">
                      Supports automatic <code className="font-mono">{'{{variable}}'}</code> interpolation.
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <span>Active</span>
                    <Switch
                      checked={tplActive}
                      disabled={!canSupportMutate}
                      onCheckedChange={setTplActive}
                    />
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSaveTemplate} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Template Name</Label>
                      <Input
                        value={tplName}
                        onChange={(e) => setTplName(e.target.value)}
                        disabled={!canSupportMutate}
                        className="h-9"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Delivery Channel</Label>
                      <Select
                        value={tplChannel}
                        disabled={!canSupportMutate}
                        onValueChange={(v) => setTplChannel(v as NotificationChannel)}
                      >
                        <SelectTrigger className="h-9">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="in_app">In-App</SelectItem>
                          <SelectItem value="whatsapp">WhatsApp</SelectItem>
                          <SelectItem value="sms">SMS</SelectItem>
                          <SelectItem value="email">Email</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Subject / Headline</Label>
                    <Input
                      value={tplSubject}
                      onChange={(e) => setTplSubject(e.target.value)}
                      disabled={!canSupportMutate}
                      className="h-9"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Label className="text-xs">Message Template Body</Label>
                      <div className="flex flex-wrap gap-1">
                        {detectedVars.map((v) => (
                          <Button
                            key={v}
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-6 px-1.5 text-[10px] font-mono"
                            disabled={!canSupportMutate}
                            onClick={() =>
                              setTplBody((prev) => `${prev}${prev.endsWith(' ') ? '' : ' '}{{${v}}}`)
                            }
                          >
                            + {`{{${v}}}`}
                          </Button>
                        ))}
                      </div>
                    </div>
                    <Textarea
                      rows={5}
                      className="font-mono text-xs"
                      value={tplBody}
                      onChange={(e) => setTplBody(e.target.value)}
                      disabled={!canSupportMutate}
                    />
                  </div>

                  {/* Interactive Variable Values & Live Rendered Preview */}
                  <div className="rounded-lg border p-3.5 space-y-3 bg-muted/20">
                    <div className="flex items-center gap-1.5 text-xs font-semibold">
                      <Eye className="h-3.5 w-3.5 text-primary" />
                      Automatic Variable Preview
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {detectedVars.map((v) => (
                        <div key={v} className="space-y-1">
                          <Label className="text-[11px] font-mono">{`{{${v}}}`}</Label>
                          <Input
                            value={tplVars[v] || ''}
                            onChange={(e) =>
                              setTplVars((prev) => ({ ...prev, [v]: e.target.value }))
                            }
                            placeholder={`Sample ${v}...`}
                            className="h-7 text-xs"
                          />
                        </div>
                      ))}
                    </div>
                    <div className="rounded-md border bg-background p-3 space-y-1.5">
                      <p className="text-xs font-semibold">
                        {renderNotificationTemplate(tplSubject, tplVars)}
                      </p>
                      <pre className="text-xs whitespace-pre-wrap font-sans text-muted-foreground">
                        {renderNotificationTemplate(tplBody, tplVars)}
                      </pre>
                    </div>
                  </div>

                  {selectedTemplate?.updatedAt && (
                    <p className="text-[11px] text-muted-foreground">
                      Last updated {formatAdminDateTime(selectedTemplate.updatedAt)} by{' '}
                      {selectedTemplate.updatedBy || 'admin'}
                    </p>
                  )}

                  {canSupportMutate && (
                    <div className="flex flex-wrap gap-2">
                      <Input
                        value={tplReason}
                        onChange={(e) => setTplReason(e.target.value)}
                        placeholder="Optional audit note (defaults to template update)..."
                        className="h-9 flex-1 min-w-[200px]"
                      />
                      <Button type="submit" size="sm" disabled={savingTpl}>
                        {savingTpl ? (
                          <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Save className="mr-1.5 h-3.5 w-3.5" />
                        )}
                        Save Template
                      </Button>
                    </div>
                  )}
                </form>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* B. Delivery Monitoring */}
        <TabsContent value="delivery" className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { id: 'all', label: 'Total Logged', value: deliveryStats.total, icon: Bell },
              { id: 'sent', label: 'Sent', value: deliveryStats.sent, icon: Send },
              {
                id: 'delivered',
                label: 'Delivered*',
                value: deliveryStats.delivered,
                icon: CheckCircle2,
              },
              { id: 'failed', label: 'Failed', value: deliveryStats.failed, icon: XCircle },
              { id: 'pending', label: 'Pending', value: deliveryStats.pending, icon: Clock },
              { id: 'retried', label: 'Retried', value: deliveryStats.retried, icon: RefreshCw },
            ].map((stat) => {
              const Icon = stat.icon;
              return (
                <button
                  key={stat.id}
                  type="button"
                  onClick={() => setDeliveryFilter(stat.id)}
                  className="text-left"
                >
                  <Card className={deliveryFilter === stat.id ? 'border-primary' : undefined}>
                    <CardContent className="p-3.5">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>{stat.label}</span>
                        <Icon className="h-3.5 w-3.5" />
                      </div>
                      <p className="mt-1 text-2xl font-bold">{stat.value}</p>
                    </CardContent>
                  </Card>
                </button>
              );
            })}
          </div>

          <p className="text-[11px] text-muted-foreground">
            * Delivered status reflects channels/providers that support delivery confirmation (e.g., in-app receipts or verified verification codes).
          </p>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[240px] max-w-md">
              <Search className="h-4 w-4 text-muted-foreground absolute left-2.5 top-2.5" />
              <Input
                value={deliveryQuery}
                onChange={(e) => setDeliveryQuery(e.target.value)}
                placeholder="Search recipient, template, channel, reference, or error..."
                className="pl-8 h-9"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {['all', 'sent', 'delivered', 'failed', 'pending', 'retried'].map((st) => (
                <Button
                  key={st}
                  type="button"
                  size="sm"
                  variant={deliveryFilter === st ? 'default' : 'outline'}
                  className="h-7 text-xs capitalize"
                  onClick={() => setDeliveryFilter(st)}
                >
                  {st}
                </Button>
              ))}
            </div>
          </div>

          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Recipient</TableHead>
                    <TableHead>Template &amp; Channel</TableHead>
                    <TableHead>Message Preview</TableHead>
                    <TableHead>Status &amp; Retries</TableHead>
                    <TableHead>Timestamp</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredDeliveries.map((d) => (
                    <TableRow key={d.id}>
                      <TableCell>
                        {d.userId ? (
                          <Link
                            href={`/platform-admin/users/${d.userId}`}
                            className="text-sm font-medium hover:underline block"
                          >
                            {d.recipientName}
                          </Link>
                        ) : (
                          <span className="text-sm font-medium block">{d.recipientName}</span>
                        )}
                        {d.maskedContact && (
                          <span className="text-[11px] font-mono text-muted-foreground">
                            {d.maskedContact}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">
                        <p className="font-mono">{d.templateKey}</p>
                        <Badge variant="outline" className="text-[10px] uppercase mt-0.5">
                          {d.channel}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs max-w-[260px]">
                        <p className="truncate">{d.renderedPreview}</p>
                        {d.errorMessage && (
                          <p className="text-[11px] text-destructive truncate">{d.errorMessage}</p>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">
                        <Badge
                          variant={
                            d.status === 'failed'
                              ? 'destructive'
                              : d.status === 'delivered'
                                ? 'default'
                                : 'secondary'
                          }
                          className="capitalize"
                        >
                          {d.status}
                        </Badge>
                        {d.retryCount > 0 && (
                          <p className="text-[10px] text-muted-foreground mt-0.5">
                            Retries: {d.retryCount}
                          </p>
                        )}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatAdminDateTime(d.createdAt)}
                      </TableCell>
                      <TableCell className="text-right space-x-1.5">
                        {d.source === 'delivery_log' &&
                          (d.status === 'failed' || d.status === 'pending') &&
                          canSupportMutate && (
                            <ConfirmReasonActionButton
                              triggerLabel="Retry"
                              variant="outline"
                              title="Retry failed or pending notification?"
                              description="Queues this delivery for another dispatch attempt and increments retry_count."
                              actionLabel="Retry Delivery"
                              onConfirm={async (reason) => {
                                const res = await retryNotificationDeliveryAction({
                                  deliveryId: d.id,
                                  reason,
                                });
                                if (res?.error) {
                                  toast({
                                    variant: 'destructive',
                                    title: 'Error',
                                    description: res.error,
                                  });
                                } else {
                                  toast({ title: 'Notification queued for retry' });
                                  router.refresh();
                                }
                              }}
                            />
                          )}

                        {d.source === 'verification_code' &&
                          d.otpCodeId &&
                          d.otpRawStatus === 'pending_admin_dispatch' &&
                          canSupportMutate && (
                            <ConfirmReasonActionButton
                              triggerLabel="Mark Sent"
                              variant="outline"
                              title="Confirm verification code dispatched?"
                              description="Updates the challenge status to sent (raw OTP code is hashed and never stored in plaintext)."
                              actionLabel="Mark Sent"
                              onConfirm={async (reason) => {
                                const res = await manageVerificationCodeAdminAction({
                                  codeId: d.otpCodeId!,
                                  userId: d.userId || '',
                                  nextStatus: 'sent',
                                  reason,
                                });
                                if (res?.error) {
                                  toast({
                                    variant: 'destructive',
                                    title: 'Error',
                                    description: res.error,
                                  });
                                } else {
                                  toast({ title: 'OTP dispatch marked sent' });
                                  router.refresh();
                                }
                              }}
                            />
                          )}

                        {d.source === 'verification_code' &&
                          d.otpCodeId &&
                          (d.otpRawStatus === 'locked' ||
                            d.otpRawStatus === 'pending_admin_dispatch') &&
                          canSupportMutate && (
                            <ConfirmReasonActionButton
                              triggerLabel="Clear"
                              title="Supersede verification challenge?"
                              description="Clears a locked or stale OTP challenge so the member can request a fresh verification code."
                              actionLabel="Supersede Challenge"
                              onConfirm={async (reason) => {
                                const res = await manageVerificationCodeAdminAction({
                                  codeId: d.otpCodeId!,
                                  userId: d.userId || '',
                                  nextStatus: 'superseded',
                                  reason,
                                });
                                if (res?.error) {
                                  toast({
                                    variant: 'destructive',
                                    title: 'Error',
                                    description: res.error,
                                  });
                                } else {
                                  toast({ title: 'Verification challenge cleared' });
                                  router.refresh();
                                }
                              }}
                            />
                          )}
                      </TableCell>
                    </TableRow>
                  ))}
                  {filteredDeliveries.length === 0 && (
                    <TableRow>
                      <TableCell
                        colSpan={6}
                        className="text-center py-8 text-sm text-muted-foreground"
                      >
                        No notification deliveries match the selected filter.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* C. Broadcast Announcements */}
        <TabsContent value="broadcasts" className="space-y-6">
          {canSupportMutate && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Megaphone className="h-4 w-4 text-primary" />
                  Compose Broadcast Announcement
                </CardTitle>
                <CardDescription className="text-xs">
                  Safeguarded 3-step workflow: target audience &rarr; preview &amp; verify exact recipient count &rarr; confirm count &amp; approve before dispatch.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Announcement Category</Label>
                    <Select
                      value={bcCategory}
                      onValueChange={(v) => {
                        const cat = v as BroadcastCategory;
                        setBcCategory(cat);
                        const match = BROADCAST_CATEGORIES.find((c) => c.id === cat);
                        if (match) setBcTitle(match.sampleTitle);
                      }}
                    >
                      <SelectTrigger className="h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {BROADCAST_CATEGORIES.map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Target Audience</Label>
                    <Select
                      value={bcAudienceType}
                      onValueChange={(v) => setBcAudienceType(v as BroadcastAudienceType)}
                    >
                      <SelectTrigger className="h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all_users">All users</SelectItem>
                        <SelectItem value="registered_users">Registered users</SelectItem>
                        <SelectItem value="guest_users">Guest users</SelectItem>
                        <SelectItem value="selected_groups">Selected groups</SelectItem>
                        <SelectItem value="affected_users">Affected users</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Channel</Label>
                    <Select
                      value={bcChannel}
                      onValueChange={(v) => setBcChannel(v as NotificationChannel)}
                    >
                      <SelectTrigger className="h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="in_app">In-App Notification</SelectItem>
                        <SelectItem value="email">Email</SelectItem>
                        <SelectItem value="sms">SMS</SelectItem>
                        <SelectItem value="whatsapp">WhatsApp</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {bcAudienceType === 'selected_groups' && (
                  <div className="rounded-lg border p-3 space-y-2 bg-muted/20">
                    <Label className="text-xs">Select Target Groups</Label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-40 overflow-y-auto">
                      {snapshot.groups.map((g) => {
                        const checked = bcSelectedGroupIds.includes(g.id);
                        return (
                          <label
                            key={g.id}
                            className="flex items-center gap-2 text-xs cursor-pointer"
                          >
                            <Checkbox
                              checked={checked}
                              onCheckedChange={(isChecked) => {
                                setBcSelectedGroupIds((prev) =>
                                  isChecked
                                    ? Array.from(new Set([...prev, g.id]))
                                    : prev.filter((id) => id !== g.id)
                                );
                              }}
                            />
                            <span className="truncate">
                              {g.name} ({g.memberCount})
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                {bcAudienceType === 'affected_users' && (
                  <div className="rounded-lg border p-3 space-y-2 bg-muted/20">
                    <Label className="text-xs">Affected User Criteria</Label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {AFFECTED_CRITERIA_OPTIONS.map((crit) => {
                        const checked = bcAffectedCriteria.includes(crit.id);
                        return (
                          <label
                            key={crit.id}
                            className="flex items-center gap-2 text-xs cursor-pointer"
                          >
                            <Checkbox
                              checked={checked}
                              onCheckedChange={(isChecked) => {
                                setBcAffectedCriteria((prev) =>
                                  isChecked
                                    ? Array.from(new Set([...prev, crit.id]))
                                    : prev.filter((id) => id !== crit.id)
                                );
                              }}
                            />
                            {crit.label}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label className="text-xs">Announcement Title</Label>
                  <Input
                    value={bcTitle}
                    onChange={(e) => setBcTitle(e.target.value)}
                    className="h-9"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">
                    Message Body (supports <code className="font-mono">{'{{member_name}}'}</code>)
                  </Label>
                  <Textarea
                    rows={4}
                    value={bcMessageBody}
                    onChange={(e) => setBcMessageBody(e.target.value)}
                  />
                </div>

                {/* Step 2: Preview & Exact Recipient Count Gate */}
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handlePreviewBroadcast}
                    disabled={loadingPreview}
                  >
                    {loadingPreview ? (
                      <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Eye className="mr-1.5 h-3.5 w-3.5" />
                    )}
                    1. Preview Message &amp; Count Recipients
                  </Button>
                </div>

                {bcPreview && (
                  <div className="rounded-lg border border-amber-500/40 bg-amber-50/40 dark:bg-amber-950/15 p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold flex items-center gap-1.5">
                        <AlertTriangle className="h-4 w-4 text-amber-600" />
                        2. Broadcast Preview &amp; Recipient Confirmation
                      </span>
                      <Badge variant="default">
                        Matched Recipients: {bcPreview.totalCount} (
                        {bcPreview.registeredCount} Registered / {bcPreview.guestCount} Guest)
                      </Badge>
                    </div>

                    <div className="rounded-md border bg-background p-3 space-y-1">
                      <p className="text-xs font-semibold">{bcTitle}</p>
                      <pre className="text-xs whitespace-pre-wrap font-sans text-muted-foreground">
                        {renderNotificationTemplate(bcMessageBody, {
                          member_name:
                            bcPreview.sampleRecipients[0]?.displayName || 'Member',
                        })}
                      </pre>
                    </div>

                    {bcPreview.sampleRecipients.length > 0 && (
                      <div className="text-xs space-y-1">
                        <p className="font-medium text-muted-foreground">
                          Sample matched recipients:
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {bcPreview.sampleRecipients.map((r) => (
                            <Badge key={r.id} variant="outline" className="text-[11px]">
                              {r.displayName} ({r.accountType}
                              {r.maskedPhone ? ` • ${r.maskedPhone}` : ''})
                            </Badge>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Step 3: Mandatory Confirmation Inputs */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t">
                      <div className="space-y-1.5">
                        <Label className="text-xs">
                          Confirm exact recipient count (type{' '}
                          <span className="font-mono font-bold">{bcPreview.totalCount}</span>)
                        </Label>
                        <Input
                          type="number"
                          value={confirmCountInput}
                          onChange={(e) => setConfirmCountInput(e.target.value)}
                          placeholder={`Enter ${bcPreview.totalCount}`}
                          className="h-9"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs">Operational Audit Reason</Label>
                        <Input
                          value={bcAuditReason}
                          onChange={(e) => setBcAuditReason(e.target.value)}
                          placeholder="e.g., Scheduled DB maintenance window notice..."
                          className="h-9"
                        />
                      </div>
                    </div>

                    <label className="flex items-center gap-2 text-xs cursor-pointer">
                      <Checkbox
                        checked={approvalChecked}
                        onCheckedChange={(v) => setApprovalChecked(Boolean(v))}
                      />
                      <span>
                        I have verified the message preview above and confirm dispatching this broadcast to{' '}
                        <strong>{bcPreview.totalCount}</strong> recipient(s).
                      </span>
                    </label>

                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={
                          submittingBroadcast ||
                          !approvalChecked ||
                          confirmCountInput.trim() !== String(bcPreview.totalCount) ||
                          bcAuditReason.trim().length < 3 ||
                          bcPreview.totalCount === 0
                        }
                        onClick={() => handleSubmitBroadcast(false)}
                      >
                        Submit for Super Admin Approval
                      </Button>
                      {isSuperAdmin && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={
                            submittingBroadcast ||
                            !approvalChecked ||
                            confirmCountInput.trim() !== String(bcPreview.totalCount) ||
                            bcAuditReason.trim().length < 3 ||
                            bcPreview.totalCount === 0
                          }
                          onClick={() => handleSubmitBroadcast(true)}
                        >
                          {submittingBroadcast ? (
                            <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <ShieldCheck className="mr-1.5 h-3.5 w-3.5" />
                          )}
                          Approve &amp; Dispatch Now
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Broadcast History & Pending Approvals */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Broadcast Announcements History ({broadcasts.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Announcement</TableHead>
                    <TableHead>Audience &amp; Channel</TableHead>
                    <TableHead>Recipients</TableHead>
                    <TableHead>Status &amp; Approval</TableHead>
                    <TableHead>Created</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {broadcasts.map((b) => (
                    <TableRow key={b.id}>
                      <TableCell>
                        <p className="text-sm font-medium">{b.title}</p>
                        <p className="text-xs text-muted-foreground truncate max-w-[260px]">
                          {b.messageBody}
                        </p>
                      </TableCell>
                      <TableCell className="text-xs">
                        <p className="capitalize">{b.audienceType.replace(/_/g, ' ')}</p>
                        <Badge variant="outline" className="text-[10px] uppercase mt-0.5">
                          {b.channel}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs font-semibold">
                        {b.confirmedRecipientCount ?? b.estimatedRecipientCount}
                      </TableCell>
                      <TableCell className="text-xs">
                        <Badge
                          variant={b.status === 'sent' ? 'default' : 'secondary'}
                          className="capitalize"
                        >
                          {b.status.replace(/_/g, ' ')}
                        </Badge>
                        {b.approvedByEmail && (
                          <p className="text-[10px] text-muted-foreground mt-0.5">
                            By {b.approvedByEmail}
                          </p>
                        )}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatAdminDateTime(b.createdAt)}
                      </TableCell>
                      <TableCell className="text-right">
                        {b.status === 'pending_approval' && isSuperAdmin && (
                          approvingId === b.id ? (
                            <div className="space-y-1.5 text-left min-w-[210px]">
                              <Input
                                type="number"
                                placeholder={`Confirm count (${b.estimatedRecipientCount})`}
                                value={pendingConfirmCount}
                                onChange={(e) => setPendingConfirmCount(e.target.value)}
                                className="h-7 text-xs"
                              />
                              <Input
                                placeholder="Approval reason..."
                                value={pendingApproveReason}
                                onChange={(e) => setPendingApproveReason(e.target.value)}
                                className="h-7 text-xs"
                              />
                              <div className="flex gap-1">
                                <Button
                                  size="sm"
                                  className="h-7 text-xs"
                                  onClick={async () => {
                                    const res = await approveAndDispatchBroadcastAction({
                                      broadcastId: b.id,
                                      confirmedRecipientCount: Number(pendingConfirmCount),
                                      reason: pendingApproveReason,
                                    });
                                    if ('error' in res && res.error) {
                                      toast({
                                        variant: 'destructive',
                                        title: 'Error',
                                        description: res.error,
                                      });
                                    } else {
                                      toast({
                                        title: `Approved and sent to ${res.recipientCount} recipient(s)`,
                                      });
                                      setApprovingId(null);
                                      setPendingConfirmCount('');
                                      setPendingApproveReason('');
                                      router.refresh();
                                    }
                                  }}
                                >
                                  Send
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 text-xs"
                                  onClick={() => setApprovingId(null)}
                                >
                                  Cancel
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs"
                              onClick={() => {
                                setApprovingId(b.id);
                                setPendingConfirmCount('');
                                setPendingApproveReason('');
                              }}
                            >
                              Approve &amp; Send
                            </Button>
                          )
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                  {broadcasts.length === 0 && (
                    <TableRow>
                      <TableCell
                        colSpan={6}
                        className="text-center py-8 text-sm text-muted-foreground"
                      >
                        No broadcast announcements recorded yet.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
