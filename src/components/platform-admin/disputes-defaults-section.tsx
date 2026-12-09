'use client';

import * as React from 'react';
import Link from 'next/link';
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
import { recordPlatformDisputeAction } from '@/app/platform-admin/actions';
import type { PlatformControlCentreSnapshot } from '@/lib/platform-admin/data';
import type { PlatformAdminRole } from '@/lib/platform-admin/auth';
import { formatAdminDate } from '@/lib/platform-admin/format';
import { MigrationNotice } from '@/components/platform-admin/trust-and-support-sections';
import { AlertTriangle, Loader2, Plus, Scale, Search, ShieldCheck } from 'lucide-react';

interface DisputesDefaultsSectionProps {
  snapshot: PlatformControlCentreSnapshot;
  adminRole: PlatformAdminRole;
  initialQuery?: string;
  initialFilter?: string;
}

const DISPUTE_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'under_review', label: 'Under Review' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'awaiting_info', label: 'Awaiting Info' },
  { id: 'partially_resolved', label: 'Partially Resolved' },
  { id: 'escalated', label: 'Escalated' },
  { id: 'resolved', label: 'Resolved' },
];

export function DisputesDefaultsSection({
  snapshot,
  adminRole,
  initialQuery = '',
  initialFilter = 'all',
}: DisputesDefaultsSectionProps) {
  const router = useRouter();
  const { toast } = useToast();

  const [query, setQuery] = React.useState(initialQuery);
  const [filter, setFilter] = React.useState(initialFilter);
  const [recordOpen, setRecordOpen] = React.useState(false);

  // Record Dispute Form State
  const [userId, setUserId] = React.useState(snapshot.users[0]?.id || '');
  const [groupId, setGroupId] = React.useState(snapshot.groups[0]?.id || '');
  const [disputeType, setDisputeType] = React.useState<
    'default_dispute' | 'missing_payment' | 'payout_dispute' | 'admin_conduct' | 'other'
  >('default_dispute');
  const [amountOutstanding, setAmountOutstanding] = React.useState('0');
  const [explanation, setExplanation] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  React.useEffect(() => {
    setFilter(initialFilter);
  }, [initialFilter]);

  const canOperate =
    adminRole === 'super_admin' || adminRole === 'support' || adminRole === 'finance_ops';

  const items = snapshot.disputesOps.items;
  const q = query.trim().toLowerCase();

  const filteredItems = items.filter((item) => {
    if (filter === 'unresolved' && item.normalizedStatus === 'resolved') return false;
    if (filter !== 'all' && filter !== 'unresolved' && item.normalizedStatus !== filter) {
      return false;
    }
    if (!q) return true;
    return (
      item.memberName.toLowerCase().includes(q) ||
      item.groupName.toLowerCase().includes(q) ||
      item.referenceCode.toLowerCase().includes(q) ||
      item.statusLabel.toLowerCase().includes(q)
    );
  });

  const unresolvedTotal = items
    .filter((i) => i.normalizedStatus !== 'resolved')
    .reduce((sum, i) => sum + i.amountOutstanding, 0);
  const underReviewCount = items.filter((i) => i.normalizedStatus === 'under_review').length;
  const overdueCount = items.filter((i) => i.normalizedStatus === 'overdue').length;
  const escalatedCount = items.filter((i) => i.normalizedStatus === 'escalated').length;

  const handleRecordDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const res = await recordPlatformDisputeAction({
      userId,
      groupId,
      disputeType,
      amountOutstanding: Number(amountOutstanding || 0),
      memberExplanation: explanation,
    });
    setSubmitting(false);

    if (res?.error) {
      toast({ variant: 'destructive', title: 'Could not record dispute', description: res.error });
      return;
    }

    toast({ title: `Dispute ${res.caseNumber} recorded` });
    setExplanation('');
    setAmountOutstanding('0');
    setRecordOpen(false);
    router.refresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-2xl font-bold flex items-center gap-2">
            <Scale className="h-6 w-6 text-primary" />
            Disputes &amp; Defaults Management
          </h1>
          <p className="text-sm text-muted-foreground">
            Platform-wide oversight of Ajo/Esusu defaults, member explanations, group admin actions, and documented resolutions.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-60">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search member, group, or ref..."
              className="pl-8 h-9"
            />
          </div>
          {canOperate && (
            <Button size="sm" onClick={() => setRecordOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" />
              Record Dispute
            </Button>
          )}
        </div>
      </div>

      {/* Platform Neutrality Guardrail */}
      <Card className="border-primary/20 bg-muted/20">
        <CardContent className="p-3.5 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-primary flex-shrink-0" />
            <span>
              <strong>Transparency &amp; Recordkeeping Policy:</strong> SabiSpend facilitates evidence review, communication, and documented group resolutions. The platform does not arbitrarily adjudicate private group disputes or guarantee member obligations.
            </span>
          </div>
          <Badge variant="outline">Recordkeeper</Badge>
        </CardContent>
      </Card>

      {!snapshot.disputesOps.disputeCasesTableReady && (
        <MigrationNotice tableName="dispute_cases" />
      )}

      {/* Summary Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs text-muted-foreground">Unresolved Outstanding</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-destructive">
              ₦{Math.round(unresolvedTotal).toLocaleString()}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs text-muted-foreground">Under Review</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{underReviewCount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs text-muted-foreground">Overdue Defaults</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-amber-600">{overdueCount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs text-muted-foreground">Escalated Disputes</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-destructive">{escalatedCount}</p>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-1.5">
        {DISPUTE_FILTERS.map((f) => (
          <Button
            key={f.id}
            type="button"
            size="sm"
            variant={filter === f.id ? 'default' : 'outline'}
            className="h-7 text-xs"
            onClick={() => setFilter(f.id)}
          >
            {f.label}
          </Button>
        ))}
      </div>

      {/* Disputes & Defaults Table */}
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Member</TableHead>
                <TableHead>Group</TableHead>
                <TableHead>Amount outstanding</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Recorded</TableHead>
                <TableHead className="text-right">Inspect</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredItems.map((item) => (
                <TableRow key={`${item.kind}-${item.id}`}>
                  <TableCell>
                    <Link
                      href={`/platform-admin/users/${item.userId}`}
                      className="font-medium text-sm hover:underline"
                    >
                      {item.memberName}
                    </Link>
                    <p className="text-[11px] font-mono text-muted-foreground">
                      {item.referenceCode} • {item.disputeType.replace(/_/g, ' ')}
                    </p>
                  </TableCell>
                  <TableCell>
                    <Link
                      href={`/platform-admin/groups/${item.groupId}`}
                      className="text-xs font-medium hover:underline"
                    >
                      {item.groupName}
                    </Link>
                  </TableCell>
                  <TableCell className="text-sm font-semibold">
                    ₦{Math.round(item.amountOutstanding).toLocaleString()}
                    {item.lateFee > 0 && (
                      <span className="block text-[11px] font-normal text-muted-foreground">
                        +₦{item.lateFee.toLocaleString()} late fee
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        item.normalizedStatus === 'resolved'
                          ? 'secondary'
                          : item.normalizedStatus === 'escalated' ||
                            item.normalizedStatus === 'overdue'
                          ? 'destructive'
                          : 'outline'
                      }
                    >
                      {item.statusLabel}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {formatAdminDate(item.createdAt)}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/platform-admin/disputes/${item.kind}/${item.id}`}>
                        Inspect
                      </Link>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {filteredItems.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-sm text-muted-foreground">
                    No defaults or disputes match the selected filter.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Record Dispute Dialog */}
      <Dialog open={recordOpen} onOpenChange={setRecordOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-amber-600" />
              Record a New Dispute
            </DialogTitle>
            <DialogDescription>
              Log a formal dispute for transparent evidence review without modifying historical ledger entries.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleRecordDispute} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Member</Label>
                <Select value={userId} onValueChange={setUserId}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {snapshot.users.slice(0, 100).map((u) => (
                      <SelectItem key={u.id} value={u.id}>
                        {u.display_name || 'Unnamed'}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Group</Label>
                <Select value={groupId} onValueChange={setGroupId}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {snapshot.groups.slice(0, 100).map((g) => (
                      <SelectItem key={g.id} value={g.id}>
                        {g.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Dispute Type</Label>
                <Select
                  value={disputeType}
                  onValueChange={(v) => setDisputeType(v as typeof disputeType)}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="default_dispute">Default Dispute</SelectItem>
                    <SelectItem value="missing_payment">Missing Payment</SelectItem>
                    <SelectItem value="payout_dispute">Payout Dispute</SelectItem>
                    <SelectItem value="admin_conduct">Group Admin Conduct</SelectItem>
                    <SelectItem value="other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="dsp-amount" className="text-xs">
                  Amount Outstanding (₦)
                </Label>
                <Input
                  id="dsp-amount"
                  type="number"
                  min={0}
                  value={amountOutstanding}
                  onChange={(e) => setAmountOutstanding(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="dsp-explanation" className="text-xs">
                Member Explanation / Dispute Details
              </Label>
              <Textarea
                id="dsp-explanation"
                rows={3}
                value={explanation}
                onChange={(e) => setExplanation(e.target.value)}
                placeholder="Document what the member or group administrator reported..."
                required
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setRecordOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                Record Dispute
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
