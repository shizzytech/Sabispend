import Header from "@/components/header";
import { notFound } from "next/navigation";
import Image from "next/image";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { PlusCircle, Handshake, UserPlus } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import GentleReminderForm from "@/components/gentle-reminder-form";
import { RecordMemberPaymentDialog } from "@/components/record-member-payment-dialog";
import { RecordProviderPaymentDialog } from "@/components/record-provider-payment-dialog";
import {
  RotationalGroupView,
  type RotationalContribution,
  type RotationalCycle,
  type RotationalDefaultRecord,
  type RotationalOrderChange,
  type RotationalPaymentClaim,
  type RotationalRound,
  type RotationalSlot,
  type MemberPayoutAccount,
  type PayoutAccountAccessLog,
  type MemberCommitmentDeclaration,
} from "@/components/rotational-group-view";
import {
  SavingsGroupView,
  type SavingsContribution,
  type SavingsPlan,
  type SavingsWithdrawal,
} from "@/components/savings-group-view";
import {
  classifyReliabilityLabel,
  computeMemberReliabilityRecords,
  type MemberReliabilityRecord,
  type ReliabilityClaimInput,
  type ReliabilityContributionInput,
  type ReliabilityCycleInput,
  type ReliabilityRoundInput,
  type ReliabilitySlotInput,
  type ReliabilityDefaultInput,
} from "@/lib/rotational/reliability";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { getCurrentSessionContext, requireUser } from "@/lib/auth/require-user";
import { GuestGatedButton } from "@/components/full-account-required";
import { isGroupAdmin } from "@/lib/auth/group-admin";
import { createClient } from "@/lib/supabase/server";
import { createPrivilegedServerClient } from "@/lib/supabase/admin";
import {
  getSplitPaidAmount,
  getSplitRemainingAmount,
  getSplitStatus,
  normalizeFundingType,
} from "@/lib/expenses/calculations";

type User = {
  id: string;
  display_name: string | null;
  avatar_url: string | null;
  phone_number?: string | null;
};

type ExpenseSplit = {
  id: string;
  expense_id: string;
  user_id: string;
  amount: number;
  amount_paid?: number | null;
  status?: string | null;
  is_paid: boolean;
  paid_at: string | null;
};

type MemberPayment = {
  id: string;
  expense_id: string;
  split_id: string | null;
  user_id: string;
  amount: number;
  payment_date: string;
  payment_method: string;
  reference: string | null;
};

type ExpenseDisbursement = {
  id: string;
  expense_id: string;
  amount: number;
  paid_to: string;
  paid_by: string;
  payment_date: string;
  reference: string | null;
};

type Expense = {
  id: string;
  group_id: string;
  title?: string | null;
  description: string;
  amount: number;
  advance_amount?: number | null;
  paid_by_user_id: string | null;
  created_by?: string | null;
  funding_type?: string | null;
  status?: string | null;
  provider_paid?: boolean | null;
  provider_paid_at?: string | null;
  category: string | null;
  date: string;
  is_pay_when_you_can: boolean;
  created_at: string;
  expense_splits: ExpenseSplit[];
  users: User | null;
};

export default async function GroupPage({
  params,
  searchParams,
}: {
  params: { groupId: string };
  searchParams?: { [key: string]: string | string[] | undefined };
}) {
  const [currentUser, sessionCtx] = await Promise.all([
    requireUser(),
    getCurrentSessionContext(),
  ]);
  const isGuest = sessionCtx?.authMethod !== "supabase_auth";
  const supabase = createClient();
  const isNewMember = searchParams?.new_member === "true";

  // Security: Check if current user is a member of this group
  const { count: memberCheck } = await supabase
    .from("group_members")
    .select("*", { count: "exact", head: true })
    .eq("group_id", params.groupId)
    .eq("user_id", currentUser.id);

  if (memberCheck === 0) {
    notFound();
  }

  const { data: groupData, error: groupError } = await supabase
    .from("groups")
    .select("id, name, icon_url, owner_id, group_kind")
    .eq("id", params.groupId)
    .single();

  if (groupError || !groupData) {
    notFound();
  }

  const [{ data: membersData }, { data: directInvitesData }] = await Promise.all([
    supabase
      .from("group_members")
      .select(`users (id, display_name, avatar_url, phone_number)`)
      .eq("group_id", params.groupId),
    supabase
      .from("invites")
      .select("target_user_id, invited_phone_number")
      .eq("group_id", params.groupId)
      .not("target_user_id", "is", null),
  ]);

  const invitePhoneByUserId = new Map<string, string>();
  (directInvitesData || []).forEach((inv) => {
    if (inv.target_user_id && inv.invited_phone_number && !invitePhoneByUserId.has(inv.target_user_id)) {
      invitePhoneByUserId.set(inv.target_user_id, inv.invited_phone_number);
    }
  });

  const members: User[] = (
    membersData
      ?.map((m): User | null => {
        const u = m.users as unknown as User | null;
        if (!u) return null;
        return {
          ...u,
          phone_number: u.phone_number || invitePhoneByUserId.get(u.id) || null,
        };
      })
      .filter((u): u is User => u !== null) ?? []
  );
  const userMap = new Map(members.map((p) => [p.id, p]));

  const [{ data: rotationalCycleData }, { data: savingsPlanData }] = await Promise.all([
    supabase
      .from("rotational_cycles")
      .select("*")
      .eq("group_id", params.groupId)
      .maybeSingle(),
    supabase
      .from("savings_plans")
      .select("*")
      .eq("group_id", params.groupId)
      .maybeSingle(),
  ]);

  const rotationalCycle = rotationalCycleData as RotationalCycle | null;
  const savingsPlan = savingsPlanData as SavingsPlan | null;
  const isRotational = groupData.group_kind === "rotational" || Boolean(rotationalCycle);
  const isSavings = groupData.group_kind === "accumulated_savings" || Boolean(savingsPlan);

  let savingsContributions: SavingsContribution[] = [];
  let savingsWithdrawals: SavingsWithdrawal[] = [];

  if (isSavings && savingsPlan) {
    const [{ data: sContribs }, { data: sWithdrawals }] = await Promise.all([
      supabase
        .from("savings_contributions")
        .select("*")
        .eq("plan_id", savingsPlan.id)
        .order("submitted_at", { ascending: true }),
      supabase
        .from("savings_withdrawals")
        .select("*")
        .eq("plan_id", savingsPlan.id)
        .order("requested_at", { ascending: false }),
    ]);

    savingsContributions = (sContribs as SavingsContribution[] | null) || [];
    savingsWithdrawals = (sWithdrawals as SavingsWithdrawal[] | null) || [];
  }

  let rotationalSlots: RotationalSlot[] = [];
  let rotationalRounds: RotationalRound[] = [];
  let rotationalContributions: RotationalContribution[] = [];
  let rotationalPaymentClaims: RotationalPaymentClaim[] = [];
  let rotationalOrderHistory: RotationalOrderChange[] = [];
  let rotationalDefaults: RotationalDefaultRecord[] = [];
  let reliabilityRecords: Record<string, MemberReliabilityRecord> = {};
  let riskSummary: { withCompletedHistory: number; withoutHistory: number } | undefined;

  if (isRotational && rotationalCycle) {
    const [
      { data: slotsData },
      { data: roundsData },
      { data: contribsData },
      { data: claimsData },
      { data: historyData },
      { data: defaultsData },
    ] = await Promise.all([
      supabase
        .from("rotational_slots")
        .select("*")
        .eq("cycle_id", rotationalCycle.id)
        .order("slot_order", { ascending: true }),
      supabase
        .from("rotational_rounds")
        .select("id, round_number, recipient_user_id, contribution_deadline, due_date, expected_total, payout_status, paid_out_amount, paid_out_at, payout_reference, payout_proof_url")
        .eq("cycle_id", rotationalCycle.id)
        .order("round_number", { ascending: true }),
      supabase
        .from("rotational_contributions")
        .select("*")
        .eq("cycle_id", rotationalCycle.id),
      supabase
        .from("rotational_payment_claims")
        .select("id, contribution_id, round_id, user_id, amount, payment_method, payment_date, reference, status, rejection_reason, created_at")
        .eq("cycle_id", rotationalCycle.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("rotational_order_history")
        .select("id, changed_by, reason, created_at")
        .eq("cycle_id", rotationalCycle.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("rotational_defaults")
        .select("*")
        .eq("cycle_id", rotationalCycle.id)
        .order("created_at", { ascending: false }),
    ]);

    rotationalSlots = (slotsData as RotationalSlot[] | null) || [];
    rotationalRounds = (roundsData as RotationalRound[] | null) || [];
    rotationalContributions = (contribsData as RotationalContribution[] | null) || [];
    rotationalPaymentClaims = (claimsData as RotationalPaymentClaim[] | null) || [];
    rotationalOrderHistory = (historyData as RotationalOrderChange[] | null) || [];
    rotationalDefaults = (defaultsData as RotationalDefaultRecord[] | null) || [];

    const memberIds = members.map((m) => m.id);
    if (memberIds.length > 0) {
      const historyVisibility = rotationalCycle.history_visibility || "consented_summary";
      const consentMap = new Map<string, boolean>();
      const { data: consentRows } = await supabase
        .from("users")
        .select("id, share_contribution_history")
        .in("id", memberIds);
      (consentRows as { id: string; share_contribution_history?: boolean | null }[] | null)?.forEach(
        (r) => {
          if (r.share_contribution_history === false) {
            consentMap.set(r.id, false);
          }
        }
      );

      let rawRecords: Record<string, MemberReliabilityRecord> = {};

      if (historyVisibility === "cycle_only") {
        rawRecords = computeMemberReliabilityRecords({
          memberIds,
          cycles: [{ id: rotationalCycle.id, status: rotationalCycle.status }],
          slots: rotationalSlots.map((s) => ({
            cycle_id: rotationalCycle.id,
            user_id: s.user_id,
            deposit_applied: s.deposit_applied,
          })),
          rounds: rotationalRounds.map((r) => ({
            id: r.id,
            cycle_id: rotationalCycle.id,
            contribution_deadline: r.contribution_deadline,
            due_date: r.due_date,
          })),
          contributions: rotationalContributions.map((c) => ({
            ...c,
            cycle_id: rotationalCycle.id,
          })),
          claims: rotationalPaymentClaims,
          defaults: rotationalDefaults.map((d) => ({
            cycle_id: rotationalCycle.id,
            user_id: d.user_id,
            status: d.status,
            amount_owed: Number(d.amount_owed || 0),
          })),
        });
      } else {
        // Try privacy-preserving cross-cycle RPC first; fallback to visible rotational cycles
        const { data: rpcRecords, error: rpcError } = await supabase.rpc(
          "get_member_contribution_records",
          { target_user_ids: memberIds }
        );

        if (!rpcError && Array.isArray(rpcRecords)) {
          rpcRecords.forEach((row: Record<string, unknown>) => {
            const userId = String(row.user_id || "");
            if (!userId) return;
            const completedCycles = Number(row.completed_cycles || 0);
            const totalContributions = Number(row.total_contributions || 0);
            const onTimePayments = Number(row.on_time_payments || 0);
            const latePayments = Number(row.late_payments || 0);
            const defaultedCycles = Number(row.defaulted_cycles || 0);
            const unresolvedDefaults = Number(
              row.unresolved_defaults ?? row.defaulted_cycles ?? 0
            );
            const currentOutstanding = Number(row.current_outstanding || 0);
            rawRecords[userId] = {
              userId,
              completedCycles,
              totalContributions,
              onTimePayments,
              latePayments,
              unresolvedDefaults,
              defaultedCycles,
              currentOutstanding,
              label: classifyReliabilityLabel({
                completedCycles,
                totalContributions,
                onTimePayments,
                latePayments,
                unresolvedDefaults,
                defaultedCycles,
                currentOutstanding,
              }),
            };
          });
        } else {
          const [
            { data: allCycles },
            { data: allSlots },
            { data: allRounds },
            { data: allContribs },
            { data: allClaims },
            { data: allDefaults },
          ] = await Promise.all([
            supabase.from("rotational_cycles").select("id, status"),
            supabase
              .from("rotational_slots")
              .select("cycle_id, user_id, deposit_applied")
              .in("user_id", memberIds),
            supabase
              .from("rotational_rounds")
              .select("id, cycle_id, contribution_deadline, due_date"),
            supabase
              .from("rotational_contributions")
              .select("id, cycle_id, round_id, user_id, amount_due, amount_paid, status, paid_at")
              .in("user_id", memberIds),
            supabase
              .from("rotational_payment_claims")
              .select("contribution_id, payment_date, payment_method, status")
              .in("user_id", memberIds)
              .eq("status", "confirmed"),
            supabase
              .from("rotational_defaults")
              .select("cycle_id, user_id, status, amount_owed")
              .in("user_id", memberIds),
          ]);

          rawRecords = computeMemberReliabilityRecords({
            memberIds,
            cycles: (allCycles as ReliabilityCycleInput[] | null) || [
              { id: rotationalCycle.id, status: rotationalCycle.status },
            ],
            slots: (allSlots as ReliabilitySlotInput[] | null) || [],
            rounds: (allRounds as ReliabilityRoundInput[] | null) || [],
            contributions: (allContribs as ReliabilityContributionInput[] | null) || [],
            claims: (allClaims as ReliabilityClaimInput[] | null) || [],
            defaults: (allDefaults as ReliabilityDefaultInput[] | null) || [],
          });
        }
      }

      let withCompletedHistory = 0;
      memberIds.forEach((uid) => {
        const rec = rawRecords[uid];
        const consented = consentMap.get(uid) !== false;
        if (rec && rec.completedCycles > 0 && consented) {
          withCompletedHistory += 1;
        }
        if (historyVisibility !== "hidden" && consented && rec) {
          reliabilityRecords[uid] = rec;
        }
      });
      riskSummary = {
        withCompletedHistory,
        withoutHistory: Math.max(0, memberIds.length - withCompletedHistory),
      };
    }
  }

  const [{ data: expensesData }, { data: paymentsData }, { data: disbursementsData }] =
    await Promise.all([
      supabase
        .from("expenses")
        .select(`
          *,
          expense_splits(*),
          users!expenses_paid_by_user_id_fkey (id, display_name, avatar_url)
        `)
        .eq("group_id", params.groupId)
        .order("date", { ascending: false }),
      supabase
        .from("expense_payments")
        .select("id, expense_id, split_id, user_id, amount, payment_date, payment_method, reference")
        .eq("group_id", params.groupId)
        .order("payment_date", { ascending: false }),
      supabase
        .from("expense_disbursements")
        .select("id, expense_id, amount, paid_to, paid_by, payment_date, reference")
        .eq("group_id", params.groupId)
        .order("payment_date", { ascending: false }),
    ]);

  const paymentsByExpense = new Map<string, MemberPayment[]>();
  (paymentsData as MemberPayment[] | null)?.forEach((payment) => {
    const existing = paymentsByExpense.get(payment.expense_id) || [];
    existing.push(payment);
    paymentsByExpense.set(payment.expense_id, existing);
  });

  const disbursementsByExpense = new Map<string, ExpenseDisbursement[]>();
  (disbursementsData as ExpenseDisbursement[] | null)?.forEach((d) => {
    const existing = disbursementsByExpense.get(d.expense_id) || [];
    existing.push(d);
    disbursementsByExpense.set(d.expense_id, existing);
  });

  const expenses: Expense[] = (expensesData as any) ?? [];

  // Calculate reimbursement balances and group collection obligations separately
  const memberBalances: { [key: string]: number } = {};
  const memberCollectionDue: { [key: string]: number } = {};
  members.forEach((member) => {
    memberBalances[member.id] = 0;
    memberCollectionDue[member.id] = 0;
  });

  expenses.forEach((expense) => {
    const fundingType = normalizeFundingType(expense.funding_type, expense.paid_by_user_id);

    if (fundingType === "reimbursement" && expense.paid_by_user_id) {
      expense.expense_splits.forEach((split) => {
        const remaining = getSplitRemainingAmount(split);
        if (remaining > 0 && split.user_id !== expense.paid_by_user_id) {
          memberBalances[expense.paid_by_user_id!] =
            (memberBalances[expense.paid_by_user_id!] || 0) + remaining;
          memberBalances[split.user_id] = (memberBalances[split.user_id] || 0) - remaining;
        }
      });
    } else if (fundingType === "partial_advance") {
      const advanceAmount = Number(expense.advance_amount || 0);
      const payerSplit = expense.paid_by_user_id
        ? expense.expense_splits.find((s) => s.user_id === expense.paid_by_user_id)
        : undefined;
      const excessAdvance = payerSplit
        ? Math.max(0, advanceAmount - Number(payerSplit.amount || 0))
        : advanceAmount;

      if (expense.paid_by_user_id && excessAdvance > 0) {
        memberBalances[expense.paid_by_user_id] =
          (memberBalances[expense.paid_by_user_id] || 0) + excessAdvance;
      }

      expense.expense_splits.forEach((split) => {
        const remaining = getSplitRemainingAmount(split);
        if (remaining > 0) {
          memberCollectionDue[split.user_id] = (memberCollectionDue[split.user_id] || 0) + remaining;
        }
      });
    } else {
      expense.expense_splits.forEach((split) => {
        const remaining = getSplitRemainingAmount(split);
        if (remaining > 0) {
          memberCollectionDue[split.user_id] = (memberCollectionDue[split.user_id] || 0) + remaining;
        }
      });
    }
  });

  const membersWithBalances = members.map((member) => ({
    ...member,
    balance: memberBalances[member.id] || 0,
    collectionDue: memberCollectionDue[member.id] || 0,
  }));

  const positiveCreditorsCount = membersWithBalances.filter((m) => m.balance > 0).length;
  const currentUserBalance = memberBalances[currentUser.id] || 0;
  const isOwner = await isGroupAdmin(supabase, params.groupId, currentUser.id);

  let myPayoutAccount: MemberPayoutAccount | null = null;
  let myPayoutAccounts: MemberPayoutAccount[] = [];
  let registeredPayoutUserIds: string[] = [];
  let turnPayoutAccount: MemberPayoutAccount | null = null;
  let payoutAccountAccessLogs: PayoutAccountAccessLog[] = [];
  let payoutAccessLogs: Array<{
    id: string;
    payout_account_id: string;
    accessed_by: string;
    cycle_id: string;
    round_id: string;
    accessed_at: string;
    access_reason: string;
  }> = [];
  let commitmentDeclarations: MemberCommitmentDeclaration[] = [];
  let defaultResolutions: Array<{
    id: string;
    default_id: string;
    resolution_type: 'Recovery' | 'Reserve' | 'Replacement' | 'Extension';
    amount_resolved: number;
    approved_by: string | null;
    resolution_date: string;
    notes: string | null;
    created_at?: string | null;
  }> = [];
  let pendingPayoutOtpRequests: Array<{
    id: string;
    user_id: string;
    group_id: string | null;
    purpose?: string;
    delivery_channel: string;
    status: string;
    created_at: string;
    expires_at: string;
  }> = [];

  if (isRotational && rotationalCycle) {
    const {
      decryptPayoutValue,
      maskServerAccountNumber,
      normalizePayoutVerificationStatus,
      selectActivePayoutAccount,
    } = await import("@/lib/security/payout-crypto");
    const privilegedDb = createPrivilegedServerClient();
    const memberIds = members.map((m) => m.id);
    const defaultIds = rotationalDefaults.map((d) => d.id).filter(Boolean);
    const [
      myAccExtendedRes,
      { data: cycleSelectedAccData },
      { data: regStatusData },
      { data: accessLogsData },
      { data: standardAccessLogsData },
      { data: declData },
      { data: resolutionsData },
      { data: pendingOtpData },
    ] = await Promise.all([
      privilegedDb
        .from("member_payout_accounts")
        .select(
          "id, user_id, bank_name, account_number_encrypted, account_number, account_name, account_type, verification_status, is_active, created_at, updated_at"
        )
        .eq("user_id", currentUser.id)
        .order("is_active", { ascending: false })
        .order("updated_at", { ascending: false }),
      supabase
        .from("rotational_cycle_payout_accounts")
        .select("user_id, payout_account_id")
        .eq("cycle_id", rotationalCycle.id)
        .eq("user_id", currentUser.id)
        .maybeSingle(),
      memberIds.length > 0
        ? privilegedDb
            .from("member_payout_accounts")
            .select("user_id")
            .in("user_id", memberIds)
        : Promise.resolve({ data: [] as { user_id: string }[] }),
      supabase
        .from("payout_account_access_logs")
        .select(
          "id, cycle_id, round_id, round_number, group_id, account_owner_user_id, accessed_by_user_id, accessor_role, accessed_at, revoked_at"
        )
        .eq("cycle_id", rotationalCycle.id)
        .order("accessed_at", { ascending: false })
        .limit(50),
      supabase
        .from("payout_access_logs")
        .select("id, payout_account_id, accessed_by, cycle_id, round_id, accessed_at, access_reason")
        .eq("cycle_id", rotationalCycle.id)
        .order("accessed_at", { ascending: false })
        .limit(50),
      supabase
        .from("member_commitment_declarations")
        .select(
          "id, cycle_id, user_id, agreed_amount, collection_position, agreement_version, accepted_at"
        )
        .eq("cycle_id", rotationalCycle.id),
      defaultIds.length > 0
        ? supabase
            .from("default_resolutions")
            .select("id, default_id, resolution_type, amount_resolved, approved_by, resolution_date, notes, created_at")
            .in("default_id", defaultIds)
            .order("resolution_date", { ascending: false })
        : Promise.resolve({ data: [] }),
      isOwner
        ? privilegedDb
            .from("member_verification_codes")
            .select("id, user_id, group_id, purpose, delivery_channel, status, created_at, expires_at")
            .eq("group_id", params.groupId)
            .in("purpose", ["update_payout_account", "guest_account_recovery"])
            .eq("status", "pending_admin_dispatch")
            .is("consumed_at", null)
            .gt("expires_at", new Date().toISOString())
            .order("created_at", { ascending: false })
        : Promise.resolve({ data: [] }),
    ]);

    let rawMyAccounts = myAccExtendedRes.data as
      | Array<{
          id?: string;
          user_id: string;
          bank_name: string;
          account_number_encrypted?: string | null;
          account_number?: string | null;
          account_name: string;
          account_type?: string | null;
          verification_status?: string | null;
          is_active?: boolean | null;
          created_at?: string | null;
          updated_at?: string | null;
        }>
      | null;

    if (
      myAccExtendedRes.error &&
      (myAccExtendedRes.error.code === "42703" || myAccExtendedRes.error.code === "PGRST204")
    ) {
      const { data: legacyAccs } = await privilegedDb
        .from("member_payout_accounts")
        .select("user_id, bank_name, account_number, account_name, account_type, created_at, updated_at")
        .eq("user_id", currentUser.id);
      rawMyAccounts = (legacyAccs as typeof rawMyAccounts) || [];
    }

    const cycleSelectedAccountId =
      (cycleSelectedAccData as { payout_account_id?: string | null } | null)?.payout_account_id || null;

    // Never pass unmasked full bank account numbers in initial SSR props.
    // Owners reveal full numbers via the authorized revealOwnPayoutAccount server action.
    myPayoutAccounts = (rawMyAccounts || []).map((acc) => ({
      id: acc.id,
      user_id: acc.user_id,
      bank_name: acc.bank_name,
      account_number: maskServerAccountNumber(
        acc.account_number_encrypted || acc.account_number
      ),
      account_name: decryptPayoutValue(acc.account_name),
      account_type: acc.account_type,
      verification_status: normalizePayoutVerificationStatus(acc.verification_status),
      is_active: cycleSelectedAccountId ? acc.id === cycleSelectedAccountId : acc.is_active !== false,
      created_at: acc.created_at,
      updated_at: acc.updated_at,
      is_masked: true,
    }));

    myPayoutAccount = selectActivePayoutAccount(myPayoutAccounts, cycleSelectedAccountId);

    registeredPayoutUserIds = Array.from(
      new Set(((regStatusData as { user_id: string }[] | null) || []).map((r) => r.user_id))
    );
    payoutAccountAccessLogs = (accessLogsData as PayoutAccountAccessLog[] | null) || [];
    payoutAccessLogs = (standardAccessLogsData as typeof payoutAccessLogs | null) || [];
    commitmentDeclarations = (declData as MemberCommitmentDeclaration[] | null) || [];
    defaultResolutions = (resolutionsData as typeof defaultResolutions | null) || [];
    pendingPayoutOtpRequests = (pendingOtpData as typeof pendingPayoutOtpRequests | null) || [];

    if (rotationalCycle.status === "active") {
      const activeTurnRound = rotationalRounds.find(
        (r) =>
          r.round_number === rotationalCycle.current_round && r.payout_status !== "paid_out"
      );

      if (activeTurnRound) {
        const hasOpenAccessLog = payoutAccountAccessLogs.some(
          (log) =>
            log.round_id === activeTurnRound.id &&
            log.accessed_by_user_id === currentUser.id &&
            !log.revoked_at
        );

        if (hasOpenAccessLog) {
          const [turnAccRes, { data: turnCycleBinding }] = await Promise.all([
            privilegedDb
              .from("member_payout_accounts")
              .select(
                "id, user_id, bank_name, account_number_encrypted, account_number, account_name, account_type, verification_status, is_active, created_at, updated_at"
              )
              .eq("user_id", activeTurnRound.recipient_user_id),
            supabase
              .from("rotational_cycle_payout_accounts")
              .select("payout_account_id")
              .eq("cycle_id", rotationalCycle.id)
              .eq("user_id", activeTurnRound.recipient_user_id)
              .maybeSingle(),
          ]);

          let rawTurnAccs = turnAccRes.data as typeof rawMyAccounts;
          if (
            turnAccRes.error &&
            (turnAccRes.error.code === "42703" || turnAccRes.error.code === "PGRST204")
          ) {
            const { data: legacyTurnAccs } = await privilegedDb
              .from("member_payout_accounts")
              .select("user_id, bank_name, account_number, account_name, account_type, updated_at")
              .eq("user_id", activeTurnRound.recipient_user_id);
            rawTurnAccs = (legacyTurnAccs as typeof rawMyAccounts) || [];
          }

          const chosenTurnAcc = selectActivePayoutAccount(
            rawTurnAccs || [],
            (turnCycleBinding as { payout_account_id?: string | null } | null)?.payout_account_id ||
              null
          );

          if (chosenTurnAcc) {
            turnPayoutAccount = {
              id: chosenTurnAcc.id,
              user_id: chosenTurnAcc.user_id,
              bank_name: chosenTurnAcc.bank_name,
              account_number: decryptPayoutValue(
                chosenTurnAcc.account_number_encrypted || chosenTurnAcc.account_number
              ),
              account_name: decryptPayoutValue(chosenTurnAcc.account_name),
              account_type: chosenTurnAcc.account_type,
              verification_status: normalizePayoutVerificationStatus(
                chosenTurnAcc.verification_status
              ),
              is_active: chosenTurnAcc.is_active !== false,
              updated_at: chosenTurnAcc.updated_at,
              is_masked: false,
            };
          }
        }
      }
    }
  }

  const getInitials = (name: string | null) => {
    return name?.split(" ").map((n) => n[0]).join("") || "U";
  };

  return (
    <div className="flex min-h-screen w-full flex-col">
      <Header />
      <main className="flex-1 bg-background p-4 md:p-8">
        <div className="container mx-auto">
          {isNewMember && (
            <Card className="mb-6 bg-primary/10 border-primary/20 animate-in fade-in">
              <CardContent className="p-6 text-center">
                <h3 className="font-headline text-2xl mb-2">Welcome 🎉</h3>
                <p className="text-muted-foreground">You’ve joined {groupData.name}.</p>
              </CardContent>
            </Card>
          )}

          <div className="flex flex-col md:flex-row items-start gap-6 mb-8">
            <Image
              src={groupData.icon_url || "/placeholder.png"}
              alt={groupData.name}
              width={100}
              height={100}
              className="rounded-xl object-cover aspect-square"
            />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-headline text-4xl">{groupData.name}</h1>
                {isRotational && (
                  <Badge variant="outline">Rotational Ajo</Badge>
                )}
                {isSavings && (
                  <Badge className="bg-emerald-600 text-white hover:bg-emerald-700">
                    Accumulated Savings
                  </Badge>
                )}
              </div>
              <p className="text-muted-foreground">{members.length} members</p>
            </div>
            <div className="ml-auto flex flex-wrap gap-2">
              {isGuest && (
                <Button asChild variant="outline">
                  <Link href="/profile">Guest Profile &amp; Leave</Link>
                </Button>
              )}
              {isOwner && (
                <Button asChild variant="outline">
                  <Link href={`/groups/${groupData.id}/add-members`}>
                    <UserPlus className="mr-2 h-4 w-4" />
                    Add Members
                  </Link>
                </Button>
              )}
              {!isRotational && !isSavings && (
                isGuest ? (
                  <GuestGatedButton featureName="Add Group Expenses">
                    <PlusCircle className="mr-2 h-4 w-4" />
                    Add Expense
                  </GuestGatedButton>
                ) : (
                  <Button asChild>
                    <Link href={`/groups/${groupData.id}/add-expense`}>
                      <PlusCircle className="mr-2 h-4 w-4" />
                      Add Expense
                    </Link>
                  </Button>
                )
              )}
            </div>
          </div>

          {isRotational && rotationalCycle ? (
            <RotationalGroupView
              groupId={groupData.id}
              groupName={groupData.name}
              currentUserId={currentUser.id}
              senderPhoneNumber={currentUser.phone_number}
              isAdmin={isOwner}
              members={members}
              cycle={rotationalCycle}
              slots={rotationalSlots}
              rounds={rotationalRounds}
              contributions={rotationalContributions}
              paymentClaims={rotationalPaymentClaims}
              orderHistory={rotationalOrderHistory}
              defaults={rotationalDefaults}
              reliabilityRecords={reliabilityRecords}
              riskSummary={riskSummary}
              myPayoutAccount={myPayoutAccount}
              myPayoutAccounts={myPayoutAccounts}
              registeredPayoutUserIds={registeredPayoutUserIds}
              turnPayoutAccount={turnPayoutAccount}
              payoutAccountAccessLogs={payoutAccountAccessLogs}
              payoutAccessLogs={payoutAccessLogs}
              commitmentDeclarations={commitmentDeclarations}
              defaultResolutions={defaultResolutions}
              pendingPayoutOtpRequests={pendingPayoutOtpRequests}
            />
          ) : isSavings && savingsPlan ? (
            <SavingsGroupView
              groupId={groupData.id}
              groupName={groupData.name}
              ownerId={groupData.owner_id}
              currentUserId={currentUser.id}
              isAdmin={isOwner}
              plan={savingsPlan}
              members={members}
              contributions={savingsContributions}
              withdrawals={savingsWithdrawals}
            />
          ) : (
          <div className="grid gap-8 lg:grid-cols-3">
            <div className="lg:col-span-2 space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Recorded Expenses</CardTitle>
                  <CardDescription>A record of all costs shared in this group.</CardDescription>
                </CardHeader>
                <CardContent>
                  {expenses.length > 0 ? (
                    <div className="space-y-4">
                      {expenses.map((expense) => {
                        const fundingType = normalizeFundingType(
                          expense.funding_type,
                          expense.paid_by_user_id
                        );
                        const isReimbursement = fundingType === "reimbursement";
                        const isPartialAdvance = fundingType === "partial_advance";
                        const isCollectionMode =
                          fundingType === "group_collection" || isPartialAdvance;

                        const displayTitle = expense.title || expense.description;
                        const payer = expense.users;
                        const isViewerPayer =
                          !isReimbursement
                            ? isPartialAdvance && currentUser.id === expense.paid_by_user_id
                            : currentUser.id === expense.paid_by_user_id;
                        const isCreator = expense.created_by === currentUser.id;

                        const canManageCollection =
                          isOwner || isCreator || (isPartialAdvance && isViewerPayer);

                        const unpaidOwedToViewer =
                          isReimbursement && isViewerPayer
                            ? expense.expense_splits
                                .filter((s) => s.user_id !== expense.paid_by_user_id)
                                .reduce((sum, s) => sum + getSplitRemainingAmount(s), 0)
                            : 0;

                        const advanceAmount = Number(expense.advance_amount || 0);
                        const payerSplit = expense.paid_by_user_id
                          ? expense.expense_splits.find((s) => s.user_id === expense.paid_by_user_id)
                          : undefined;
                        const payerCoveredByAdvance = isPartialAdvance && payerSplit
                          ? Math.min(Number(payerSplit.amount || 0), advanceAmount)
                          : 0;

                        const totalCollectedOnSplits = expense.expense_splits.reduce(
                          (sum, s) => sum + getSplitPaidAmount(s),
                          0
                        );
                        const poolFundsCollected = isPartialAdvance
                          ? Math.max(0, totalCollectedOnSplits - payerCoveredByAdvance)
                          : totalCollectedOnSplits;
                        const outstandingCollection = Math.max(
                          0,
                          expense.expense_splits.reduce(
                            (sum, s) => sum + getSplitRemainingAmount(s),
                            0
                          )
                        );
                        const collectionPercent =
                          expense.amount > 0
                            ? Math.min(100, Math.round((totalCollectedOnSplits / expense.amount) * 100))
                            : 0;
                        const allContributed =
                          expense.expense_splits.length > 0 &&
                          expense.expense_splits.every((s) => getSplitRemainingAmount(s) <= 0.01);

                        const expenseDisbursements = disbursementsByExpense.get(expense.id) || [];
                        const expenseMemberPayments = paymentsByExpense.get(expense.id) || [];

                        const disbursedSum = expenseDisbursements.reduce(
                          (sum, d) => sum + Number(d.amount || 0),
                          0
                        );
                        const effectivePaidToProvider = expense.provider_paid
                          ? Math.max(expense.amount, disbursedSum)
                          : Math.max(disbursedSum, advanceAmount);
                        const poolFundsDisbursed = isPartialAdvance
                          ? Math.max(0, effectivePaidToProvider - advanceAmount)
                          : effectivePaidToProvider;
                        const remainingGroupFunds = Math.max(
                          0,
                          poolFundsCollected - poolFundsDisbursed
                        );
                        const remainingBillBalance = Math.max(
                          0,
                          expense.amount - effectivePaidToProvider
                        );
                        const isProviderPaid =
                          Boolean(expense.provider_paid) ||
                          (isCollectionMode && effectivePaidToProvider >= expense.amount - 0.01);

                        const collectionStatus = allContributed
                          ? "Fully Collected"
                          : totalCollectedOnSplits > 0
                          ? "Partially Collected"
                          : "Awaiting Contributions";

                        const paymentStatus = isProviderPaid
                          ? "Paid"
                          : effectivePaidToProvider > 0
                          ? "Partially Paid"
                          : "Unpaid";

                        return (
                          <Card key={expense.id}>
                            <CardHeader>
                              <div className="flex justify-between items-start gap-4">
                                <div>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <CardTitle className="text-lg">{displayTitle}</CardTitle>
                                    {fundingType === "group_collection" && (
                                      <Badge variant="outline">Group Collection</Badge>
                                    )}
                                    {isPartialAdvance && (
                                      <Badge variant="outline">Partial Advance</Badge>
                                    )}
                                  </div>
                                  <CardDescription>
                                    {fundingType === "group_collection"
                                      ? `Target collection · ${new Date(expense.date).toLocaleDateString()}`
                                      : isPartialAdvance
                                      ? `Advance ₦${advanceAmount.toLocaleString()} paid by ${
                                          payer?.id === currentUser.id
                                            ? "You"
                                            : payer?.display_name || "Member"
                                        } · ${new Date(expense.date).toLocaleDateString()}`
                                      : `Paid by ${
                                          payer?.id === currentUser.id
                                            ? "You"
                                            : payer?.display_name || "Member"
                                        } on ${new Date(expense.date).toLocaleDateString()}`}
                                  </CardDescription>
                                  {expense.title &&
                                    expense.description &&
                                    expense.title !== expense.description && (
                                      <p className="text-xs text-muted-foreground mt-1">
                                        {expense.description}
                                      </p>
                                    )}
                                </div>
                                <div className="text-right space-y-1">
                                  <p className="font-bold text-lg">
                                    ₦{expense.amount.toLocaleString()}
                                  </p>
                                  {isCollectionMode ? (
                                    <div className="flex flex-wrap justify-end gap-1.5">
                                      <Badge variant="secondary">{collectionStatus}</Badge>
                                      <Badge
                                        variant={isProviderPaid ? "outline" : "secondary"}
                                        className={
                                          isProviderPaid
                                            ? "text-primary border-primary/30"
                                            : effectivePaidToProvider > 0
                                            ? "border-amber-500/40 bg-amber-50 text-amber-700"
                                            : ""
                                        }
                                      >
                                        Payment: {paymentStatus}
                                      </Badge>
                                    </div>
                                  ) : (
                                    unpaidOwedToViewer > 0 && (
                                      <p className="text-xs font-medium text-primary">
                                        Amount owed to you: ₦{unpaidOwedToViewer.toLocaleString()}
                                      </p>
                                    )
                                  )}
                                  {expense.is_pay_when_you_can && (
                                    <Badge variant="secondary">Pay when you can</Badge>
                                  )}
                                </div>
                              </div>
                            </CardHeader>
                            <CardContent>
                              {isCollectionMode && (
                                <div className="mb-4 rounded-lg border bg-muted/30 p-3 space-y-3">
                                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                                    <span className="font-medium">
                                      Collection progress: ₦{totalCollectedOnSplits.toLocaleString()} / ₦
                                      {expense.amount.toLocaleString()}
                                    </span>
                                    <span className="font-medium">{collectionPercent}%</span>
                                  </div>
                                  <Progress value={collectionPercent} className="h-2" />
                                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                                    <div>
                                      <p className="text-muted-foreground">
                                        {isPartialAdvance ? "Pool Funds Collected" : "Contributions Collected"}
                                      </p>
                                      <p className="font-semibold text-sm">
                                        ₦{poolFundsCollected.toLocaleString()}
                                      </p>
                                    </div>
                                    <div>
                                      <p className="text-muted-foreground">Paid to Provider</p>
                                      <p className="font-semibold text-sm">
                                        ₦{effectivePaidToProvider.toLocaleString()}
                                      </p>
                                    </div>
                                    <div>
                                      <p className="text-muted-foreground">Remaining Group Funds</p>
                                      <p className="font-semibold text-sm text-primary">
                                        ₦{remainingGroupFunds.toLocaleString()}
                                      </p>
                                    </div>
                                    <div>
                                      <p className="text-muted-foreground">Outstanding Contributions</p>
                                      <p className="font-semibold text-sm">
                                        ₦{outstandingCollection.toLocaleString()}
                                      </p>
                                    </div>
                                  </div>

                                  {isPartialAdvance && payer && (() => {
                                    const excessAdvance = payerSplit
                                      ? Math.max(0, advanceAmount - Number(payerSplit.amount || 0))
                                      : advanceAmount;
                                    if (excessAdvance <= 0) return null;
                                    return (
                                      <p className="text-xs text-primary font-medium">
                                        {payer.id === currentUser.id
                                          ? `You advanced ₦${advanceAmount.toLocaleString()} (₦${excessAdvance.toLocaleString()} owed back to you after your ₦${Number(payerSplit?.amount || 0).toLocaleString()} share).`
                                          : `${payer.display_name || "Member"} advanced ₦${advanceAmount.toLocaleString()} (₦${excessAdvance.toLocaleString()} owed back to them after their ₦${Number(payerSplit?.amount || 0).toLocaleString()} share).`}
                                      </p>
                                    );
                                  })()}

                                  {!isProviderPaid && (
                                    <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2.5 text-xs">
                                      <span className="text-muted-foreground">
                                        {remainingGroupFunds > 0
                                          ? `₦${remainingGroupFunds.toLocaleString()} in collected funds available to pay the provider (₦${remainingBillBalance.toLocaleString()} left on bill).`
                                          : "Collect member contributions before recording a provider payment."}
                                      </span>
                                      {(isOwner || isCreator) && (
                                        <RecordProviderPaymentDialog
                                          expenseId={expense.id}
                                          expenseTitle={displayTitle}
                                          groupId={groupData.id}
                                          members={members}
                                          defaultPayerId={currentUser.id}
                                          remainingGroupFunds={remainingGroupFunds}
                                          remainingBillBalance={remainingBillBalance}
                                        />
                                      )}
                                    </div>
                                  )}

                                  {expenseDisbursements.length > 0 && (
                                    <div className="border-t pt-2.5 space-y-1.5">
                                      <p className="text-xs font-medium text-muted-foreground">
                                        Provider Disbursements
                                      </p>
                                      <ul className="space-y-1 text-xs">
                                        {expenseDisbursements.map((disbursement) => {
                                          const payerMember = userMap.get(disbursement.paid_by);
                                          return (
                                            <li
                                              key={disbursement.id}
                                              className="flex flex-wrap items-center justify-between gap-2 rounded bg-background px-2.5 py-1.5"
                                            >
                                              <span>
                                                Paid <strong>₦{Number(disbursement.amount).toLocaleString()}</strong> to{" "}
                                                <strong>{disbursement.paid_to}</strong> by{" "}
                                                {payerMember?.display_name || "Member"} on{" "}
                                                {new Date(disbursement.payment_date).toLocaleDateString()}
                                              </span>
                                              {disbursement.reference && (
                                                <span className="text-muted-foreground font-mono">
                                                  Ref: {disbursement.reference}
                                                </span>
                                              )}
                                            </li>
                                          );
                                        })}
                                      </ul>
                                    </div>
                                  )}
                                </div>
                              )}

                              <Separator className="my-2" />
                              <div className="mt-4">
                                <div className="flex items-center justify-between px-2 pb-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                                  <span>Member</span>
                                  <span>{isCollectionMode ? "Contribution & Status" : "Position"}</span>
                                </div>
                                <ul className="space-y-2 text-sm">
                                  {isReimbursement && payer && (
                                    <li className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-md bg-background">
                                      <div className="flex items-center gap-2">
                                        <Avatar className="h-6 w-6">
                                          <AvatarImage src={payer.avatar_url || undefined} />
                                          <AvatarFallback>{getInitials(payer.display_name)}</AvatarFallback>
                                        </Avatar>
                                        <span className="font-medium">
                                          {payer.id === currentUser.id
                                            ? "You"
                                            : payer.display_name || "Member"}
                                        </span>
                                      </div>
                                      {(() => {
                                        const totalOwedToPayer = expense.expense_splits
                                          .filter((s) => s.user_id !== expense.paid_by_user_id)
                                          .reduce((sum, s) => sum + getSplitRemainingAmount(s), 0);
                                        return totalOwedToPayer > 0 ? (
                                          <Badge
                                            variant="outline"
                                            className="text-primary border-primary/30 font-medium"
                                          >
                                            Gets back ₦{totalOwedToPayer.toLocaleString()}
                                          </Badge>
                                        ) : (
                                          <Badge variant="outline" className="text-muted-foreground">
                                            All settled
                                          </Badge>
                                        );
                                      })()}
                                    </li>
                                  )}

                                  {expense.expense_splits.map((split) => {
                                    const member = userMap.get(split.user_id);
                                    if (!member) return null;
                                    if (isReimbursement && split.user_id === expense.paid_by_user_id) {
                                      return null;
                                    }

                                    const isViewerDebtor = member.id === currentUser.id;
                                    const memberLabel = member.display_name || "Group Member";
                                    const payerName = payer?.display_name || "Payer";
                                    const paidAmount = getSplitPaidAmount(split);
                                    const remainingAmount = getSplitRemainingAmount(split);
                                    const splitStatus = getSplitStatus(split);

                                    if (isCollectionMode) {
                                      // Section 7: collection reminders only for Admin / Creator (or partial_advance creditor),
                                      // never to self, never to fully paid member, never if fully funded or provider paid.
                                      const canRemindThisMember =
                                        canManageCollection &&
                                        !isViewerDebtor &&
                                        remainingAmount > 0 &&
                                        !allContributed &&
                                        !isProviderPaid;

                                      return (
                                        <li
                                          key={split.id}
                                          className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-md bg-background"
                                        >
                                          <div className="flex items-center gap-2">
                                            <Avatar className="h-6 w-6">
                                              <AvatarImage src={member.avatar_url || undefined} />
                                              <AvatarFallback>{getInitials(member.display_name)}</AvatarFallback>
                                            </Avatar>
                                            <div>
                                              <span className="font-medium">
                                                {isViewerDebtor ? "You" : memberLabel}
                                              </span>
                                              <span className="text-muted-foreground">
                                                {" "}
                                                · ₦{Number(split.amount).toLocaleString()}
                                                {remainingAmount > 0 &&
                                                  ` (Paid: ₦${paidAmount.toLocaleString()} · Outstanding: ₦${remainingAmount.toLocaleString()})`}
                                              </span>
                                            </div>
                                          </div>
                                          {splitStatus === "paid" ? (
                                            <Badge variant="outline" className="text-primary border-primary/30">
                                              Paid
                                            </Badge>
                                          ) : (
                                            <div className="flex flex-wrap items-center gap-2">
                                              <Badge
                                                variant="outline"
                                                className={
                                                  isViewerDebtor || splitStatus === "partially_paid"
                                                    ? "border-amber-500/40 bg-amber-50 text-amber-700"
                                                    : ""
                                                }
                                              >
                                                {splitStatus === "partially_paid"
                                                  ? `Partially Paid (₦${remainingAmount.toLocaleString()} left)`
                                                  : isViewerDebtor
                                                  ? `Pending (₦${remainingAmount.toLocaleString()})`
                                                  : "Pending"}
                                              </Badge>
                                              {canManageCollection && (
                                                <RecordMemberPaymentDialog
                                                  splitId={split.id}
                                                  groupId={groupData.id}
                                                  expenseTitle={displayTitle}
                                                  memberName={memberLabel}
                                                  remainingAmount={remainingAmount}
                                                />
                                              )}
                                              {canRemindThisMember && (
                                                <Dialog>
                                                  <DialogTrigger asChild>
                                                    <Button variant="ghost" size="sm">
                                                      <Handshake className="h-4 w-4 mr-1" />
                                                      Remind {memberLabel}
                                                    </Button>
                                                  </DialogTrigger>
                                                  <DialogContent className="max-h-[90vh] overflow-y-auto">
                                                    <DialogHeader>
                                                      <DialogTitle>Send a Gentle Reminder</DialogTitle>
                                                    </DialogHeader>
                                                    <GentleReminderForm
                                                      recipient={member}
                                                      expense={expense}
                                                      groupName={groupData.name}
                                                      groupId={groupData.id}
                                                      senderPhoneNumber={currentUser.phone_number}
                                                      remainingAmount={remainingAmount}
                                                      amountPaid={paidAmount}
                                                      totalShareAmount={Number(split.amount)}
                                                    />
                                                  </DialogContent>
                                                </Dialog>
                                              )}
                                            </div>
                                          )}
                                        </li>
                                      );
                                    }

                                    // Reimbursement split row
                                    const canRemindDebtor =
                                      isViewerPayer && !isViewerDebtor && remainingAmount > 0;
                                    const canRecordReimbursement =
                                      (isViewerPayer || isOwner) && remainingAmount > 0;

                                    return (
                                      <li
                                        key={split.id}
                                        className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-md bg-background"
                                      >
                                        <div className="flex items-center gap-2">
                                          <Avatar className="h-6 w-6">
                                            <AvatarImage src={member.avatar_url || undefined} />
                                            <AvatarFallback>{getInitials(member.display_name)}</AvatarFallback>
                                          </Avatar>
                                          <div>
                                            <span className="font-medium">
                                              {isViewerDebtor ? "You" : memberLabel}
                                            </span>
                                            {splitStatus === "partially_paid" && (
                                              <span className="text-xs text-muted-foreground">
                                                {" "}
                                                (Paid ₦{paidAmount.toLocaleString()} of ₦
                                                {Number(split.amount).toLocaleString()})
                                              </span>
                                            )}
                                          </div>
                                        </div>
                                        {splitStatus === "paid" ? (
                                          <Badge variant="outline" className="text-primary border-primary/30">
                                            Settled ₦{Number(split.amount).toLocaleString()}
                                          </Badge>
                                        ) : isViewerDebtor ? (
                                          <div className="flex flex-wrap items-center gap-2">
                                            <Badge
                                              variant="outline"
                                              className="border-amber-500/40 bg-amber-50 text-amber-700"
                                            >
                                              You owe {payerName} ₦{remainingAmount.toLocaleString()}
                                            </Badge>
                                            <span className="text-xs font-medium text-muted-foreground">
                                              Pay {payerName} ₦{remainingAmount.toLocaleString()}
                                            </span>
                                          </div>
                                        ) : (
                                          <div className="flex flex-wrap items-center gap-2">
                                            <span className="text-xs font-medium text-amber-700">
                                              {isViewerPayer ? "Owes you" : `Owes ${payerName}`} ₦
                                              {remainingAmount.toLocaleString()}
                                            </span>
                                            {canRecordReimbursement && (
                                              <RecordMemberPaymentDialog
                                                splitId={split.id}
                                                groupId={groupData.id}
                                                expenseTitle={displayTitle}
                                                memberName={memberLabel}
                                                remainingAmount={remainingAmount}
                                              />
                                            )}
                                            {canRemindDebtor && (
                                              <Dialog>
                                                <DialogTrigger asChild>
                                                  <Button variant="ghost" size="sm">
                                                    <Handshake className="h-4 w-4 mr-1" />
                                                    Remind {memberLabel}
                                                  </Button>
                                                </DialogTrigger>
                                                <DialogContent className="max-h-[90vh] overflow-y-auto">
                                                  <DialogHeader>
                                                    <DialogTitle>Send a Gentle Reminder</DialogTitle>
                                                  </DialogHeader>
                                                  <GentleReminderForm
                                                    recipient={member}
                                                    expense={expense}
                                                    groupName={groupData.name}
                                                    groupId={groupData.id}
                                                    senderPhoneNumber={currentUser.phone_number}
                                                    remainingAmount={remainingAmount}
                                                    amountPaid={paidAmount}
                                                    totalShareAmount={Number(split.amount)}
                                                  />
                                                </DialogContent>
                                              </Dialog>
                                            )}
                                          </div>
                                        )}
                                      </li>
                                    );
                                  })}
                                </ul>
                              </div>

                              {expenseMemberPayments.length > 0 && (
                                <div className="mt-4 border-t pt-3 space-y-1.5">
                                  <p className="text-xs font-medium text-muted-foreground">
                                    Recorded Member Payments
                                  </p>
                                  <ul className="space-y-1 text-xs">
                                    {expenseMemberPayments.map((payment) => {
                                      const payerMember = userMap.get(payment.user_id);
                                      return (
                                        <li
                                          key={payment.id}
                                          className="flex flex-wrap items-center justify-between gap-2 rounded bg-muted/30 px-2.5 py-1.5"
                                        >
                                          <span>
                                            <strong>
                                              {payment.user_id === currentUser.id
                                                ? "You"
                                                : payerMember?.display_name || "Member"}
                                            </strong>{" "}
                                            paid <strong>₦{Number(payment.amount).toLocaleString()}</strong>{" "}
                                            ({payment.payment_method.replace(/_/g, " ")}) on{" "}
                                            {new Date(payment.payment_date).toLocaleDateString()}
                                          </span>
                                          {payment.reference && (
                                            <span className="text-muted-foreground font-mono">
                                              Ref: {payment.reference}
                                            </span>
                                          )}
                                        </li>
                                      );
                                    })}
                                  </ul>
                                </div>
                              )}
                            </CardContent>
                          </Card>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="text-center py-10 border-2 border-dashed rounded-lg">
                      <h3 className="text-lg font-semibold">No expenses yet.</h3>
                      <p className="text-muted-foreground mb-4">
                        Add the first expense or group collection to get things started.
                      </p>
                      {isGuest ? (
                        <GuestGatedButton featureName="Add Group Expenses">
                          <PlusCircle className="mr-2 h-4 w-4" />
                          Add an Expense
                        </GuestGatedButton>
                      ) : (
                        <Button asChild>
                          <Link href={`/groups/${groupData.id}/add-expense`}>
                            <PlusCircle className="mr-2 h-4 w-4" />
                            Add an Expense
                          </Link>
                        </Button>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Group Summary</CardTitle>
                  <CardDescription>
                    A summary of where everyone stands. The goal is to get everyone to &ldquo;All clear.&rdquo;
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-3">
                    {membersWithBalances.map((member) => {
                      const isViewer = member.id === currentUser.id;
                      let balanceLabel = "All clear";
                      if (member.balance > 0) {
                        balanceLabel = isViewer
                          ? `You are owed ₦${member.balance.toLocaleString()}`
                          : `Is owed ₦${member.balance.toLocaleString()}`;
                      } else if (member.balance < 0) {
                        const absAmount = Math.abs(member.balance).toLocaleString();
                        if (isViewer) {
                          balanceLabel = `You owe ₦${absAmount}`;
                        } else if (currentUserBalance > 0 && positiveCreditorsCount === 1) {
                          balanceLabel = `Owes you ₦${absAmount}`;
                        } else {
                          balanceLabel = `Owes ₦${absAmount}`;
                        }
                      }

                      return (
                        <li key={member.id} className="flex items-center justify-between text-sm">
                          <div className="flex items-center gap-3">
                            <Avatar className="h-8 w-8">
                              <AvatarImage src={member.avatar_url || undefined} />
                              <AvatarFallback>{getInitials(member.display_name)}</AvatarFallback>
                            </Avatar>
                            <span>{isViewer ? "You" : member.display_name || "Group Member"}</span>
                          </div>
                          <div className="text-right">
                            {(member.balance !== 0 || member.collectionDue === 0) && (
                              <span
                                className={`block font-medium ${
                                  member.balance > 0
                                    ? "text-primary"
                                    : member.balance < 0
                                    ? "text-amber-600"
                                    : "text-muted-foreground"
                                }`}
                              >
                                {balanceLabel}
                              </span>
                            )}
                            {member.collectionDue > 0 && (
                              <span className="block text-xs font-medium text-amber-700">
                                {isViewer
                                  ? `Contribution due: ₦${member.collectionDue.toLocaleString()}`
                                  : `Group contribution pending: ₦${member.collectionDue.toLocaleString()}`}
                              </span>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </CardContent>
              </Card>
            </div>
          </div>
          )}
        </div>
      </main>
    </div>
  );
}
