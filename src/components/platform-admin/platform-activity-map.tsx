'use client';

import * as React from 'react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type {
  ActivityMapDayPoint,
  PlatformActivityMapData,
} from '@/lib/platform-admin/activity-map';
import {
  BarChart3,
  CheckCircle2,
  Headphones,
  KeyRound,
  Landmark,
  Layers,
  Users,
} from 'lucide-react';

interface PlatformActivityMapProps {
  activityMap: PlatformActivityMapData;
}

type MetricKey =
  | 'newUsers'
  | 'activeGroups'
  | 'contributions'
  | 'payoutsCompleted'
  | 'supportRequests'
  | 'recoveryFailures';

const METRICS: Array<{
  key: MetricKey;
  label: string;
  barClass: string;
  icon: React.ComponentType<{ className?: string }>;
  totalSuffix: string;
}> = [
  {
    key: 'newUsers',
    label: 'New Users Over Time',
    barClass: 'bg-blue-500',
    icon: Users,
    totalSuffix: 'joined (14d)',
  },
  {
    key: 'activeGroups',
    label: 'Active Groups',
    barClass: 'bg-indigo-500',
    icon: Layers,
    totalSuffix: 'peak daily active',
  },
  {
    key: 'contributions',
    label: 'Contribution Activity',
    barClass: 'bg-emerald-500',
    icon: Landmark,
    totalSuffix: 'submissions (14d)',
  },
  {
    key: 'payoutsCompleted',
    label: 'Payout Completion Trends',
    barClass: 'bg-teal-500',
    icon: CheckCircle2,
    totalSuffix: 'completed (14d)',
  },
  {
    key: 'supportRequests',
    label: 'Support Requests',
    barClass: 'bg-amber-500',
    icon: Headphones,
    totalSuffix: 'opened (14d)',
  },
  {
    key: 'recoveryFailures',
    label: 'Recovery Failures',
    barClass: 'bg-rose-500',
    icon: KeyRound,
    totalSuffix: 'failed attempts (14d)',
  },
];

export function PlatformActivityMap({ activityMap }: PlatformActivityMapProps) {
  const [selectedMetric, setSelectedMetric] = React.useState<MetricKey>('contributions');
  const activeMeta = METRICS.find((m) => m.key === selectedMetric) || METRICS[0];

  const maxValue = React.useMemo(() => {
    const max = Math.max(
      1,
      ...activityMap.days.map((d: ActivityMapDayPoint) => d[selectedMetric])
    );
    return max;
  }, [activityMap.days, selectedMetric]);

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-primary" />
              Platform Activity Map ({activityMap.windowDays}-Day UTC Trend)
            </CardTitle>
            <CardDescription>
              Visual operational telemetry tracking platform growth alongside support and recovery friction.
            </CardDescription>
          </div>
          <Badge variant="outline" className="text-xs">
            Metric: {activeMeta.label}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* 6 Clickable Metric Selector Tiles */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {METRICS.map((m) => {
            const Icon = m.icon;
            const total = activityMap.totals[m.key];
            const isSelected = selectedMetric === m.key;
            return (
              <button
                key={m.key}
                type="button"
                onClick={() => setSelectedMetric(m.key)}
                className={`rounded-lg border p-2.5 text-left transition-colors ${
                  isSelected
                    ? 'border-primary bg-primary/5 shadow-sm'
                    : 'hover:bg-muted/50'
                }`}
              >
                <div className="flex items-center justify-between gap-1 text-[11px] text-muted-foreground">
                  <span className="truncate font-medium">{m.label}</span>
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                </div>
                <p className="mt-1 text-xl font-bold">{total}</p>
                <p className="text-[10px] text-muted-foreground truncate">
                  {m.totalSuffix}
                </p>
              </button>
            );
          })}
        </div>

        {/* Visual Daily Bar Chart */}
        <div className="rounded-lg border bg-muted/20 p-4 space-y-2">
          <div className="flex items-end gap-1.5 h-36 pt-4">
            {activityMap.days.map((day) => {
              const val = day[selectedMetric];
              const pct = val === 0 ? 4 : Math.max(10, Math.round((val / maxValue) * 100));
              return (
                <div
                  key={day.dateKey}
                  className="flex-1 flex flex-col items-center justify-end h-full group"
                  title={`${day.label} (${day.dateKey}): ${val}`}
                >
                  <span className="text-[10px] font-mono text-muted-foreground mb-1 opacity-80">
                    {val > 0 ? val : ''}
                  </span>
                  <div
                    className={`w-full max-w-[26px] rounded-t transition-all ${
                      val > 0 ? activeMeta.barClass : 'bg-muted-foreground/20'
                    }`}
                    style={{ height: `${pct}%` }}
                  />
                </div>
              );
            })}
          </div>
          <div className="flex items-center justify-between gap-1 pt-1 border-t text-[10px] text-muted-foreground">
            {activityMap.days.map((day, idx) => (
              <span key={day.dateKey} className="flex-1 text-center truncate">
                {idx === 0 || idx === activityMap.days.length - 1 || idx % 3 === 0
                  ? day.label
                  : ''}
              </span>
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
