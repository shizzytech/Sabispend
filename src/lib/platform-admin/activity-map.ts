export interface ActivityMapDayPoint {
  dateKey: string; // YYYY-MM-DD (UTC)
  label: string; // e.g. "09 Dec"
  newUsers: number;
  activeGroups: number;
  contributions: number;
  payoutsCompleted: number;
  supportRequests: number;
  recoveryFailures: number;
}

export interface PlatformActivityMapData {
  windowDays: number;
  days: ActivityMapDayPoint[];
  totals: {
    newUsers: number;
    activeGroups: number;
    contributions: number;
    payoutsCompleted: number;
    supportRequests: number;
    recoveryFailures: number;
  };
}

const UTC_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function toUtcDateKey(isoOrDate: string | Date | null | undefined): string | null {
  if (!isoOrDate) return null;
  const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

function formatUtcDayLabel(dateKey: string): string {
  const [, monthStr, dayStr] = dateKey.split('-');
  const monthIdx = Math.max(0, Math.min(11, Number(monthStr) - 1));
  return `${dayStr} ${UTC_MONTHS[monthIdx]}`;
}

/**
 * Computes a deterministic 14-day UTC time-series across the 6 key platform health & growth indicators.
 */
export function buildPlatformActivityMap(input: {
  windowDays?: number;
  users: Array<{ created_at: string }>;
  groups: Array<{ id: string; created_at: string }>;
  claims: Array<{ group_id: string; created_at: string }>;
  savingsContribs: Array<{ submitted_at: string }>;
  expensePayments: Array<{ group_id: string; created_at: string }>;
  payouts: Array<{ status: string; paid_at: string | null }>;
  withdrawals: Array<{ status: string; requested_at: string }>;
  supportTickets: Array<{ created_at: string }>;
  securityLogs: Array<{ event_type: string; created_at: string }>;
}): PlatformActivityMapData {
  const windowDays = input.windowDays || 14;
  const now = new Date();
  const todayUtc = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  );

  const dayMap = new Map<string, ActivityMapDayPoint>();
  const activeGroupIdsByDay = new Map<string, Set<string>>();
  const orderedKeys: string[] = [];

  for (let i = windowDays - 1; i >= 0; i -= 1) {
    const dt = new Date(todayUtc.getTime() - i * 86400000);
    const key = dt.toISOString().slice(0, 10);
    orderedKeys.push(key);
    dayMap.set(key, {
      dateKey: key,
      label: formatUtcDayLabel(key),
      newUsers: 0,
      activeGroups: 0,
      contributions: 0,
      payoutsCompleted: 0,
      supportRequests: 0,
      recoveryFailures: 0,
    });
    activeGroupIdsByDay.set(key, new Set<string>());
  }

  input.users.forEach((u) => {
    const key = toUtcDateKey(u.created_at);
    const point = key ? dayMap.get(key) : null;
    if (point) point.newUsers += 1;
  });

  input.groups.forEach((g) => {
    const key = toUtcDateKey(g.created_at);
    if (key && activeGroupIdsByDay.has(key)) {
      activeGroupIdsByDay.get(key)!.add(g.id);
    }
  });

  input.claims.forEach((c) => {
    const key = toUtcDateKey(c.created_at);
    const point = key ? dayMap.get(key) : null;
    if (point) {
      point.contributions += 1;
      activeGroupIdsByDay.get(key!)?.add(c.group_id);
    }
  });

  input.savingsContribs.forEach((s) => {
    const key = toUtcDateKey(s.submitted_at);
    const point = key ? dayMap.get(key) : null;
    if (point) point.contributions += 1;
  });

  input.expensePayments.forEach((ep) => {
    const key = toUtcDateKey(ep.created_at);
    const point = key ? dayMap.get(key) : null;
    if (point) {
      point.contributions += 1;
      activeGroupIdsByDay.get(key!)?.add(ep.group_id);
    }
  });

  input.payouts.forEach((p) => {
    if (!p.paid_at) return;
    if (p.status !== 'completed' && p.status !== 'paid') return;
    const key = toUtcDateKey(p.paid_at);
    const point = key ? dayMap.get(key) : null;
    if (point) point.payoutsCompleted += 1;
  });

  input.withdrawals.forEach((w) => {
    if (w.status !== 'completed' && w.status !== 'paid') return;
    const key = toUtcDateKey(w.requested_at);
    const point = key ? dayMap.get(key) : null;
    if (point) point.payoutsCompleted += 1;
  });

  input.supportTickets.forEach((t) => {
    const key = toUtcDateKey(t.created_at);
    const point = key ? dayMap.get(key) : null;
    if (point) point.supportRequests += 1;
  });

  input.securityLogs.forEach((s) => {
    if (s.event_type !== 'recovery_link_failed') return;
    const key = toUtcDateKey(s.created_at);
    const point = key ? dayMap.get(key) : null;
    if (point) point.recoveryFailures += 1;
  });

  const days = orderedKeys.map((k) => {
    const point = dayMap.get(k)!;
    point.activeGroups = activeGroupIdsByDay.get(k)?.size || 0;
    return point;
  });

  const totals = days.reduce(
    (acc, d) => ({
      newUsers: acc.newUsers + d.newUsers,
      activeGroups: Math.max(acc.activeGroups, d.activeGroups),
      contributions: acc.contributions + d.contributions,
      payoutsCompleted: acc.payoutsCompleted + d.payoutsCompleted,
      supportRequests: acc.supportRequests + d.supportRequests,
      recoveryFailures: acc.recoveryFailures + d.recoveryFailures,
    }),
    {
      newUsers: 0,
      activeGroups: 0,
      contributions: 0,
      payoutsCompleted: 0,
      supportRequests: 0,
      recoveryFailures: 0,
    }
  );

  return { windowDays, days, totals };
}
