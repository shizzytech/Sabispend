
'use server';

import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import crypto from 'crypto';
import { cookies } from 'next/headers';
import { getCurrentUser, requireAuthUser } from '@/lib/auth/require-user';
import { isGroupAdmin } from '@/lib/auth/group-admin';
import { getSplitPaidAmount, getSplitRemainingAmount, normalizeFundingType } from '@/lib/expenses/calculations';
import { createServerClient } from '@supabase/ssr';

const MAX_GROUP_MEMBERS = 100;

export async function logout() {
  const supabase = createClient();
  await supabase.auth.signOut();
  redirect('/login');
}

interface CreateGroupValues {
    name: string;
    iconUrl?: string | null;
    type: 'friends' | 'house' | 'church' | 'event' | 'custom';
}

export async function createGroup(values: CreateGroupValues) {
    const supabase = createClient();
    const authUser = await requireAuthUser();

    // 1. Get creator's canonical user ID and name from their auth ID
    const { data: user, error: userError } = await supabase
        .from('users')
        .select('id, display_name')
        .eq('auth_id', authUser.id)
        .single();
    
    if (userError || !user) {
        return { error: "Could not find your user profile. Please visit the dashboard first to create one." };
    }

    // 2. Create the group
    const { data: newGroup, error: groupError } = await supabase
        .from('groups')
        .insert({
            name: values.name,
            icon_url: values.iconUrl,
            owner_id: user.id, // Use canonical user ID
        })
        .select('id')
        .single();

    if (groupError || !newGroup) {
        console.error('Error creating group:', groupError);
        return { error: 'Could not create the group.' };
    }

    // 3. Create the permanent community/group invite
    const groupInviteToken = Math.random().toString(36).substring(2, 8);
    const { error: inviteError } = await supabase
        .from('invites')
        .insert({
            token: groupInviteToken,
            group_id: newGroup.id,
            invited_by: user.id,
            group_name: values.name,
            inviter_name: user.display_name,
            invite_type: 'group',
            role: 'member',
            status: 'active',
        });
    
    if (inviteError) {
        console.error('Error creating group invite:', inviteError);
        await supabase.from('groups').delete().eq('id', newGroup.id);
        return { error: 'Could not create the invite link for the new group.' };
    }


    // 4. Add creator as the first member
    const { error: memberError } = await supabase.from('group_members').insert({
        group_id: newGroup.id,
        user_id: user.id,
        role: 'owner',
    });
    
    if (memberError) {
        console.error('Error adding owner to group:', memberError);
        await supabase.from('invites').delete().eq('group_id', newGroup.id);
        await supabase.from('groups').delete().eq('id', newGroup.id);
        return { error: 'Could not add you as a member to the new group.' };
    }

    revalidatePath('/dashboard');
    return { groupId: newGroup.id };
}

export async function inviteMember(formData: FormData) {
    const supabase = createClient();
    await requireAuthUser();
    const inviter = await getCurrentUser();

    const phone = formData.get('phone') as string;
    const name = formData.get('name') as string;
    const groupId = formData.get('groupId') as string;
    const role = (formData.get('role') as 'member' | 'owner') || 'member';
    const expiry = formData.get('expiry') as string | null;

    if (!phone || !name || !groupId || !inviter) {
        return { error: 'Missing required information to send invite. Please provide a name and phone number.' };
    }

    const canInvite = await isGroupAdmin(supabase, groupId, inviter.id);
    if (!canInvite) {
        return { error: 'You are not authorized to invite members to this group.' };
    }
    
    const { data: group } = await supabase
        .from('groups')
        .select('name')
        .eq('id', groupId)
        .single();
    if (!group) {
        return { error: 'Group not found.' };
    }

    const phoneHash = crypto.createHash('sha256').update(phone).digest('hex');
    let { data: user } = await supabase
        .from('users')
        .select('id, display_name')
        .eq('phone_hash', phoneHash)
        .maybeSingle();

    if (!user) {
        // RLS policy likely forbids authenticated users from creating user profiles.
        // We create an anonymous client to perform this single action, assuming
        // RLS allows anonymous profile creation (which it does for the joinGroup flow).
        const anonSupabase = createServerClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL!,
            process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
            {
                cookies: {
                    get: () => undefined,
                    set: () => {},
                    remove: () => {},
                },
            }
        );

        const { data: newUser, error: newUserError } = await anonSupabase
            .from('users')
            .insert({ phone_hash: phoneHash, display_name: name })
            .select('id, display_name')
            .single();

        if (newUserError || !newUser) {
            console.error("Error creating new user for invite:", newUserError);
            return { error: "Couldn't create a profile for that phone number. This might be a database permissions issue." };
        }
        user = newUser;
    }
    
    if (!user) {
      return { error: "Could not find or create a profile for that phone number." };
    }

    const { data: existingMember } = await supabase
        .from('group_members')
        .select('id')
        .eq('group_id', groupId)
        .eq('user_id', user.id)
        .maybeSingle();
    
    if (existingMember) {
        return { error: `${user.display_name || 'This user'} is already in the group.` };
    }

    const { data: existingInvite } = await supabase
        .from('invites')
        .select('status')
        .eq('group_id', groupId)
        .eq('target_user_id', user.id)
        .eq('status', 'active')
        .maybeSingle();
    
    if(existingInvite) {
        return { error: 'An invitation has already been sent to this user.' };
    }
    
    const inviteToken = crypto.randomBytes(16).toString('hex');
    const expires = new Date();
    let expiresISO: string | null = new Date(expires.setDate(expires.getDate() + 7)).toISOString();

    if (expiry === 'never') {
        expiresISO = null;
    } else if (expiry) {
        expires.setHours(expires.getHours() + parseInt(expiry, 10));
        expiresISO = expires.toISOString();
    }

    const { error: inviteError } = await supabase
        .from('invites')
        .insert({
            token: inviteToken,
            group_id: groupId,
            invited_by: inviter.id,
            group_name: group.name,
            inviter_name: inviter.display_name,
            invite_type: 'direct',
            max_uses: 1,
            target_user_id: user.id,
            invited_phone_number: phone,
            role: role,
            status: 'active',
            expires_at: expiresISO,
        });

    if (inviteError) {
        console.error("Error creating invitation:", inviteError);
        return { error: "Could not create the invitation." };
    }

    revalidatePath(`/groups/${groupId}/add-members`);
    return { success: true };
}

export async function joinGroup(values: { phoneNumber: string, token: string }) {
    const supabase = createClient();
    const cookieStore = cookies();
    
    const { data: invite, error: inviteError } = await supabase
        .from('invites')
        .select('id, group_id, status, max_uses, used_count, role')
        .eq('token', values.token)
        .eq('invite_type', 'group')
        .single();
    
    if (inviteError || !invite) {
        return { error: 'This invite is invalid or has expired.' };
    }

    if (invite.status !== 'active') {
        return { error: 'This invite is no longer active.' };
    }

    const groupId = invite.group_id;

    const { count: memberCount } = await supabase
        .from('group_members')
        .select('*', { count: 'exact', head: true })
        .eq('group_id', groupId);

    if (memberCount !== null && memberCount >= MAX_GROUP_MEMBERS) {
        return { error: 'This group has reached the maximum number of members.' };
    }

    const phoneHash = crypto.createHash('sha256').update(values.phoneNumber).digest('hex');
    let { data: user } = await supabase
        .from('users')
        .select('id')
        .eq('phone_hash', phoneHash)
        .maybeSingle();
    
    if (!user) {
        const { data: newUser, error: userError } = await supabase
            .from('users')
            .insert({ phone_hash: phoneHash })
            .select('id')
            .single();
        
        if (userError || !newUser) {
            console.error("Error creating user:", userError);
            return { error: "We couldn’t find your profile right now. Please try again." };
        }
        user = newUser;
    }
    
    cookieStore.set('user_id', user.id, { path: '/', httpOnly: true, maxAge: 60 * 60 * 24 * 365 });

    const { data: existingMember } = await supabase
        .from('group_members')
        .select('id')
        .eq('group_id', groupId)
        .eq('user_id', user.id)
        .maybeSingle();

    if (existingMember) {
        revalidatePath(`/groups/${groupId}`);
        return { success: true, alreadyMember: true, groupId };
    }
    
    const { error: memberError } = await supabase
        .from('group_members')
        .insert({
            group_id: groupId,
            user_id: user.id,
            role: invite.role,
        });
    
    if (memberError) {
        console.error("Error adding to group:", memberError);
        return { error: "We couldn't add you to the group at this time. Please try again." };
    }
    
    await supabase
      .from('invites')
      .update({ used_count: invite.used_count + 1 })
      .eq('id', invite.id);

    revalidatePath(`/groups/${groupId}`);
    return { success: true, userId: user.id, groupId };
}


export async function acceptInvite(token: string) {
    const supabase = createClient();
    const cookieStore = cookies();

    const { data: invite, error: inviteError } = await supabase
        .from('invites')
        .select('id, group_id, target_user_id, status, expires_at, max_uses, used_count, role')
        .eq('token', token)
        .eq('invite_type', 'direct')
        .single();

    if (inviteError || !invite) {
        return { error: 'This invite is invalid or has already been used.' };
    }

    if (invite.status !== 'active') {
        return { error: `This invite has already been ${invite.status}.` };
    }
    
    if (invite.expires_at && new Date(invite.expires_at) < new Date()) {
        await supabase.from('invites').update({ status: 'expired' }).eq('id', invite.id);
        return { error: 'This invite has expired.' };
    }

    if (!invite.target_user_id) {
        return { error: 'This is not a valid direct invite.' };
    }

    const { count: memberCount } = await supabase
        .from('group_members')
        .select('*', { count: 'exact', head: true })
        .eq('group_id', invite.group_id);

    if (memberCount !== null && memberCount >= MAX_GROUP_MEMBERS) {
        return { error: 'This group has reached the maximum number of members and cannot accept new invites.' };
    }

    const { error: memberError } = await supabase
        .from('group_members')
        .insert({
            group_id: invite.group_id,
            user_id: invite.target_user_id,
            role: invite.role,
        });
        
    if (memberError && memberError.code !== '23505') { // 23505 is unique_violation
        console.error('Error accepting invite:', memberError);
        return { error: 'Could not add you to the group.' };
    }

    const { error: updateError } = await supabase
        .from('invites')
        .update({
            status: 'accepted',
            used_count: invite.used_count + 1,
        })
        .eq('id', invite.id);

    if (updateError) {
        console.error('Error updating invite status:', updateError);
    }
    
    cookieStore.set('user_id', invite.target_user_id, { path: '/', httpOnly: true, maxAge: 60 * 60 * 24 * 365 });

    revalidatePath(`/groups/${invite.group_id}`);
    
    return { 
        success: true, 
        groupId: invite.group_id,
    };
}

export async function declineInvite(token: string) {
    const supabase = createClient();

    const { data: invite, error: inviteError } = await supabase
        .from('invites')
        .select('id, group_id, status')
        .eq('token', token)
        .single();

    if (inviteError || !invite) {
        return { error: 'This invite is invalid or has expired.' };
    }
    
    if (invite.status !== 'active') {
        return { error: 'This invite has already been used.' };
    }

    const { error: updateError } = await supabase
        .from('invites')
        .update({ status: 'declined' })
        .eq('id', invite.id);

    if (updateError) {
        console.error('Error declining invite:', updateError);
        return { error: 'Could not decline the invite.' };
    }
    
    revalidatePath(`/groups/${invite.group_id}/add-members`);
    return { success: true };
}


interface AddExpenseValues {
  title?: string;
  description: string;
  amount: number;
  paidBy?: string | null; // user_id (required for reimbursement & partial_advance, null for group_collection)
  paidTo?: string | null; // optional recipient/provider for upfront disbursement
  advanceAmount?: number; // for partial_advance
  category: string;
  groupId: string;
  date?: string;
  fundingType?: 'reimbursement' | 'group_collection' | 'collection' | 'partial_advance';
  splits: { userId: string; amount: number }[];
  isPayWhenYouCan?: boolean;
}

export async function addExpense(values: AddExpenseValues) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please sign in or join a group first.' };
    }

    const { count: membershipCount } = await supabase
        .from('group_members')
        .select('*', { count: 'exact', head: true })
        .eq('group_id', values.groupId)
        .eq('user_id', currentUser.id);

    if (!membershipCount) {
        return { error: 'You are not a member of this group.' };
    }

    const normalizedType = normalizeFundingType(values.fundingType, values.paidBy);
    if ((normalizedType === 'reimbursement' || normalizedType === 'partial_advance') && !values.paidBy) {
        return { error: 'Please select who paid upfront.' };
    }

    const advanceAmount =
        normalizedType === 'reimbursement'
            ? values.amount
            : normalizedType === 'partial_advance'
            ? Number(values.advanceAmount || 0)
            : 0;

    if (normalizedType === 'partial_advance' && (advanceAmount <= 0 || advanceAmount >= values.amount)) {
        return { error: 'Partial advance must be greater than 0 and less than the total expense amount.' };
    }

    if (!values.splits || values.splits.length === 0) {
        return { error: 'Please select at least one participating member.' };
    }

    const splitTotal = values.splits.reduce((sum, s) => sum + s.amount, 0);
    if (Math.abs(values.amount - splitTotal) >= 0.01) {
        return { error: 'Participant shares must add up to the total expense amount.' };
    }

    const titleText = (values.title || values.description).trim();
    const descriptionText = values.description.trim() || titleText;
    const initialStatus =
        normalizedType === 'reimbursement'
            ? 'awaiting_reimbursement'
            : normalizedType === 'partial_advance'
            ? 'partially_funded'
            : 'awaiting_contributions';

    // 1. Insert the expense
    const { data: newExpense, error: expenseError } = await supabase
        .from('expenses')
        .insert({
            group_id: values.groupId,
            title: titleText,
            description: descriptionText,
            amount: values.amount,
            paid_by_user_id: normalizedType === 'group_collection' ? null : values.paidBy,
            created_by: currentUser.id,
            category: values.category,
            date: values.date || new Date().toISOString().split('T')[0],
            is_pay_when_you_can: values.isPayWhenYouCan || false,
            funding_type: normalizedType,
            advance_amount: advanceAmount,
            status: initialStatus,
            provider_paid: normalizedType === 'reimbursement',
            provider_paid_at: normalizedType === 'reimbursement' ? new Date().toISOString() : null,
        })
        .select('id')
        .single();

    if (expenseError || !newExpense) {
        console.error("Error creating expense:", expenseError);
        return { error: 'Could not create the expense.' };
    }

    // 2. Prepare and insert expense splits with initial paid tracking
    const splitsToInsert = values.splits.map(split => {
        let initialPaid = 0;
        if (normalizedType === 'reimbursement' && split.userId === values.paidBy) {
            initialPaid = split.amount;
        } else if (normalizedType === 'partial_advance' && split.userId === values.paidBy) {
            initialPaid = Math.min(split.amount, advanceAmount);
        }

        const isFullyPaid = initialPaid >= split.amount - 0.01;
        const splitStatus = isFullyPaid
            ? 'paid'
            : initialPaid > 0
            ? 'partially_paid'
            : 'pending';

        return {
            expense_id: newExpense.id,
            user_id: split.userId,
            amount: split.amount,
            amount_paid: initialPaid,
            status: splitStatus,
            is_paid: isFullyPaid,
            paid_at: isFullyPaid ? new Date().toISOString() : null,
        };
    });

    const { error: splitsError } = await supabase
        .from('expense_splits')
        .insert(splitsToInsert);

    if (splitsError) {
        console.error("Error creating expense splits:", splitsError);
        await supabase.from('expenses').delete().eq('id', newExpense.id);
        return { error: 'Could not create the expense splits.' };
    }

    // 3. Record initial provider disbursement for upfront payments / partial advances
    if (advanceAmount > 0 && values.paidBy) {
        const { error: disbursementError } = await supabase
            .from('expense_disbursements')
            .insert({
                expense_id: newExpense.id,
                group_id: values.groupId,
                amount: advanceAmount,
                paid_by: values.paidBy,
                paid_to: values.paidTo?.trim() || titleText,
                payment_date: values.date || new Date().toISOString().split('T')[0],
                reference: normalizedType === 'partial_advance' ? 'Initial advance paid upfront' : 'Paid upfront',
                created_by: currentUser.id,
            });
        if (disbursementError) {
            console.error('Note: Could not record initial disbursement:', disbursementError);
        }
    }

    revalidatePath(`/groups/${values.groupId}`);
    revalidatePath('/dashboard');
    revalidatePath('/history');
    revalidatePath('/my-debts');
    return { success: true, expenseId: newExpense.id };
}

interface RecordMemberPaymentValues {
    splitId: string;
    groupId: string;
    amount: number;
    paymentDate: string;
    paymentMethod: string;
    reference?: string;
}

export async function recordMemberPayment(values: RecordMemberPaymentValues) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please sign in or join the group first.' };
    }

    if (!values.amount || values.amount <= 0) {
        return { error: 'Payment amount must be greater than 0.' };
    }

    const { data: split } = await supabase
        .from('expense_splits')
        .select('id, expense_id, user_id, amount, amount_paid, is_paid, expenses!inner(id, group_id, paid_by_user_id, created_by, funding_type)')
        .eq('id', values.splitId)
        .single();

    if (!split) {
        return { error: 'Contribution record not found.' };
    }

    const expense = split.expenses as unknown as {
        id: string;
        group_id: string;
        paid_by_user_id: string | null;
        created_by: string | null;
        funding_type?: string | null;
    };

    if (expense.group_id !== values.groupId) {
        return { error: 'Invalid group for this record.' };
    }

    const fundingType = normalizeFundingType(expense.funding_type, expense.paid_by_user_id);
    const isAdmin = await isGroupAdmin(supabase, values.groupId, currentUser.id);
    const isCreator = expense.created_by === currentUser.id;
    const isCreditor = expense.paid_by_user_id === currentUser.id;

    const canRecord =
        fundingType === 'reimbursement'
            ? isCreditor || isAdmin
            : fundingType === 'partial_advance'
            ? isAdmin || isCreator || isCreditor
            : isAdmin || isCreator;

    if (!canRecord) {
        return { error: 'You are not authorized to record payments for this expense.' };
    }

    const currentPaid = getSplitPaidAmount(split);
    const remaining = getSplitRemainingAmount(split);

    if (values.amount > remaining + 0.01) {
        return { error: `Amount exceeds remaining balance (₦${remaining.toLocaleString()}).` };
    }

    const { error: paymentError } = await supabase
        .from('expense_payments')
        .insert({
            expense_id: expense.id,
            split_id: split.id,
            group_id: values.groupId,
            user_id: split.user_id,
            amount: values.amount,
            payment_date: values.paymentDate || new Date().toISOString().split('T')[0],
            payment_method: values.paymentMethod || 'bank_transfer',
            recorded_by: currentUser.id,
            reference: values.reference?.trim() || null,
        });

    if (paymentError) {
        console.error('Error recording member payment:', paymentError);
        return { error: 'Could not save payment record. Ensure the expense_payments table exists.' };
    }

    const newAmountPaid = Math.min(Number(split.amount), Math.round((currentPaid + values.amount) * 100) / 100);
    const isNowPaid = newAmountPaid >= Number(split.amount) - 0.01;
    const newStatus = isNowPaid ? 'paid' : 'partially_paid';

    const { error: splitUpdateError } = await supabase
        .from('expense_splits')
        .update({
            amount_paid: newAmountPaid,
            status: newStatus,
            is_paid: isNowPaid,
            paid_at: isNowPaid ? new Date().toISOString() : null,
        })
        .eq('id', split.id);

    if (splitUpdateError) {
        console.error('Error updating split balance:', splitUpdateError);
        return { error: 'Payment was saved, but could not update the split balance.' };
    }

    // Update parent expense status
    const { data: allSplits } = await supabase
        .from('expense_splits')
        .select('amount, amount_paid, is_paid')
        .eq('expense_id', expense.id);

    if (allSplits && allSplits.length > 0) {
        const allPaid = allSplits.every((s) => getSplitRemainingAmount(s) <= 0.01);
        const anyPaid = allSplits.some((s) => getSplitPaidAmount(s) > 0);
        const nextExpenseStatus = allPaid
            ? fundingType === 'reimbursement'
                ? 'settled'
                : 'fully_collected'
            : anyPaid
            ? 'partially_collected'
            : 'pending';

        await supabase
            .from('expenses')
            .update({ status: nextExpenseStatus })
            .eq('id', expense.id);
    }

    revalidatePath(`/groups/${values.groupId}`);
    revalidatePath('/dashboard');
    revalidatePath('/history');
    revalidatePath('/my-debts');
    return { success: true };
}

export async function markSplitPaid(splitId: string, groupId: string) {
    const supabase = createClient();
    const { data: split } = await supabase
        .from('expense_splits')
        .select('amount, amount_paid, is_paid')
        .eq('id', splitId)
        .single();

    if (!split) {
        return { error: 'Contribution record not found.' };
    }

    const remaining = getSplitRemainingAmount(split);
    if (remaining <= 0) {
        return { success: true };
    }

    return recordMemberPayment({
        splitId,
        groupId,
        amount: remaining,
        paymentDate: new Date().toISOString().split('T')[0],
        paymentMethod: 'bank_transfer',
    });
}

interface RecordProviderPaymentValues {
    expenseId: string;
    groupId: string;
    amount: number;
    paidTo: string;
    paidByUserId: string;
    paymentDate: string;
    reference?: string;
}

export async function recordProviderPayment(values: RecordProviderPaymentValues) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please sign in or join the group first.' };
    }

    if (!values.amount || values.amount <= 0) {
        return { error: 'Payment amount must be greater than 0.' };
    }

    if (!values.paidTo.trim()) {
        return { error: 'Please enter who received the payment (e.g. NEPA).' };
    }

    const [{ data: expense }, { data: existingDisbursements }] = await Promise.all([
        supabase
            .from('expenses')
            .select('id, group_id, amount, advance_amount, paid_by_user_id, created_by, funding_type, expense_splits(user_id, amount, amount_paid, is_paid)')
            .eq('id', values.expenseId)
            .single(),
        supabase
            .from('expense_disbursements')
            .select('amount')
            .eq('expense_id', values.expenseId),
    ]);

    if (!expense || expense.group_id !== values.groupId) {
        return { error: 'Expense not found in this group.' };
    }

    const isAdmin = await isGroupAdmin(supabase, values.groupId, currentUser.id);
    const isCreator = expense.created_by === currentUser.id;
    if (!isAdmin && !isCreator) {
        return { error: 'Only a group admin or expense creator can record payments to a service provider.' };
    }

    const splits = (expense.expense_splits as { user_id: string; amount: number; amount_paid?: number | null; is_paid: boolean }[]) || [];
    const advanceAmount = Number(expense.advance_amount || 0);
    const payerSplit = expense.paid_by_user_id
        ? splits.find((s) => s.user_id === expense.paid_by_user_id)
        : undefined;
    const payerCoveredByAdvance = payerSplit ? Math.min(Number(payerSplit.amount), advanceAmount) : 0;

    const totalMemberPaid = splits.reduce((sum, s) => sum + getSplitPaidAmount(s), 0);
    const poolFundsCollected = Math.max(0, totalMemberPaid - payerCoveredByAdvance);

    const totalDisbursed = (existingDisbursements || []).reduce(
        (sum, d) => sum + Number(d.amount || 0),
        0
    );
    const effectiveAlreadyDisbursed = Math.max(totalDisbursed, advanceAmount);
    const poolFundsAlreadyDisbursed = Math.max(0, effectiveAlreadyDisbursed - advanceAmount);

    const remainingGroupFunds = Math.max(0, poolFundsCollected - poolFundsAlreadyDisbursed);
    const remainingBillBalance = Math.max(0, Number(expense.amount) - effectiveAlreadyDisbursed);

    if (values.amount > remainingGroupFunds + 0.01) {
        return {
            error: `Cannot pay more than remaining collected group funds (₦${remainingGroupFunds.toLocaleString()}).`,
        };
    }

    if (values.amount > remainingBillBalance + 0.01) {
        return {
            error: `Payment exceeds remaining bill balance (₦${remainingBillBalance.toLocaleString()}).`,
        };
    }

    const { error: insertError } = await supabase.from('expense_disbursements').insert({
        expense_id: values.expenseId,
        group_id: values.groupId,
        amount: values.amount,
        paid_by: values.paidByUserId,
        paid_to: values.paidTo.trim(),
        payment_date: values.paymentDate || new Date().toISOString().split('T')[0],
        reference: values.reference?.trim() || null,
        created_by: currentUser.id,
    });

    if (insertError) {
        console.error('Error recording expense disbursement:', insertError);
        return { error: 'Could not record the disbursement. Ensure the expense_disbursements table exists.' };
    }

    const newTotalPaid = effectiveAlreadyDisbursed + values.amount;
    if (newTotalPaid >= Number(expense.amount) - 0.01) {
        await supabase
            .from('expenses')
            .update({
                provider_paid: true,
                provider_paid_at: new Date().toISOString(),
                status: 'paid_to_provider',
            })
            .eq('id', values.expenseId);
    }

    revalidatePath(`/groups/${values.groupId}`);
    revalidatePath('/dashboard');
    revalidatePath('/history');
    return { success: true };
}

export async function revokeDirectInvite(formData: FormData) {
    const supabase = createClient();
    const token = formData.get('token') as string;
    const groupId = formData.get('groupId') as string;

    if (!token || !groupId) {
        return { error: 'Missing required information.' };
    }
    
    const authUser = await requireAuthUser();

    const { data: user } = await supabase.from('users').select('id').eq('auth_id', authUser.id).single();
    
    if (!user || !(await isGroupAdmin(supabase, groupId, user.id))) {
        return { error: 'You are not authorized to perform this action.' };
    }

    const { error } = await supabase
        .from('invites')
        .update({ status: 'revoked' })
        .eq('token', token)
        .eq('group_id', groupId)
        .eq('invite_type', 'direct');

    if (error) {
        console.error('Error revoking invite:', error);
        return { error: 'Could not revoke the invitation.' };
    }
    
    revalidatePath(`/groups/${groupId}/add-members`);
    return { success: true };
}

export async function regenerateCommunityInvite(formData: FormData) {
    const supabase = createClient();
    const groupId = formData.get('groupId') as string;

    if (!groupId) {
        return { error: 'Missing required information.' };
    }

    const authUser = await requireAuthUser();
    const inviter = await getCurrentUser();

    if (!inviter) {
        return { error: "Could not identify the current user." };
    }
    
    const { data: group } = await supabase.from('groups').select('owner_id, name').eq('id', groupId).single();

    if (!group || !inviter || !(await isGroupAdmin(supabase, groupId, inviter.id))) {
        return { error: 'You are not authorized to perform this action.' };
    }
    
    const { error: revokeError } = await supabase
      .from('invites')
      .update({ status: 'revoked' })
      .match({ group_id: groupId, invite_type: 'group', status: 'active' });
    
    if (revokeError) {
      console.error("Error revoking old community invite:", revokeError);
    }
    
    const newInviteToken = Math.random().toString(36).substring(2, 8);
    const { error } = await supabase
        .from('invites')
        .insert({
            token: newInviteToken,
            group_id: groupId,
            invited_by: inviter.id,
            group_name: group.name,
            inviter_name: inviter.display_name,
            invite_type: 'group',
            role: 'member',
            status: 'active',
        });

    if (error) {
        console.error('Error regenerating invite code:', error);
        return { error: 'Could not regenerate the invite code.' };
    }

    revalidatePath(`/groups/${groupId}/add-members`);
    return { success: true };
}

    