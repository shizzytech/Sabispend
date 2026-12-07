export type RotationalFrequency =
  | 'daily'
  | 'weekly'
  | 'biweekly'
  | 'twice_monthly'
  | 'monthly'
  | 'quarterly'
  | 'custom';

export function getFrequencyNoun(frequency: RotationalFrequency): string {
  switch (frequency) {
    case 'daily':
      return 'Day';
    case 'weekly':
      return 'Week';
    case 'biweekly':
      return 'Biweekly Round';
    case 'twice_monthly':
      return 'Round';
    case 'monthly':
      return 'Month';
    case 'quarterly':
      return 'Quarter';
    case 'custom':
      return 'Round';
  }
}

export function getFrequencyLabel(
  frequency: RotationalFrequency,
  customIntervalDays?: number | null
): string {
  switch (frequency) {
    case 'daily':
      return 'Daily';
    case 'weekly':
      return 'Weekly';
    case 'biweekly':
      return 'Biweekly (Every 14 Days)';
    case 'twice_monthly':
      return 'Twice-Monthly';
    case 'monthly':
      return 'Monthly';
    case 'quarterly':
      return 'Quarterly';
    case 'custom':
      return customIntervalDays ? `Every ${customIntervalDays} days` : 'Custom Interval';
  }
}

export function getDurationLabel(
  totalRounds: number,
  frequency: RotationalFrequency,
  customIntervalDays?: number | null
): string {
  switch (frequency) {
    case 'daily':
      return `${totalRounds} ${totalRounds === 1 ? 'day' : 'days'}`;
    case 'weekly':
      return `${totalRounds} ${totalRounds === 1 ? 'week' : 'weeks'}`;
    case 'biweekly':
      return `${totalRounds * 2} weeks (${totalRounds} rounds)`;
    case 'twice_monthly': {
      const months = totalRounds / 2;
      const formattedMonths = Number.isInteger(months) ? String(months) : months.toFixed(1);
      return `${formattedMonths} ${months === 1 ? 'month' : 'months'} (${totalRounds} rounds)`;
    }
    case 'monthly':
      return `${totalRounds} ${totalRounds === 1 ? 'month' : 'months'}`;
    case 'quarterly':
      return `${totalRounds * 3} months (${totalRounds} quarters)`;
    case 'custom': {
      const days = (customIntervalDays || 7) * totalRounds;
      return `${days} days (${totalRounds} rounds)`;
    }
  }
}

function clampDayOfMonth(date: Date, desiredDay: number) {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(Math.max(1, desiredDay), lastDay));
}

function advanceByFrequency(
  baseISO: string,
  roundOffset: number,
  frequency: RotationalFrequency,
  customIntervalDays?: number | null
): Date {
  const base = new Date(`${baseISO.split('T')[0]}T00:00:00Z`);
  if (frequency === 'daily') {
    base.setUTCDate(base.getUTCDate() + roundOffset);
  } else if (frequency === 'weekly') {
    base.setUTCDate(base.getUTCDate() + roundOffset * 7);
  } else if (frequency === 'biweekly') {
    base.setUTCDate(base.getUTCDate() + roundOffset * 14);
  } else if (frequency === 'twice_monthly') {
    const startDay = base.getUTCDate();
    if (startDay <= 14) {
      const monthsToAdd = Math.floor(roundOffset / 2);
      const isSecondSlot = roundOffset % 2 === 1;
      base.setUTCMonth(base.getUTCMonth() + monthsToAdd);
      clampDayOfMonth(base, isSecondSlot ? startDay + 14 : startDay);
    } else {
      const monthsToAdd = Math.ceil(roundOffset / 2);
      const isSecondSlot = roundOffset % 2 === 1;
      base.setUTCMonth(base.getUTCMonth() + monthsToAdd);
      clampDayOfMonth(base, isSecondSlot ? Math.max(1, startDay - 14) : startDay);
    }
  } else if (frequency === 'monthly') {
    base.setUTCMonth(base.getUTCMonth() + roundOffset);
  } else if (frequency === 'quarterly') {
    base.setUTCMonth(base.getUTCMonth() + roundOffset * 3);
  } else {
    base.setUTCDate(base.getUTCDate() + roundOffset * (customIntervalDays || 7));
  }
  return base;
}

export function computeRoundDates(params: {
  startDateISO: string;
  roundNumber: number;
  frequency: RotationalFrequency;
  customIntervalDays?: number | null;
  deadlineDay?: number | null;
  payoutDay?: number | null;
  payoutOffsetDays?: number | null;
}): { contributionDeadline: string; payoutDate: string } {
  const {
    startDateISO,
    roundNumber,
    frequency,
    customIntervalDays,
    deadlineDay,
    payoutDay,
    payoutOffsetDays,
  } = params;

  const offset = roundNumber - 1;
  const periodAnchor = advanceByFrequency(startDateISO, offset, frequency, customIntervalDays);

  let deadlineDate = new Date(periodAnchor.getTime());
  if ((frequency === 'monthly' || frequency === 'quarterly') && deadlineDay) {
    clampDayOfMonth(deadlineDate, deadlineDay);
    // If Round 1's deadline day falls before startDate in the same month, shift by 1 period
    const startOnly = new Date(`${startDateISO.split('T')[0]}T00:00:00Z`);
    if (roundNumber === 1 && deadlineDate < startOnly) {
      deadlineDate = advanceByFrequency(startDateISO, 1, frequency, customIntervalDays);
      clampDayOfMonth(deadlineDate, deadlineDay);
    } else if (roundNumber > 1) {
      const round1 = computeRoundDates({
        startDateISO,
        roundNumber: 1,
        frequency,
        customIntervalDays,
        deadlineDay,
        payoutDay,
        payoutOffsetDays,
      });
      deadlineDate = advanceByFrequency(round1.contributionDeadline, offset, frequency, customIntervalDays);
      clampDayOfMonth(deadlineDate, deadlineDay);
    }
  }

  let payoutDateObj = new Date(deadlineDate.getTime());
  if ((frequency === 'monthly' || frequency === 'quarterly') && payoutDay) {
    clampDayOfMonth(payoutDateObj, payoutDay);
    if (payoutDateObj < deadlineDate) {
      payoutDateObj.setUTCMonth(payoutDateObj.getUTCMonth() + 1);
      clampDayOfMonth(payoutDateObj, payoutDay);
    }
  } else {
    const daysAfter = Math.max(0, payoutOffsetDays ?? 2);
    payoutDateObj.setUTCDate(payoutDateObj.getUTCDate() + daysAfter);
  }

  return {
    contributionDeadline: deadlineDate.toISOString().split('T')[0],
    payoutDate: payoutDateObj.toISOString().split('T')[0],
  };
}
