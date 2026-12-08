'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import type {
  ContributionMonitorItem,
  FinancialAdjustmentRecord,
  PayoutLifecycleStatus,
  PayoutMonitorItem,
} from '@/lib/platform-admin/financial-ops';
import type { PlatformAdminRole } from '@/lib/platform-admin/auth';
import { reviewFinancialAdjustmentAction } from '@/app/platform-admin/actions';
import { Landmark, Lock, Search } from 'lucide-react';

interface FinancialOperationsSectionProps {
  contributionsMonitor: ContributionMonitorItem[];
  payoutMonitor: PayoutMonitorItem[];
  adjustmentsTableReady: boolean;
  adjustments: FinancialAdjustmentRecord[];
  adminRole: PlatformAdminRole;
  initialQuery?: string;
  initialFilter?: string;
}

const CONTRIBUTION_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Pending' },
  { id: 'submitted', label: 'Submitted' },
  { id: 'awaiting_verification', label: 'Awaiting verification' },
  { id: 'partial', label: 'Partially paid' },
  { id: 'confirmed', label: 'Confirmed' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'disputed', label: 'Disputed' },
];

const PAYOUT_STATUS_FILTERS: Array<{ id: string; label: string }> = [
  { id: 'all', label: 'All payouts' },
  { id: 'Scheduled', label: 'Scheduled' },
  { id: 'Awaiting full funding', label: 'Awaiting full funding' },
  { id: 'Ready for authorisation', label: 'Ready for authorisation' },
  { id: 'Processing', label: 'Processing' },
  { id: 'Awaiting recipient confirmation', label: 'Awaiting recipient confirmation' },
  { id: 'Completed', label: 'Completed' },
  { id: 'Disputed', label: 'Disputed' },
  { id: 'Cancelled', label: 'Cancelled' },
];

function formatNaira(amount: number) {
  return `₦${Math.round(amount).toLocaleString()}`;
}

export function FinancialOperationsSection({
  contributionsMonitor,
  payoutMonitor,
  adjustmentsTableReady,
  adjustments,
  adminRole,
  initialQuery = '',
  initialFilter = 'all',
}: FinancialOperationsSectionProps) {
  const router = useRouter();
  const { toast } = useToast();

  const defaultTab =
    initialFilter === 'payouts'
      ? 'payouts'
      : initialFilter === 'adjustments'
      ? 'adjustments'
      : 'contributions';

  const [activeTab, setActiveTab] = React.useState(defaultTab);
  const [query, setQuery] = React.useState(initialQuery);
  const [contribFilter, setContribFilter] = React.useState(
    CONTRIBUTION_FILTERS.some((f) => f.id === initialFilter)
      ? initialFilter
      : initialFilter === 'pending'
      ? 'awaiting_verification'
      : 'all'
  );
  const [payoutFilter, setPayoutFilter] = React.useState<string>('all');
  const canApproveAdjustments = adminRole === 'super_admin' || adminRole === 'finance_ops';

  React.useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  const q = query.trim().toLowerCase();

  const filteredContributions = contributionsMonitor.filter((item) => {
    if (contribFilter === 'pending' && !item.filterFlags.pending) return false;
    if (contribFilter === 'submitted' && !item.filterFlags.submitted) return false;
    if (contribFilter === 'awaiting_verification' && !item.filterFlags.awaitingVerification)
      return false;
    if (contribFilter === 'partial' && !item.filterFlags.partial) return false;
    if (contribFilter === 'confirmed' && !item.filterFlags.confirmed) return false;
    if (contribFilter === 'overdue' && !item.filterFlags.overdue) return false;
    if (contribFilter === 'disputed' && !item.filterFlags.disputed) return false;

    if (!q) return true;
    return (
      item.memberName.toLowerCase().includes(q) ||
      item.groupName.toLowerCase().includes(q) ||
      item.id.toLowerCase().includes(q) ||
      item.cycleOrPlanId.toLowerCase().includes(q) ||
      (item.latestReference || '').toLowerCase().includes(q)
    );
  });

  const filteredPayouts = payoutMonitor.filter((item) => {
    if (payoutFilter !== 'all' && item.payoutStatus !== (payoutFilter as PayoutLifecycleStatus)) {
      return false;
    }
    if (!q) return true;
    return (
      item.recipientName.toLowerCase().includes(q) ||
      item.groupName.toLowerCase().includes(q) ||
      item.cycleOrPlanId.toLowerCase().includes(q) ||
      (item.payoutReference || '').toLowerCase().includes(q)
    );
  });

  const pendingAdjustmentsCount = adjustments.filter((a) => a.status === 'pending_approval').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-2xl font-bold flex items-center gap-2">
            <Landmark className="h-6 w-6 text-primary" />
            Financial Operations Centre
          </h1>
          <p className="text-sm text-muted-foreground">
            Trace contributions from member to cycle &amp; payment claim, monitor payout transfers separately from collections, and process controlled adjustments without rewriting historical records.
          </p>
        </div>

        <div className="relative w-72">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search member, group, cycle ID, ref..."
            className="pl-8 h-9"
          />
        </div>
      </div>

      <Card className="border-primary/20 bg-muted/20">
        <CardContent className="p-3.5 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-primary flex-shrink-0" />
            <span>
              <strong>Financial Integrity Guard:</strong> Original contribution and payout records are immutable. Discrepancies are resolved via investigation notes and two-step controlled adjustment records.
            </span>
          </div>
          <Badge variant="outline">Immutable Ledger</Badge>
        </CardContent>
      </Card>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="flex flex-wrap h-auto gap-1 justify-start">
          <TabsTrigger value="contributions">
            A. Contributions Monitor ({contributionsMonitor.length})
          </TabsTrigger>
          <TabsTrigger value="payouts">
            B. Payout Monitor ({payoutMonitor.length})
          </TabsTrigger>
          <TabsTrigger value="adjustments">
            C. Controlled Adjustments ({pendingAdjustmentsCount} pending)
          </TabsTrigger>
        </TabsList>

        {/* A. Contributions Monitor */}
        <TabsContent value="contributions" className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {CONTRIBUTION_FILTERS.map((f) => (
              <Button
                key={f.id}
                type="button"
                size="sm"
                variant={contribFilter === f.id ? 'default' : 'outline'}
                className="h-7 text-xs"
                onClick={() => setContribFilter(f.id)}
              >
                {f.label}
              </Button>
            ))}
          </div>

          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Member</TableHead>
                    <TableHead>Group</TableHead>
                    <TableHead>Expected</TableHead>
                    <TableHead>Submitted</TableHead>
                    <TableHead>Confirmed</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Investigate</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredContributions.map((item) => (
                    <TableRow key={`${item.source}-${item.id}`}>
                      <TableCell>
                        <Link
                          href={`/platform-admin/users/${item.userId}`}
                          className="font-medium text-sm hover:underline"
                        >
                          {item.memberName}
                        </Link>
                        <p className="text-[11px] text-muted-foreground">
                          {item.roundOrPeriodLabel}
                          {item.latestReference ? ` • Ref: ${item.latestReference}` : ''}
                        </p>
                      </TableCell>
                      <TableCell className="text-xs">
                        <Link
                          href={`/platform-admin/groups/${item.groupId}`}
                          className="hover:underline font-medium"
                        >
                          {item.groupName}
                        </Link>
                      </TableCell>
                      <TableCell className="text-xs font-medium">
                        {formatNaira(item.expected)}
                      </TableCell>
                      <TableCell className="text-xs">
                        {formatNaira(item.submitted)}
                      </TableCell>
                      <TableCell className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                        {formatNaira(item.confirmed)}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            item.statusLabel === 'Disputed' || item.statusLabel === 'Overdue'
                              ? 'destructive'
                              : item.statusLabel === 'Awaiting Verification' ||
                                item.statusLabel === 'Partial'
                              ? 'outline'
                              : item.statusLabel === 'Confirmed'
                              ? 'default'
                              : 'secondary'
                          }
                        >
                          {item.statusLabel}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button asChild size="sm" variant="outline">
                          <Link href={`/platform-admin/contributions/${item.source}/${item.id}`}>
                            Investigate
                          </Link>
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                  {filteredContributions.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-8 text-sm text-muted-foreground">
                        No contributions match the selected filter.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* B. Payout Monitor (Separate from Contributions) */}
        <TabsContent value="payouts" className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {PAYOUT_STATUS_FILTERS.map((f) => (
              <Button
                key={f.id}
                type="button"
                size="sm"
                variant={payoutFilter === f.id ? 'default' : 'outline'}
                className="h-7 text-xs"
                onClick={() => setPayoutFilter(f.id)}
              >
                {f.label}
              </Button>
            ))}
          </div>

          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Recipient</TableHead>
                    <TableHead>Group &amp; Cycle</TableHead>
                    <TableHead>Round</TableHead>
                    <TableHead>Expected Payout</TableHead>
                    <TableHead>Confirmed Collected</TableHead>
                    <TableHead>Payout Status</TableHead>
                    <TableHead>Reference</TableHead>
                    <TableHead>Recipient Confirmation</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredPayouts.map((p) => (
                    <TableRow key={`${p.source}-${p.id}`}>
                      <TableCell>
                        <Link
                          href={`/platform-admin/users/${p.recipientId}`}
                          className="font-medium text-sm hover:underline"
                        >
                          {p.recipientName}
                        </Link>
                      </TableCell>
                      <TableCell className="text-xs">
                        <Link
                          href={`/platform-admin/groups/${p.groupId}`}
                          className="font-medium hover:underline block"
                        >
                          {p.groupName}
                        </Link>
                        <span className="text-muted-foreground">{p.cycleLabel}</span>
                      </TableCell>
                      <TableCell className="text-xs">{p.roundLabel}</TableCell>
                      <TableCell className="text-xs font-medium">
                        {formatNaira(p.expectedPayout)}
                      </TableCell>
                      <TableCell className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                        {formatNaira(p.confirmedCollectedAmount)}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            p.payoutStatus === 'Disputed' || p.payoutStatus === 'Cancelled'
                              ? 'destructive'
                              : p.payoutStatus === 'Completed'
                              ? 'default'
                              : p.payoutStatus === 'Ready for authorisation' ||
                                p.payoutStatus === 'Awaiting recipient confirmation'
                              ? 'outline'
                              : 'secondary'
                          }
                        >
                          {p.payoutStatus}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {p.payoutReference || '—'}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            p.recipientConfirmation === 'Confirmed'
                              ? 'default'
                              : p.recipientConfirmation === 'Awaiting Confirmation'
                              ? 'outline'
                              : 'secondary'
                          }
                          className="text-[10px]"
                        >
                          {p.recipientConfirmation}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                  {filteredPayouts.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={8} className="text-center py-8 text-sm text-muted-foreground">
                        No payout records match the selected filter.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* C. Controlled Financial Adjustments Queue */}
        <TabsContent value="adjustments" className="space-y-4">
          {!adjustmentsTableReady && (
            <Card className="border-amber-500/40 bg-amber-50/40 dark:bg-amber-950/20">
              <CardContent className="p-4 text-xs">
                <code>financial_adjustments</code> table is pending migration. Run{' '}
                <code>supabase/migrations/20261208_platform_control_centre.sql</code> to enable controlled correction &amp; reversal approvals.
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Controlled Adjustment &amp; Reversal Ledger</CardTitle>
              <CardDescription>
                Requires <code>super_admin</code> or <code>finance_ops</code> authorization. Original financial records remain preserved unchanged.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Target &amp; Type</TableHead>
                    <TableHead>Amount Delta</TableHead>
                    <TableHead>Reason</TableHead>
                    <TableHead>Requested By</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Approval</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {adjustments.map((adj) => (
                    <TableRow key={adj.id}>
                      <TableCell className="text-xs">
                        <p className="font-semibold capitalize">{adj.adjustmentType}</p>
                        <p className="font-mono text-[11px] text-muted-foreground">
                          {adj.targetType} • {adj.targetId.slice(0, 8)}...
                        </p>
                      </TableCell>
                      <TableCell className="text-xs font-semibold">
                        {adj.amountDelta >= 0 ? '+' : ''}
                        {formatNaira(adj.amountDelta)}
                      </TableCell>
                      <TableCell className="text-xs max-w-xs">{adj.reason}</TableCell>
                      <TableCell className="text-xs">
                        <p>{adj.requestedByEmail}</p>
                        <p className="text-muted-foreground">{adj.requestedByRole}</p>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            adj.status === 'approved'
                              ? 'default'
                              : adj.status === 'rejected'
                              ? 'destructive'
                              : 'outline'
                          }
                        >
                          {adj.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right space-x-1.5">
                        {adj.status === 'pending_approval' && canApproveAdjustments && (
                          <>
                            <Button
                              size="sm"
                              onClick={async () => {
                                const res = await reviewFinancialAdjustmentAction({
                                  adjustmentId: adj.id,
                                  decision: 'approved',
                                  notes: 'Approved via Financial Operations Centre',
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
                              size="sm"
                              variant="destructive"
                              onClick={async () => {
                                const res = await reviewFinancialAdjustmentAction({
                                  adjustmentId: adj.id,
                                  decision: 'rejected',
                                  notes: 'Rejected via Financial Operations Centre',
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
                          </>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                  {adjustments.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-8 text-xs text-muted-foreground">
                        No controlled adjustments requested yet.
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

