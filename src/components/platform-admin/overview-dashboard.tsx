'use client';

import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Headphones,
  Info,
  KeyRound,
  Landmark,
  Layers,
  ShieldAlert,
  UserCheck,
  Users,
} from 'lucide-react';
import type {
  ActivityTimelineItem,
  OperationalAlertItem,
  OverviewMetrics,
} from '@/lib/platform-admin/data';
import { formatAdminDateTime } from '@/lib/platform-admin/format';

interface OverviewDashboardProps {
  overview: OverviewMetrics;
  alerts: OperationalAlertItem[];
  recentActivity: ActivityTimelineItem[];
}

function formatNaira(amount: number) {
  return `₦${Math.round(amount).toLocaleString()}`;
}

export function OverviewDashboard({
  overview,
  alerts,
  recentActivity,
}: OverviewDashboardProps) {
  const kpiCards = [
    {
      label: 'Total Members',
      value: overview.totalMembers.toLocaleString(),
      subtext: `${overview.activeMembers30d.toLocaleString()} active in 30d`,
      icon: Users,
      href: '/platform-admin?section=users',
    },
    {
      label: 'Guest vs Registered',
      value: `${overview.guestMembers} / ${overview.registeredMembers}`,
      subtext: 'Guest members / Supabase Auth accounts',
      icon: UserCheck,
      href: '/platform-admin?section=users',
    },
    {
      label: 'Total Groups & Cycles',
      value: overview.totalGroups.toLocaleString(),
      subtext: `${overview.activeContributionCycles} active Ajo • ${overview.activeSavingsPlans} savings`,
      icon: Layers,
      href: '/platform-admin?section=groups',
    },
    {
      label: 'Pending Contributions',
      value: overview.pendingContributionsCount.toLocaleString(),
      subtext: `${formatNaira(overview.financials.moneySubmitted)} awaiting verification`,
      icon: Clock,
      href: '/platform-admin?section=contributions&filter=pending',
    },
    {
      label: 'Pending Payouts',
      value: overview.pendingPayoutsCount.toLocaleString(),
      subtext: 'Ready rotational rounds & withdrawals',
      icon: Landmark,
      href: '/platform-admin?section=contributions&filter=payouts',
    },
    {
      label: 'Open Tickets & Disputes',
      value: `${overview.openSupportTicketsCount} / ${overview.unresolvedDisputesCount}`,
      subtext: 'Support tickets / unresolved defaults',
      icon: Headphones,
      href: '/platform-admin?section=disputes',
    },
  ];

  const financialBuckets = [
    {
      label: 'Money Expected',
      amount: overview.financials.moneyExpected,
      description: 'Total scheduled contributions & shared splits',
      tone: 'border-slate-300 dark:border-slate-700',
      textClass: 'text-foreground',
    },
    {
      label: 'Money Submitted',
      amount: overview.financials.moneySubmitted,
      description: 'Submitted by members, awaiting confirmation',
      tone: 'border-amber-500/40 bg-amber-50/40 dark:bg-amber-950/20',
      textClass: 'text-amber-700 dark:text-amber-300',
    },
    {
      label: 'Money Confirmed',
      amount: overview.financials.moneyConfirmed,
      description: 'Verified & confirmed receipts only',
      tone: 'border-emerald-500/40 bg-emerald-50/40 dark:bg-emerald-950/20',
      textClass: 'text-emerald-700 dark:text-emerald-300',
    },
    {
      label: 'Money Paid Out',
      amount: overview.financials.moneyPaidOut,
      description: 'Confirmed payouts & provider disbursements',
      tone: 'border-primary/40 bg-primary/5',
      textClass: 'text-primary',
    },
    {
      label: 'Money Disputed',
      amount: overview.financials.moneyDisputed,
      description: 'Unresolved defaults & rejected payment claims',
      tone: 'border-destructive/40 bg-destructive/5',
      textClass: 'text-destructive',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="font-headline text-2xl sm:text-3xl font-bold">
            Platform Command Overview
          </h1>
          <p className="text-sm text-muted-foreground">
            Live SabiSpend operational health, separated financial ledger states, actionable alerts, and recent events.
          </p>
        </div>
        <Badge variant="outline" className="w-fit">
          Live Backend View
        </Badge>
      </div>

      {/* A. Platform Statistics */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <Link key={card.label} href={card.href} className="group block">
              <Card className="h-full transition-shadow group-hover:shadow-md">
                <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    {card.label}
                  </CardTitle>
                  <Icon className="h-4 w-4 text-primary" />
                </CardHeader>
                <CardContent>
                  <p className="text-2xl sm:text-3xl font-bold tracking-tight">{card.value}</p>
                  <p className="text-xs text-muted-foreground mt-1">{card.subtext}</p>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>

      {/* Separated Financial Ledger Breakdown */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base sm:text-lg flex items-center gap-2">
                <Landmark className="h-5 w-5 text-primary" />
                Financial State Breakdown
              </CardTitle>
              <CardDescription>
                Strictly separates scheduled obligations from submitted, confirmed, disbursed, and disputed funds.
              </CardDescription>
            </div>
            <Badge variant="secondary" className="text-xs">
              Expected &ne; Received
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {financialBuckets.map((bucket) => (
              <div
                key={bucket.label}
                className={`rounded-lg border p-3.5 space-y-1 ${bucket.tone}`}
              >
                <p className="text-xs font-medium text-muted-foreground">{bucket.label}</p>
                <p className={`text-xl font-bold ${bucket.textClass}`}>
                  {formatNaira(bucket.amount)}
                </p>
                <p className="text-[11px] text-muted-foreground leading-snug">
                  {bucket.description}
                </p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-5">
        {/* B. Operational Alerts: Requires Attention */}
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-amber-600" />
              Requires Attention
            </CardTitle>
            <CardDescription>
              Clickable operational alerts detected across platform accounts, cycles, invites, and recovery.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {alerts.length > 0 ? (
              <div className="space-y-2.5">
                {alerts.map((alert) => {
                  const Icon =
                    alert.severity === 'critical'
                      ? AlertCircle
                      : alert.severity === 'warning'
                      ? AlertTriangle
                      : Info;
                  const borderClass =
                    alert.severity === 'critical'
                      ? 'border-destructive/40 bg-destructive/5 hover:bg-destructive/10'
                      : alert.severity === 'warning'
                      ? 'border-amber-500/40 bg-amber-50/50 hover:bg-amber-50 dark:bg-amber-950/20'
                      : 'border-border hover:bg-muted/50';

                  return (
                    <Link
                      key={alert.id}
                      href={alert.href}
                      className={`flex items-start justify-between gap-3 rounded-lg border p-3.5 transition-colors ${borderClass}`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <Icon
                          className={`h-4 w-4 mt-0.5 flex-shrink-0 ${
                            alert.severity === 'critical'
                              ? 'text-destructive'
                              : alert.severity === 'warning'
                              ? 'text-amber-600'
                              : 'text-primary'
                          }`}
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-medium">{alert.title}</p>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {alert.description}
                          </p>
                        </div>
                      </div>
                      <ArrowRight className="h-4 w-4 text-muted-foreground flex-shrink-0 mt-0.5" />
                    </Link>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed py-10 text-center space-y-2">
                <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600" />
                <p className="text-sm font-medium">All operational queues are clear</p>
                <p className="text-xs text-muted-foreground">
                  No unresolved alerts require attention right now.
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* C. Recent Platform Activity */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Activity className="h-5 w-5 text-primary" />
              Recent Platform Activity
            </CardTitle>
            <CardDescription>
              Latest member joins, groups, contributions, payouts, recoveries, and admin actions.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {recentActivity.length > 0 ? (
              <ul className="space-y-3 max-h-[460px] overflow-y-auto pr-1">
                {recentActivity.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-start justify-between gap-3 border-b pb-2.5 last:border-b-0 last:pb-0"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5">
                        {item.type === 'guest_recovery' && (
                          <KeyRound className="h-3.5 w-3.5 text-amber-600 flex-shrink-0" />
                        )}
                        <p className="text-xs font-semibold truncate">{item.title}</p>
                      </div>
                      <p className="text-xs text-muted-foreground truncate">{item.detail}</p>
                      <p className="text-[10px] text-muted-foreground">
                        {formatAdminDateTime(item.timestamp)}
                      </p>
                    </div>
                    <Badge variant="outline" className="text-[10px] flex-shrink-0">
                      {item.badge}
                    </Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">No recent activity recorded yet.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
