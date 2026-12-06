export type FundingType = 'reimbursement' | 'group_collection' | 'partial_advance';

export type SplitPaymentStatus = 'pending' | 'partially_paid' | 'paid';

export function normalizeFundingType(
  fundingType?: string | null,
  paidByUserId?: string | null
): FundingType {
  if (fundingType === 'partial_advance') return 'partial_advance';
  if (fundingType === 'group_collection' || fundingType === 'collection' || !paidByUserId) {
    return 'group_collection';
  }
  return 'reimbursement';
}

export function getSplitPaidAmount(split: {
  amount: number;
  amount_paid?: number | null;
  is_paid: boolean;
}): number {
  const total = Number(split.amount || 0);
  if (split.is_paid) return total;
  if (split.amount_paid != null && Number(split.amount_paid) > 0) {
    return Math.min(total, Number(split.amount_paid));
  }
  return 0;
}

export function getSplitRemainingAmount(split: {
  amount: number;
  amount_paid?: number | null;
  is_paid: boolean;
}): number {
  const total = Number(split.amount || 0);
  const paid = getSplitPaidAmount(split);
  return Math.max(0, Math.round((total - paid) * 100) / 100);
}

export function getSplitStatus(split: {
  amount: number;
  amount_paid?: number | null;
  is_paid: boolean;
  status?: string | null;
}): SplitPaymentStatus {
  const remaining = getSplitRemainingAmount(split);
  if (remaining <= 0.01) return 'paid';
  const paid = getSplitPaidAmount(split);
  if (paid > 0) return 'partially_paid';
  return 'pending';
}
