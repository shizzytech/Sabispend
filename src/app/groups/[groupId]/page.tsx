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
  type RotationalOrderChange,
  type RotationalPaymentClaim,
  type RotationalRound,
  type RotationalSlot,
} from "@/components/rotational-group-view";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { requireUser } from "@/lib/auth/require-user";
import { isGroupAdmin } from "@/lib/auth/group-admin";
import { createClient } from "@/lib/supabase/server";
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
  const currentUser = await requireUser();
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

  const { data: rotationalCycleData } = await supabase
    .from("rotational_cycles")
    .select(
      "id, group_id, description, contribution_amount, commitment_deposit_amount, frequency, custom_interval_days, start_date, target_members, deadline_day, payout_day, payout_offset_days, require_full_collection, current_round, total_rounds, status"
    )
    .eq("group_id", params.groupId)
    .maybeSingle();

  const rotationalCycle = rotationalCycleData as RotationalCycle | null;
  const isRotational = groupData.group_kind === "rotational" || Boolean(rotationalCycle);

  let rotationalSlots: RotationalSlot[] = [];
  let rotationalRounds: RotationalRound[] = [];
  let rotationalContributions: RotationalContribution[] = [];
  let rotationalPaymentClaims: RotationalPaymentClaim[] = [];
  let rotationalOrderHistory: RotationalOrderChange[] = [];

  if (isRotational && rotationalCycle) {
    const [
      { data: slotsData },
      { data: roundsData },
      { data: contribsData },
      { data: claimsData },
      { data: historyData },
    ] = await Promise.all([
      supabase
        .from("rotational_slots")
        .select("id, user_id, slot_order, has_collected, collected_at, confirmed, confirmed_at, deposit_expected, deposit_paid, deposit_applied, deposit_refunded, deposit_status, deposit_reference, deposit_refunded_at, guarantor_name, guarantor_contact, guarantor_status, guarantor_terms_accepted, guarantor_confirmed_at, guarantor_token")
        .eq("cycle_id", rotationalCycle.id)
        .order("slot_order", { ascending: true }),
      supabase
        .from("rotational_rounds")
        .select("id, round_number, recipient_user_id, contribution_deadline, due_date, expected_total, payout_status, paid_out_amount, paid_out_at, payout_reference, payout_proof_url")
        .eq("cycle_id", rotationalCycle.id)
        .order("round_number", { ascending: true }),
      supabase
        .from("rotational_contributions")
        .select("id, round_id, user_id, amount_due, amount_paid, status, paid_at, payment_method, reference")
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
    ]);

    rotationalSlots = (slotsData as RotationalSlot[] | null) || [];
    rotationalRounds = (roundsData as RotationalRound[] | null) || [];
    rotationalContributions = (contribsData as RotationalContribution[] | null) || [];
    rotationalPaymentClaims = (claimsData as RotationalPaymentClaim[] | null) || [];
    rotationalOrderHistory = (historyData as RotationalOrderChange[] | null) || [];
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
              </div>
              <p className="text-muted-foreground">{members.length} members</p>
            </div>
            <div className="ml-auto flex gap-2">
              {isOwner && (
                <Button asChild variant="outline">
                  <Link href={`/groups/${groupData.id}/add-members`}>
                    <UserPlus className="mr-2 h-4 w-4" />
                    Add Members
                  </Link>
                </Button>
              )}
              {!isRotational && (
                <Button asChild>
                  <Link href={`/groups/${groupData.id}/add-expense`}>
                    <PlusCircle className="mr-2 h-4 w-4" />
                    Add Expense
                  </Link>
                </Button>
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
                      <Button asChild>
                        <Link href={`/groups/${groupData.id}/add-expense`}>
                          <PlusCircle className="mr-2 h-4 w-4" />
                          Add an Expense
                        </Link>
                      </Button>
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
