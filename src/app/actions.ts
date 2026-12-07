
'use server';

import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import crypto from 'crypto';
import { cookies } from 'next/headers';
import { getCurrentUser, requireAuthUser } from '@/lib/auth/require-user';
import { isGroupAdmin } from '@/lib/auth/group-admin';
import { getSplitPaidAmount, getSplitRemainingAmount, normalizeFundingType } from '@/lib/expenses/calculations';
import { computeRoundDates, type RotationalFrequency } from '@/lib/rotational/schedule';
import {
    evaluateEarlySlotEligibility,
    normalizeEarlySlotCutoff,
    type EarlySlotPolicy,
} from '@/lib/rotational/early-eligibility';
import { normalizePhoneForStorage } from '@/lib/phone';
import { createServerClient } from '@supabase/ssr';

const MAX_GROUP_MEMBERS = 100;

export async function registerMyPhoneNumber(phoneNumber: string, groupId?: string) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please sign in or join a group first.' };
    }

    const normalizedPhone = normalizePhoneForStorage(phoneNumber);
    if (!normalizedPhone || normalizedPhone.replace(/\D/g, '').length < 7) {
        return { error: 'Please enter a valid WhatsApp phone number.' };
    }

    const { error } = await supabase
        .from('users')
        .update({ phone_number: normalizedPhone })
        .eq('id', currentUser.id);

    if (error) {
        console.error('Error registering WhatsApp phone number:', error);
        return { error: 'Could not save your WhatsApp number. Please try from Profile Settings.' };
    }

    const { data: { user: authUser } } = await supabase.auth.getUser();
    if (authUser) {
        await supabase.auth.updateUser({
            data: { phone_number: normalizedPhone },
        });
    }

    if (groupId) {
        revalidatePath(`/groups/${groupId}`);
    }
    revalidatePath('/settings');
    return { success: true, phoneNumber: normalizedPhone };
}

export async function logout() {
  const supabase = createClient();
  await supabase.auth.signOut();
  redirect('/login');
}

interface CreateGroupValues {
    name: string;
    description?: string;
    iconUrl?: string | null;
    type: 'friends' | 'house' | 'church' | 'event' | 'custom';
    customCategory?: string;
    groupKind?: 'shared_expense' | 'rotational' | 'accumulated_savings';
    contributionAmount?: number;
    frequency?: RotationalFrequency;
    customIntervalDays?: number;
    startDate?: string;
    targetMembers?: number;
    totalPeriods?: number;
    custodyMode?: 'individual_balances' | 'shared_group_goal';
    withdrawalRule?: 'at_maturity_only' | 'admin_approved' | 'anytime_own_balance';
    custodianName?: string;
    deadlineDay?: number;
    payoutDay?: number;
    payoutOffsetDays?: number;
    requireFullCollection?: boolean;
    commitmentDepositAmount?: number;
    protectionLevel?: 'trusted' | 'family_association' | 'enhanced';
    requireGuarantor?: boolean;
    gracePeriodDays?: number;
    contactWindowDays?: number;
    lateFeeAmount?: number;
    defaultRoundPolicy?: 'strict_continuous' | 'hold_until_resolved' | 'use_deposit_reserve' | 'allow_partial_payout';
    historyVisibility?: 'consented_summary' | 'cycle_only' | 'hidden';
    earlySlotPolicy?: EarlySlotPolicy;
    earlySlotCutoff?: number;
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

    const groupKind = values.groupKind || 'shared_expense';
    if ((groupKind === 'rotational' || groupKind === 'accumulated_savings') && (!values.contributionAmount || values.contributionAmount <= 0)) {
        return { error: 'Please specify a valid contribution amount for this contribution group.' };
    }

    // 2. Create the group
    const { data: newGroup, error: groupError } = await supabase
        .from('groups')
        .insert({
            name: values.name,
            icon_url: values.iconUrl,
            owner_id: user.id, // Use canonical user ID
            group_kind: groupKind,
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

    // 5. If rotational group, create the draft rotational cycle configuration
    if (groupKind === 'rotational') {
        const targetMembers = Math.max(2, Number(values.targetMembers || 2));
        const freq = values.frequency || 'monthly';
        const protectionLevel = values.protectionLevel || 'family_association';
        const requireGuarantor =
            protectionLevel === 'enhanced' ? Boolean(values.requireGuarantor) : false;
        const baseCyclePayload = {
            group_id: newGroup.id,
            description: values.description?.trim() || null,
            contribution_amount: values.contributionAmount,
            frequency: freq,
            custom_interval_days: freq === 'custom' ? (values.customIntervalDays || 7) : null,
            start_date: values.startDate || new Date().toISOString().split('T')[0],
            target_members: targetMembers,
            total_rounds: targetMembers,
            deadline_day: (freq === 'monthly' || freq === 'quarterly') ? (values.deadlineDay || null) : null,
            payout_day: (freq === 'monthly' || freq === 'quarterly') ? (values.payoutDay || null) : null,
            payout_offset_days: values.payoutOffsetDays ?? 2,
            require_full_collection:
                values.defaultRoundPolicy === 'strict_continuous'
                    ? true
                    : (values.requireFullCollection ?? true),
            commitment_deposit_amount: Math.max(0, Number(values.commitmentDepositAmount || 0)),
            status: 'draft',
            current_round: 1,
            created_by: user.id,
        };

        const earlySlotPolicy: EarlySlotPolicy = values.earlySlotPolicy || 'open_to_all';
        const earlySlotCutoff =
            earlySlotPolicy === 'open_to_all'
                ? 0
                : normalizeEarlySlotCutoff(values.earlySlotCutoff, targetMembers);

        let { error: cycleError } = await supabase.from('rotational_cycles').insert({
            ...baseCyclePayload,
            protection_level: protectionLevel,
            require_guarantor: requireGuarantor,
            grace_period_days: Math.max(0, Number(values.gracePeriodDays ?? 3)),
            contact_window_days: Math.max(1, Number(values.contactWindowDays ?? 3)),
            late_fee_amount: Math.max(0, Number(values.lateFeeAmount ?? 0)),
            default_round_policy: values.defaultRoundPolicy || 'strict_continuous',
            history_visibility: values.historyVisibility || 'consented_summary',
            early_slot_policy: earlySlotPolicy,
            early_slot_cutoff: earlySlotCutoff,
        });

        if (cycleError && (cycleError.code === '42703' || cycleError.code === 'PGRST204')) {
            const retry = await supabase.from('rotational_cycles').insert(baseCyclePayload);
            cycleError = retry.error;
        }

        if (cycleError) {
            console.error('Error creating rotational cycle:', cycleError);
            await supabase.from('group_members').delete().eq('group_id', newGroup.id);
            await supabase.from('invites').delete().eq('group_id', newGroup.id);
            await supabase.from('groups').delete().eq('id', newGroup.id);
            return { error: 'Could not configure rotational cycle. Ensure rotational tables exist.' };
        }
    }

    // 6. If accumulated savings group, create the savings plan configuration
    if (groupKind === 'accumulated_savings') {
        const freq: RotationalFrequency = values.frequency || 'monthly';
        const totalPeriods = Math.max(1, Math.min(120, Math.round(Number(values.totalPeriods || 6))));
        const startDate = values.startDate || new Date().toISOString().split('T')[0];
        const customIntervalDays = freq === 'custom' ? (values.customIntervalDays || 7) : null;
        const { contributionDeadline: maturityDate } = computeRoundDates({
            startDateISO: startDate,
            roundNumber: totalPeriods,
            frequency: freq,
            customIntervalDays: customIntervalDays ?? undefined,
        });

        const { error: planError } = await supabase.from('savings_plans').insert({
            group_id: newGroup.id,
            description: values.description?.trim() || null,
            contribution_amount: values.contributionAmount,
            frequency: freq,
            custom_interval_days: customIntervalDays,
            start_date: startDate,
            total_periods: totalPeriods,
            maturity_date: maturityDate,
            custody_mode: values.custodyMode || 'individual_balances',
            withdrawal_rule: values.withdrawalRule || 'at_maturity_only',
            custodian_name: values.custodianName?.trim() || null,
            status: 'active',
            created_by: user.id,
        });

        if (planError) {
            console.error('Error creating savings plan:', planError);
            await supabase.from('group_members').delete().eq('group_id', newGroup.id);
            await supabase.from('invites').delete().eq('group_id', newGroup.id);
            await supabase.from('groups').delete().eq('id', newGroup.id);
            return { error: 'Could not configure accumulated savings plan. Ensure savings tables exist.' };
        }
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

    const normalizedPhone = normalizePhoneForStorage(phone);
    const phoneHash = crypto.createHash('sha256').update(phone).digest('hex');
    let { data: user } = await supabase
        .from('users')
        .select('id, display_name, phone_number')
        .eq('phone_hash', phoneHash)
        .maybeSingle();

    if (user && !user.phone_number && normalizedPhone) {
        await supabase
            .from('users')
            .update({ phone_number: normalizedPhone })
            .eq('id', user.id);
    }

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
            .insert({ phone_hash: phoneHash, display_name: name, phone_number: normalizedPhone })
            .select('id, display_name, phone_number')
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

    const normalizedJoinPhone = normalizePhoneForStorage(values.phoneNumber);
    const phoneHash = crypto.createHash('sha256').update(values.phoneNumber).digest('hex');
    let { data: user } = await supabase
        .from('users')
        .select('id, phone_number')
        .eq('phone_hash', phoneHash)
        .maybeSingle();
    
    if (user && !user.phone_number && normalizedJoinPhone) {
        await supabase
            .from('users')
            .update({ phone_number: normalizedJoinPhone })
            .eq('id', user.id);
    }

    if (!user) {
        const { data: newUser, error: userError } = await supabase
            .from('users')
            .insert({ phone_hash: phoneHash, phone_number: normalizedJoinPhone })
            .select('id, phone_number')
            .single();
        
        if (userError || !newUser) {
            console.error("Error creating user:", userError);
            return { error: "We couldnâ€™t find your profile right now. Please try again." };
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

export async function saveRotationalOrder(groupId: string, orderedUserIds: string[]) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please sign in first.' };
    }

    const isAdmin = await isGroupAdmin(supabase, groupId, currentUser.id);
    if (!isAdmin) {
        return { error: 'Only a group admin can arrange the collection order.' };
    }

    const [{ data: cycle }, { data: membersData }, { data: existingSlots }] = await Promise.all([
        supabase
            .from('rotational_cycles')
            .select('id, status, commitment_deposit_amount, early_slot_policy, early_slot_cutoff')
            .eq('group_id', groupId)
            .single(),
        supabase
            .from('group_members')
            .select('user_id')
            .eq('group_id', groupId),
        supabase
            .from('rotational_slots')
            .select('*')
            .eq('group_id', groupId),
    ]);

    if (!cycle) {
        return { error: 'Rotational cycle configuration not found.' };
    }
    if (cycle.status !== 'draft') {
        return { error: 'Order cannot be silently changed after the cycle has started.' };
    }

    const memberIdSet = new Set((membersData || []).map((m) => m.user_id));
    const uniqueOrder = Array.from(new Set(orderedUserIds)).filter((id) => memberIdSet.has(id));
    if (uniqueOrder.length !== memberIdSet.size || uniqueOrder.length === 0) {
        return { error: 'Every joined member must have a unique position.' };
    }

    const earlyPolicy = (cycle.early_slot_policy || 'open_to_all') as EarlySlotPolicy;
    const earlyCutoff = normalizeEarlySlotCutoff(cycle.early_slot_cutoff, uniqueOrder.length);
    if (earlyPolicy === 'require_verified_history') {
        const historyMap = await fetchMemberHistoryFlags(supabase, uniqueOrder);
        for (let idx = 0; idx < uniqueOrder.length; idx += 1) {
            const uid = uniqueOrder[idx];
            const stats = historyMap.get(uid) || { completedCycles: 0, defaultedCycles: 0 };
            const check = evaluateEarlySlotEligibility({
                policy: earlyPolicy,
                cutoff: earlyCutoff,
                totalMembers: uniqueOrder.length,
                slotOrder: idx + 1,
                completedCycles: stats.completedCycles,
                defaultedCycles: stats.defaultedCycles,
            });
            if (!check.eligible) {
                return {
                    error: `Position #${idx + 1} cannot be assigned yet: ${check.reason} Move members with verified history into positions #1–#${earlyCutoff} or change the early-position rule.`,
                };
            }
        }
    }

    const existingByUser = new Map((existingSlots || []).map((s) => [s.user_id, s]));
    const expectedDeposit = Math.max(0, Number(cycle.commitment_deposit_amount || 0));

    await supabase.from('rotational_slots').delete().eq('cycle_id', cycle.id);

    const baseSlotsToInsert = uniqueOrder.map((userId, index) => {
        const prev = existingByUser.get(userId);
        return {
            cycle_id: cycle.id,
            group_id: groupId,
            user_id: userId,
            slot_order: index + 1,
            has_collected: false,
            confirmed: false,
            confirmed_at: null,
            deposit_expected: expectedDeposit,
            deposit_paid: prev ? Number(prev.deposit_paid || 0) : 0,
            deposit_applied: prev ? Number(prev.deposit_applied || 0) : 0,
            deposit_refunded: prev ? Number(prev.deposit_refunded || 0) : 0,
            deposit_status: prev?.deposit_status || (expectedDeposit > 0 ? 'pending' : 'not_required'),
            deposit_reference: prev?.deposit_reference || null,
            guarantor_name: prev?.guarantor_name || null,
            guarantor_contact: prev?.guarantor_contact || null,
            guarantor_status: prev?.guarantor_status || 'none',
            guarantor_terms_accepted: prev?.guarantor_terms_accepted ?? false,
            guarantor_confirmed_at: prev?.guarantor_confirmed_at || null,
            guarantor_token: prev?.guarantor_token || null,
        };
    });

    const fullSlotsToInsert = baseSlotsToInsert.map((row) => {
        const prev = existingByUser.get(row.user_id);
        return {
            ...row,
            sponsor_user_id: prev?.sponsor_user_id || null,
            sponsor_status: prev?.sponsor_status || 'none',
            sponsor_confirmed_at: prev?.sponsor_confirmed_at || null,
        };
    });

    let { error: slotsError } = await supabase.from('rotational_slots').insert(fullSlotsToInsert);
    if (slotsError && (slotsError.code === '42703' || slotsError.code === 'PGRST204')) {
        const retry = await supabase.from('rotational_slots').insert(baseSlotsToInsert);
        slotsError = retry.error;
    }
    if (slotsError) {
        console.error('Error saving rotational slots:', slotsError);
        return { error: 'Could not save the collection order.' };
    }

    revalidatePath(`/groups/${groupId}`);
    return { success: true };
}

export async function confirmRotationalSlot(
    groupId: string,
    acceptedPostPayoutObligation = true,
    agreementVersion = 'v2.0',
    acceptedCommitmentDeclaration = true
) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please sign in or join the group first.' };
    }

    if (!acceptedPostPayoutObligation || !acceptedCommitmentDeclaration) {
        return {
            error: 'Please review and accept the Rotational Contribution Commitment declaration and all participation terms before confirming.',
        };
    }

    const { data: cycle } = await supabase
        .from('rotational_cycles')
        .select('id, status, contribution_amount')
        .eq('group_id', groupId)
        .single();

    if (!cycle) {
        return { error: 'Rotational cycle not found.' };
    }

    const { data: slot } = await supabase
        .from('rotational_slots')
        .select('id, slot_order, confirmed')
        .eq('cycle_id', cycle.id)
        .eq('user_id', currentUser.id)
        .maybeSingle();

    if (!slot) {
        return { error: 'The admin must save the collection order before you can confirm your position.' };
    }

    const nowISO = new Date().toISOString();
    const resolvedVersion = agreementVersion.trim() || 'v2.0';
    let { error } = await supabase
        .from('rotational_slots')
        .update({
            confirmed: true,
            confirmed_at: nowISO,
            agreement_version: resolvedVersion,
        })
        .eq('id', slot.id);

    if (error && (error.code === '42703' || error.code === 'PGRST204')) {
        const retry = await supabase
            .from('rotational_slots')
            .update({
                confirmed: true,
                confirmed_at: nowISO,
            })
            .eq('id', slot.id);
        error = retry.error;
    }

    if (error) {
        console.error('Error confirming rotational slot:', error);
        return { error: 'Could not confirm your position.' };
    }

    // Record structured Member Commitment Declaration before cycle activation
    const { error: declError } = await supabase
        .from('member_commitment_declarations')
        .upsert(
            {
                cycle_id: cycle.id,
                group_id: groupId,
                user_id: currentUser.id,
                agreed_amount: Number(cycle.contribution_amount || 0),
                collection_position: slot.slot_order,
                agreement_version: resolvedVersion,
                accepted_at: nowISO,
            },
            { onConflict: 'cycle_id,user_id' }
        );

    if (declError) {
        console.warn('Could not persist member_commitment_declarations row:', declError);
    }

    revalidatePath(`/groups/${groupId}`);
    return { success: true };
}

export async function startRotationalCycle(groupId: string) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please sign in first.' };
    }

    const isAdmin = await isGroupAdmin(supabase, groupId, currentUser.id);
    if (!isAdmin) {
        return { error: 'Only a group admin can start the contribution cycle.' };
    }

    const [{ data: cycle }, { data: membersData }, { data: slotsData }] = await Promise.all([
        supabase
            .from('rotational_cycles')
            .select('*')
            .eq('group_id', groupId)
            .single(),
        supabase
            .from('group_members')
            .select('user_id')
            .eq('group_id', groupId),
        supabase
            .from('rotational_slots')
            .select('*')
            .eq('group_id', groupId)
            .order('slot_order', { ascending: true }),
    ]);

    if (!cycle) {
        return { error: 'Rotational cycle configuration not found.' };
    }
    if (cycle.status !== 'draft') {
        return { error: 'This contribution cycle has already started.' };
    }

    const requiredMembers = Math.max(2, Number(cycle.target_members || 2));
    const memberCount = (membersData || []).length;
    if (memberCount < requiredMembers) {
        return {
            error: `Waiting for all ${requiredMembers} members to join (${memberCount} of ${requiredMembers} joined so far).`,
        };
    }

    const slots = slotsData || [];
    if (slots.length !== memberCount) {
        return { error: 'Save the collection order for all joined members first.' };
    }

    const unconfirmedCount = slots.filter((s) => !s.confirmed).length;
    if (unconfirmedCount > 0) {
        return {
            error: `${unconfirmedCount} member(s) have not confirmed their position and agreement yet.`,
        };
    }

    const requiredDeposit = Math.max(0, Number(cycle.commitment_deposit_amount || 0));
    if (requiredDeposit > 0) {
        const missingDepositCount = slots.filter(
            (s) => s.deposit_status !== 'held' || Number(s.deposit_paid || 0) < requiredDeposit - 0.01
        ).length;
        if (missingDepositCount > 0) {
            return {
                error: `${missingDepositCount} member(s) still need their ₦${requiredDeposit.toLocaleString()} commitment deposit verified as held before activation.`,
            };
        }
    }

    if (cycle.require_guarantor) {
        const missingGuarantorCount = slots.filter(
            (s) => s.guarantor_status !== 'confirmed'
        ).length;
        if (missingGuarantorCount > 0) {
            return {
                error: `${missingGuarantorCount} member(s) still need a confirmed guarantor before this protected cycle can start.`,
            };
        }
    }

    const earlyPolicy = (cycle.early_slot_policy || 'open_to_all') as EarlySlotPolicy;
    if (earlyPolicy !== 'open_to_all') {
        const earlyCutoff = normalizeEarlySlotCutoff(cycle.early_slot_cutoff, slots.length);
        const historyMap = await fetchMemberHistoryFlags(
            supabase,
            slots.map((s) => s.user_id)
        );
        const failingSlots = slots.filter((s) => {
            const hist = historyMap.get(s.user_id) || { completedCycles: 0, defaultedCycles: 0 };
            const check = evaluateEarlySlotEligibility({
                policy: earlyPolicy,
                cutoff: earlyCutoff,
                totalMembers: slots.length,
                slotOrder: s.slot_order,
                completedCycles: hist.completedCycles,
                defaultedCycles: hist.defaultedCycles,
                guarantorStatus: s.guarantor_status,
            });
            return !check.eligible;
        });

        if (failingSlots.length > 0) {
            const slotList = failingSlots.map((s) => `#${s.slot_order}`).join(', ');
            return {
                error: `Early position(s) ${slotList} do not yet meet the group's early-collection rule (${earlyPolicy.replace(/_/g, ' ')} for #1–#${earlyCutoff}).`,
            };
        }
    }

    const orderedUserIds = slots.map((s) => s.user_id);
    const totalRounds = orderedUserIds.length;
    const contributionAmount = Number(cycle.contribution_amount);
    const expectedTotal = contributionAmount * totalRounds;
    const frequency = cycle.frequency as RotationalFrequency;

    // Generate all N rounds with separate contribution_deadline & payout_date (due_date)
    const roundsToInsert = orderedUserIds.map((recipientUserId, index) => {
        const roundNumber = index + 1;
        const { contributionDeadline, payoutDate } = computeRoundDates({
            startDateISO: cycle.start_date,
            roundNumber,
            frequency,
            customIntervalDays: cycle.custom_interval_days,
            deadlineDay: cycle.deadline_day,
            payoutDay: cycle.payout_day,
            payoutOffsetDays: cycle.payout_offset_days,
        });
        return {
            cycle_id: cycle.id,
            group_id: groupId,
            round_number: roundNumber,
            recipient_user_id: recipientUserId,
            contribution_deadline: contributionDeadline,
            due_date: payoutDate,
            expected_total: expectedTotal,
            payout_status: 'collecting',
        };
    });

    const { data: createdRounds, error: roundsError } = await supabase
        .from('rotational_rounds')
        .insert(roundsToInsert)
        .select('id, round_number');

    if (roundsError || !createdRounds) {
        console.error('Error creating rotational rounds:', roundsError);
        return { error: 'Could not generate contribution rounds.' };
    }

    // Generate every member's contribution obligation for every round (1..N)
    const contributionsToInsert = createdRounds.flatMap((round) =>
        orderedUserIds.map((memberId) => ({
            round_id: round.id,
            cycle_id: cycle.id,
            group_id: groupId,
            user_id: memberId,
            amount_due: contributionAmount,
            amount_paid: 0,
            status: 'pending',
        }))
    );

    const { error: contribError } = await supabase
        .from('rotational_contributions')
        .insert(contributionsToInsert);

    if (contribError) {
        console.error('Error generating rotational contributions:', contribError);
        await supabase.from('rotational_rounds').delete().eq('cycle_id', cycle.id);
        return { error: 'Could not generate round contributions.' };
    }

    await supabase
        .from('rotational_cycles')
        .update({
            status: 'active',
            current_round: 1,
            total_rounds: totalRounds,
        })
        .eq('id', cycle.id);

    revalidatePath(`/groups/${groupId}`);
    revalidatePath('/dashboard');
    return { success: true };
}

export async function changeActiveRotationalOrder(values: {
    groupId: string;
    orderedUserIds: string[];
    reason: string;
}) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please sign in first.' };
    }

    const isAdmin = await isGroupAdmin(supabase, values.groupId, currentUser.id);
    if (!isAdmin) {
        return { error: 'Only an authorized group admin can change an active collection order.' };
    }

    if (!values.reason || values.reason.trim().length < 5) {
        return { error: 'Please provide a clear reason for changing the collection order.' };
    }

    const [{ data: cycle }, { data: slotsData }, { data: roundsData }] = await Promise.all([
        supabase
            .from('rotational_cycles')
            .select('id, status, current_round')
            .eq('group_id', values.groupId)
            .single(),
        supabase
            .from('rotational_slots')
            .select('id, user_id, slot_order, has_collected')
            .eq('group_id', values.groupId)
            .order('slot_order', { ascending: true }),
        supabase
            .from('rotational_rounds')
            .select('id, round_number, recipient_user_id, payout_status')
            .eq('group_id', values.groupId)
            .order('round_number', { ascending: true }),
    ]);

    if (!cycle || cycle.status !== 'active') {
        return { error: 'Active rotational cycle not found.' };
    }

    const currentSlots = slotsData || [];
    const currentRounds = roundsData || [];
    if (values.orderedUserIds.length !== currentSlots.length) {
        return { error: 'Order must include all cycle members.' };
    }

    const activeRoundNum = Number(cycle.current_round || 1);
    const paidOrActiveRoundSet = new Set(
        currentRounds
            .filter((r) => r.payout_status === 'paid_out' || r.round_number <= activeRoundNum)
            .map((r) => r.round_number)
    );

    // Do not allow transferring collected turns or active/delayed scheduled positions
    for (let i = 0; i < currentSlots.length; i++) {
        const oldSlot = currentSlots[i];
        if (values.orderedUserIds[i] !== oldSlot.user_id) {
            if (oldSlot.has_collected) {
                return {
                    error: `Round #${oldSlot.slot_order} has already been collected and cannot be reassigned.`,
                };
            }
            if (paidOrActiveRoundSet.has(oldSlot.slot_order)) {
                return {
                    error: `Round #${oldSlot.slot_order}'s scheduled recipient cannot be transferred. Scheduled recipients keep their position even when another member defaults.`,
                };
            }
        }
    }

    const previousOrder = currentSlots.map((s) => ({ slot_order: s.slot_order, user_id: s.user_id }));
    const newOrder = values.orderedUserIds.map((userId, index) => ({
        slot_order: index + 1,
        user_id: userId,
    }));

    // Update slot orders & future unpaid rounds
    for (let i = 0; i < values.orderedUserIds.length; i++) {
        const userId = values.orderedUserIds[i];
        const slotOrder = i + 1;
        await supabase
            .from('rotational_slots')
            .update({ slot_order: slotOrder })
            .eq('cycle_id', cycle.id)
            .eq('user_id', userId);

        const targetRound = currentRounds.find((r) => r.round_number === slotOrder);
        if (targetRound && targetRound.payout_status !== 'paid_out') {
            await supabase
                .from('rotational_rounds')
                .update({ recipient_user_id: userId })
                .eq('id', targetRound.id);
        }
    }

    await supabase.from('rotational_order_history').insert({
        cycle_id: cycle.id,
        group_id: values.groupId,
        changed_by: currentUser.id,
        reason: values.reason.trim(),
        previous_order: previousOrder,
        new_order: newOrder,
    });

    revalidatePath(`/groups/${values.groupId}`);
    return { success: true };
}

export async function submitRotationalPaymentClaim(values: {
    contributionId: string;
    groupId: string;
    amount: number;
    paymentMethod?: string;
    paymentDate?: string;
    reference?: string;
}) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please sign in or join the group first.' };
    }

    if (!values.amount || values.amount <= 0) {
        return { error: 'Amount must be greater than 0.' };
    }

    const { data: contrib } = await supabase
        .from('rotational_contributions')
        .select('id, round_id, cycle_id, group_id, user_id, amount_due, amount_paid, status')
        .eq('id', values.contributionId)
        .single();

    if (!contrib || contrib.group_id !== values.groupId) {
        return { error: 'Contribution record not found.' };
    }

    if (contrib.user_id !== currentUser.id) {
        return { error: 'You can only submit payment confirmations for your own contribution.' };
    }

    const remaining = Math.max(0, Number(contrib.amount_due) - Number(contrib.amount_paid || 0));
    if (remaining <= 0) {
        return { error: 'Your contribution for this round is already fully confirmed.' };
    }

    if (values.amount > remaining + 0.01) {
        return { error: `Claimed amount exceeds your remaining balance (₦${remaining.toLocaleString()}).` };
    }

    const { error: claimError } = await supabase.from('rotational_payment_claims').insert({
        contribution_id: contrib.id,
        round_id: contrib.round_id,
        cycle_id: contrib.cycle_id,
        group_id: values.groupId,
        user_id: currentUser.id,
        amount: values.amount,
        payment_method: values.paymentMethod || 'bank_transfer',
        payment_date: values.paymentDate || new Date().toISOString().split('T')[0],
        reference: values.reference?.trim() || null,
        status: 'verification_pending',
    });

    if (claimError) {
        console.error('Error submitting payment claim:', claimError);
        return { error: 'Could not submit payment confirmation. Ensure rotational_payment_claims exists.' };
    }

    // Move status to verification_pending without incrementing verified amount_paid
    await supabase
        .from('rotational_contributions')
        .update({ status: 'verification_pending' })
        .eq('id', contrib.id);

    revalidatePath(`/groups/${values.groupId}`);
    revalidatePath('/dashboard');
    return { success: true };
}

async function syncContributionFromTransactions(
    supabase: ReturnType<typeof createClient>,
    contrib: { id: string; round_id: string; amount_due: number; amount_paid: number },
    recordedByUserId: string,
    latestMethod: string | null,
    latestRef: string | null,
    nowISO: string
) {
    const [{ data: confirmedClaims, error: confirmedError }, { count: remainingPendingCount }] =
        await Promise.all([
            supabase
                .from('rotational_payment_claims')
                .select('amount')
                .eq('contribution_id', contrib.id)
                .eq('status', 'confirmed'),
            supabase
                .from('rotational_payment_claims')
                .select('*', { count: 'exact', head: true })
                .eq('contribution_id', contrib.id)
                .eq('status', 'verification_pending'),
        ]);

    const amountDue = Number(contrib.amount_due || 0);
    const derivedPaid =
        !confirmedError && confirmedClaims
            ? Math.min(
                  amountDue,
                  Math.round(
                      confirmedClaims.reduce((sum, item) => sum + Number(item.amount || 0), 0) *
                          100
                  ) / 100
              )
            : Number(contrib.amount_paid || 0);

    const isNowConfirmed = derivedPaid >= amountDue - 0.01;
    const nextStatus = isNowConfirmed
        ? 'confirmed'
        : remainingPendingCount && remainingPendingCount > 0
        ? 'verification_pending'
        : derivedPaid > 0
        ? 'partially_paid'
        : 'pending';

    await supabase
        .from('rotational_contributions')
        .update({
            amount_paid: derivedPaid,
            status: nextStatus,
            paid_at: isNowConfirmed ? nowISO : null,
            payment_method: latestMethod,
            reference: latestRef,
            recorded_by: recordedByUserId,
        })
        .eq('id', contrib.id);

    if (isNowConfirmed) {
        const { data: roundContribs } = await supabase
            .from('rotational_contributions')
            .select('status')
            .eq('round_id', contrib.round_id);

        if (
            roundContribs &&
            roundContribs.length > 0 &&
            roundContribs.every((c) => c.status === 'confirmed' || c.status === 'paid')
        ) {
            await supabase
                .from('rotational_rounds')
                .update({ payout_status: 'ready_for_payout' })
                .eq('id', contrib.round_id)
                .eq('payout_status', 'collecting');
        }
    }

    return { derivedPaid, nextStatus };
}

export async function reviewRotationalPaymentClaim(values: {
    claimId: string;
    groupId: string;
    decision: 'confirm' | 'reject';
    note?: string;
}) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please sign in first.' };
    }

    const { data: claim } = await supabase
        .from('rotational_payment_claims')
        .select('id, contribution_id, round_id, group_id, amount, payment_method, reference, status')
        .eq('id', values.claimId)
        .single();

    if (!claim || claim.group_id !== values.groupId) {
        return { error: 'Payment claim not found.' };
    }

    if (claim.status !== 'verification_pending') {
        return { error: 'This payment claim has already been reviewed.' };
    }

    const [{ data: round }, isAdmin] = await Promise.all([
        supabase
            .from('rotational_rounds')
            .select('id, recipient_user_id')
            .eq('id', claim.round_id)
            .single(),
        isGroupAdmin(supabase, values.groupId, currentUser.id),
    ]);

    const isCollector = round?.recipient_user_id === currentUser.id;
    if (!isAdmin && !isCollector) {
        return { error: 'Only a group admin or the designated round collector can verify payments.' };
    }

    const nowISO = new Date().toISOString();

    if (values.decision === 'reject') {
        const { data: rejectedRow } = await supabase
            .from('rotational_payment_claims')
            .update({
                status: 'rejected',
                rejection_reason: values.note?.trim() || 'Could not verify payment',
                verified_by: currentUser.id,
                verified_at: nowISO,
            })
            .eq('id', claim.id)
            .eq('status', 'verification_pending')
            .select('id')
            .maybeSingle();

        if (!rejectedRow) {
            return { error: 'This payment claim has already been reviewed.' };
        }

        const { data: contrib } = await supabase
            .from('rotational_contributions')
            .select('id, round_id, amount_due, amount_paid')
            .eq('id', claim.contribution_id)
            .single();

        if (contrib) {
            await syncContributionFromTransactions(
                supabase,
                contrib,
                currentUser.id,
                claim.payment_method,
                claim.reference,
                nowISO
            );
        }

        revalidatePath(`/groups/${values.groupId}`);
        revalidatePath('/dashboard');
        return { success: true };
    }

    // Confirm decision â€” verify remaining balance and atomically claim status lock so payments are never double-counted
    const [{ data: contrib }, { data: confirmedBefore }] = await Promise.all([
        supabase
            .from('rotational_contributions')
            .select('id, round_id, amount_due, amount_paid')
            .eq('id', claim.contribution_id)
            .single(),
        supabase
            .from('rotational_payment_claims')
            .select('amount')
            .eq('contribution_id', claim.contribution_id)
            .eq('status', 'confirmed'),
    ]);

    if (!contrib) {
        return { error: 'Contribution record not found.' };
    }

    const alreadyConfirmedTotal = (confirmedBefore || []).reduce(
        (sum, c) => sum + Number(c.amount || 0),
        0
    );
    const remainingBefore = Math.max(0, Number(contrib.amount_due) - alreadyConfirmedTotal);
    if (remainingBefore <= 0.01) {
        return { error: 'This member has already completed their contribution for this round.' };
    }
    if (Number(claim.amount) > remainingBefore + 0.01) {
        return {
            error: `Claim amount (₦${Number(claim.amount).toLocaleString()}) exceeds remaining balance (₦${remainingBefore.toLocaleString()}).`,
        };
    }

    const { data: lockedClaim } = await supabase
        .from('rotational_payment_claims')
        .update({
            status: 'confirmed',
            verified_by: currentUser.id,
            verified_at: nowISO,
        })
        .eq('id', claim.id)
        .eq('status', 'verification_pending')
        .select('id')
        .maybeSingle();

    if (!lockedClaim) {
        return { error: 'This payment claim has already been reviewed.' };
    }

    await syncContributionFromTransactions(
        supabase,
        contrib,
        currentUser.id,
        claim.payment_method,
        claim.reference,
        nowISO
    );

    revalidatePath(`/groups/${values.groupId}`);
    revalidatePath('/dashboard');
    return { success: true };
}

export async function recordRotationalContribution(values: {
    contributionId: string;
    groupId: string;
    amount: number;
    paymentMethod?: string;
    reference?: string;
    documentedFundingSource?:
        | 'verified_bank_receipt'
        | 'verified_cash_witnessed'
        | 'verified_pos_ussd'
        | 'funded_exception';
}) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please sign in first.' };
    }

    if (!values.amount || values.amount <= 0) {
        return { error: 'Amount must be greater than 0.' };
    }

    const { data: contrib } = await supabase
        .from('rotational_contributions')
        .select('id, round_id, cycle_id, group_id, user_id, amount_due, amount_paid')
        .eq('id', values.contributionId)
        .single();

    if (!contrib || contrib.group_id !== values.groupId) {
        return { error: 'Contribution record not found.' };
    }

    const refText = values.reference?.trim() || '';
    const fundingSource = values.documentedFundingSource || 'verified_bank_receipt';
    const minRefLength = fundingSource === 'funded_exception' ? 10 : 5;
    if (contrib.user_id !== currentUser.id && refText.length < minRefLength) {
        return {
            error:
                fundingSource === 'funded_exception'
                    ? 'Non-Negotiable Rule: A documented & funded exception requires a detailed justification and funding reference (at least 10 characters).'
                    : 'Non-Negotiable Rule: Admins cannot manually mark an unpaid contribution as paid without a verifiable payment reference (at least 5 characters) and funded source.',
        };
    }

    const [{ data: round }, { data: confirmedBefore }, isAdmin] = await Promise.all([
        supabase
            .from('rotational_rounds')
            .select('round_number, recipient_user_id, payout_status')
            .eq('id', contrib.round_id)
            .single(),
        supabase
            .from('rotational_payment_claims')
            .select('amount')
            .eq('contribution_id', contrib.id)
            .eq('status', 'confirmed'),
        isGroupAdmin(supabase, values.groupId, currentUser.id),
    ]);

    if (!isAdmin && round?.recipient_user_id !== currentUser.id) {
        return { error: 'Only a group admin or the round collector can record verified contributions.' };
    }

    if (round?.payout_status === 'paid_out') {
        return { error: 'This round has already been paid out and closed.' };
    }

    const ledgerPaid =
        confirmedBefore && confirmedBefore.length > 0
            ? confirmedBefore.reduce((sum, item) => sum + Number(item.amount || 0), 0)
            : Number(contrib.amount_paid || 0);
    const remaining = Math.max(0, Number(contrib.amount_due) - ledgerPaid);
    if (values.amount > remaining + 0.01) {
        return { error: `Amount exceeds remaining balance (₦${remaining.toLocaleString()}).` };
    }

    const nowISO = new Date().toISOString();
    const method = values.paymentMethod || 'bank_transfer';
    const ref = refText || null;
    const claimRefLabel = ref
        ? `[${fundingSource.replace(/_/g, ' ')}] ${ref}`
        : null;

    // Insert individual payment transaction first so totals always aggregate from immutable transactions
    const { error: claimInsertError } = await supabase.from('rotational_payment_claims').insert({
        contribution_id: contrib.id,
        round_id: contrib.round_id,
        cycle_id: contrib.cycle_id,
        group_id: values.groupId,
        user_id: contrib.user_id,
        amount: values.amount,
        payment_method: method,
        payment_date: nowISO.split('T')[0],
        reference: claimRefLabel,
        status: 'confirmed',
        verified_by: currentUser.id,
        verified_at: nowISO,
    });

    if (claimInsertError) {
        const newPaid = Math.min(
            Number(contrib.amount_due),
            Math.round((ledgerPaid + values.amount) * 100) / 100
        );
        const isNowConfirmed = newPaid >= Number(contrib.amount_due) - 0.01;
        const { error: updateError } = await supabase
            .from('rotational_contributions')
            .update({
                amount_paid: newPaid,
                status: isNowConfirmed ? 'confirmed' : 'partially_paid',
                paid_at: isNowConfirmed ? nowISO : null,
                payment_method: method,
                reference: ref,
                recorded_by: currentUser.id,
            })
            .eq('id', contrib.id);

        if (updateError) {
            console.error('Error recording rotational contribution:', updateError);
            return { error: 'Could not update contribution.' };
        }

        if (isNowConfirmed) {
            const { data: roundContribs } = await supabase
                .from('rotational_contributions')
                .select('status')
                .eq('round_id', contrib.round_id);

            if (
                roundContribs &&
                roundContribs.length > 0 &&
                roundContribs.every((c) => c.status === 'confirmed' || c.status === 'paid')
            ) {
                await supabase
                    .from('rotational_rounds')
                    .update({ payout_status: 'ready_for_payout' })
                    .eq('id', contrib.round_id)
                    .eq('payout_status', 'collecting');
            }
        }
    } else {
        await syncContributionFromTransactions(
            supabase,
            contrib,
            currentUser.id,
            method,
            claimRefLabel,
            nowISO
        );
    }

    if (contrib.user_id !== currentUser.id) {
        await supabase.from('rotational_order_history').insert({
            cycle_id: contrib.cycle_id,
            group_id: values.groupId,
            changed_by: currentUser.id,
            reason: `[VERIFIED CONTRIBUTION] Round #${round?.round_number ?? ''} · ₦${values.amount.toLocaleString()} (${fundingSource.replace(/_/g, ' ')}) · Ref: ${refText}`,
            previous_order: [],
            new_order: [],
        });
    }

    revalidatePath(`/groups/${values.groupId}`);
    revalidatePath('/dashboard');
    return { success: true };
}

export async function payoutRotationalRound(values: {
    roundId: string;
    groupId: string;
    amountPaid?: number;
    paymentDate?: string;
    reference?: string;
    proofUrl?: string;
    fundedExceptionConfirmed?: boolean;
}) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please sign in first.' };
    }

    const isAdmin = await isGroupAdmin(supabase, values.groupId, currentUser.id);
    if (!isAdmin) {
        return { error: 'Only a group admin can mark a round payout.' };
    }

    const [{ data: round }, { data: roundContribs }] = await Promise.all([
        supabase
            .from('rotational_rounds')
            .select('id, cycle_id, group_id, round_number, recipient_user_id, expected_total, payout_status')
            .eq('id', values.roundId)
            .single(),
        supabase
            .from('rotational_contributions')
            .select('amount_paid')
            .eq('round_id', values.roundId),
    ]);

    if (!round || round.group_id !== values.groupId) {
        return { error: 'Round not found.' };
    }

    if (round.payout_status === 'paid_out') {
        return { error: 'This round has already been paid out.' };
    }

    const { data: cycleConfig } = await supabase
        .from('rotational_cycles')
        .select('id, total_rounds, require_full_collection, default_round_policy')
        .eq('id', round.cycle_id)
        .single();

    const requireFullCollection =
        cycleConfig?.default_round_policy === 'strict_continuous' ||
        cycleConfig?.default_round_policy === 'hold_until_resolved' ||
        (cycleConfig?.require_full_collection ?? true);
    const totalCollected = (roundContribs || []).reduce((sum, c) => sum + Number(c.amount_paid || 0), 0);
    const isUnderfunded = totalCollected < Number(round.expected_total) - 0.01;
    if (requireFullCollection && isUnderfunded) {
        const shortfall = Math.max(0, Number(round.expected_total) - totalCollected);
        return {
            error: `Collection Shortfall – Payout Blocked: Collected ₦${totalCollected.toLocaleString()} of ₦${Number(round.expected_total).toLocaleString()} (₦${shortfall.toLocaleString()} shortfall). An underfunded payout cannot be authorized.`,
        };
    }
    if (!requireFullCollection && totalCollected <= 0.01) {
        return { error: 'At least one confirmed contribution is required before recording a payout.' };
    }
    if (!requireFullCollection && isUnderfunded) {
        const refLen = (values.reference?.trim() || '').length;
        if (!values.fundedExceptionConfirmed || refLen < 10) {
            return {
                error:
                    'Non-Negotiable Rule: Authorizing an underfunded payout requires confirming a documented & funded exception with a full reference note (at least 10 characters).',
            };
        }
    }

    const amountPaid =
        values.amountPaid !== undefined
            ? Number(values.amountPaid)
            : requireFullCollection
            ? Number(round.expected_total)
            : totalCollected;
    if (!Number.isFinite(amountPaid) || amountPaid <= 0) {
        return { error: 'Amount paid must be greater than zero.' };
    }
    if (amountPaid > Number(round.expected_total) + 0.01) {
        return {
            error: `Amount paid (₦${amountPaid.toLocaleString()}) cannot exceed the authorized round pool (₦${Number(round.expected_total).toLocaleString()}).`,
        };
    }
    if (amountPaid > totalCollected + 0.01) {
        return {
            error: `Amount paid (₦${amountPaid.toLocaleString()}) cannot exceed the collected amount (₦${totalCollected.toLocaleString()}).`,
        };
    }

    // Prevent a member from collecting twice in the same cycle
    const [{ data: recipientSlot }, { count: priorPaidCount }] = await Promise.all([
        supabase
            .from('rotational_slots')
            .select('id, has_collected')
            .eq('cycle_id', round.cycle_id)
            .eq('user_id', round.recipient_user_id)
            .maybeSingle(),
        supabase
            .from('rotational_rounds')
            .select('*', { count: 'exact', head: true })
            .eq('cycle_id', round.cycle_id)
            .eq('recipient_user_id', round.recipient_user_id)
            .eq('payout_status', 'paid_out'),
    ]);

    if (recipientSlot?.has_collected || (priorPaidCount && priorPaidCount > 0)) {
        return { error: 'This member has already collected their payout for this cycle.' };
    }

    const nowISO = new Date().toISOString();
    const parsedPaymentDate = values.paymentDate?.trim()
        ? new Date(`${values.paymentDate.trim()}T00:00:00Z`)
        : null;
    const paidOutAtISO =
        parsedPaymentDate && !Number.isNaN(parsedPaymentDate.getTime())
            ? parsedPaymentDate.toISOString()
            : nowISO;

    const { data: updatedRound, error: roundUpdateError } = await supabase
        .from('rotational_rounds')
        .update({
            payout_status: 'paid_out',
            paid_out_amount: amountPaid,
            paid_out_at: paidOutAtISO,
            paid_out_by: currentUser.id,
            payout_reference: values.reference?.trim() || null,
            payout_proof_url: values.proofUrl?.trim() || null,
        })
        .eq('id', round.id)
        .neq('payout_status', 'paid_out')
        .select('id')
        .maybeSingle();

    if (roundUpdateError) {
        console.error('Error marking round paid out:', roundUpdateError);
        return { error: 'Could not update round payout status.' };
    }
    if (!updatedRound) {
        return { error: 'This round has already been paid out.' };
    }

    const { error: payoutLedgerError } = await supabase.from('rotational_payouts').insert({
        cycle_id: round.cycle_id,
        round_id: round.id,
        group_id: values.groupId,
        recipient_user_id: round.recipient_user_id,
        amount: amountPaid,
        paid_by: currentUser.id,
        paid_at: paidOutAtISO,
        reference: values.reference?.trim() || null,
        proof_url: values.proofUrl?.trim() || null,
        status: 'confirmed',
    });

    if (payoutLedgerError && payoutLedgerError.code === '23505') {
        return { error: 'Duplicate payout blocked by database ledger constraint.' };
    }

    if (isUnderfunded) {
        await supabase.from('rotational_order_history').insert({
            cycle_id: round.cycle_id,
            group_id: values.groupId,
            changed_by: currentUser.id,
            reason: `[UNDERFUNDED PAYOUT EXCEPTION] Round #${round.round_number} authorized for ₦${amountPaid.toLocaleString()} from ₦${totalCollected.toLocaleString()} verified funds. Exception Note: ${values.reference?.trim() || ''}`,
            previous_order: [],
            new_order: [],
        });
    }

    await supabase
        .from('rotational_slots')
        .update({ has_collected: true, collected_at: paidOutAtISO })
        .eq('cycle_id', round.cycle_id)
        .eq('user_id', round.recipient_user_id);

    // Revoke any open visibility logs for this completed round
    await supabase
        .from('payout_account_access_logs')
        .update({ revoked_at: nowISO })
        .eq('round_id', round.id)
        .is('revoked_at', null);

    if (cycleConfig) {
        const totalRounds = Number(cycleConfig.total_rounds || 1);
        const isFinalRound = round.round_number >= totalRounds;
        await supabase
            .from('rotational_cycles')
            .update({
                current_round: isFinalRound ? totalRounds : round.round_number + 1,
                // Keep active until Admin closes after verifying 100% of cycle obligations & payouts
                status: 'active',
            })
            .eq('id', cycleConfig.id);
    }

    revalidatePath(`/groups/${values.groupId}`);
    revalidatePath('/dashboard');
    return { success: true };
}

export async function closeRotationalCycle(groupId: string) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please sign in first.' };
    }

    const isAdmin = await isGroupAdmin(supabase, groupId, currentUser.id);
    if (!isAdmin) {
        return { error: 'Only a group admin can close the contribution cycle.' };
    }

    const { data: cycle } = await supabase
        .from('rotational_cycles')
        .select('id, total_rounds, commitment_deposit_amount, status')
        .eq('group_id', groupId)
        .single();

    if (!cycle) {
        return { error: 'Rotational cycle not found.' };
    }
    if (cycle.status === 'completed') {
        return { error: 'This contribution cycle is already closed.' };
    }
    if (cycle.status !== 'active') {
        return { error: 'Only an active cycle can be closed.' };
    }

    const [{ data: slots }, { data: rounds }, { data: contribs }, { count: pendingClaimsCount }] =
        await Promise.all([
            supabase
                .from('rotational_slots')
                .select('id, has_collected, deposit_paid, deposit_applied, deposit_refunded')
                .eq('cycle_id', cycle.id),
            supabase
                .from('rotational_rounds')
                .select('id, payout_status')
                .eq('cycle_id', cycle.id),
            supabase
                .from('rotational_contributions')
                .select('id, amount_due, amount_paid')
                .eq('cycle_id', cycle.id),
            supabase
                .from('rotational_payment_claims')
                .select('*', { count: 'exact', head: true })
                .eq('cycle_id', cycle.id)
                .eq('status', 'verification_pending'),
        ]);

    const allCollected = (slots || []).length > 0 && (slots || []).every((s) => s.has_collected);
    const allRoundsPaid =
        (rounds || []).length > 0 && (rounds || []).every((r) => r.payout_status === 'paid_out');
    const unpaidObligations = (contribs || []).filter(
        (c) => Number(c.amount_paid || 0) < Number(c.amount_due || 0) - 0.01
    );

    if (!allCollected || !allRoundsPaid) {
        return { error: 'All members must receive their scheduled payouts before closing the cycle.' };
    }
    if (pendingClaimsCount && pendingClaimsCount > 0) {
        return {
            error: `Cannot close cycle while ${pendingClaimsCount} payment claim(s) are still awaiting verification.`,
        };
    }
    if (unpaidObligations.length > 0) {
        const unpaidSum = unpaidObligations.reduce(
            (sum, c) => sum + Math.max(0, Number(c.amount_due) - Number(c.amount_paid || 0)),
            0
        );
        return {
            error: `Cannot close cycle: ₦${unpaidSum.toLocaleString()} across ${unpaidObligations.length} contribution obligation(s) remains unpaid.`,
        };
    }

    const unreturnedDeposits = (slots || []).reduce(
        (sum, s) =>
            sum +
            Math.max(
                0,
                Number(s.deposit_paid || 0) -
                    Number(s.deposit_applied || 0) -
                    Number(s.deposit_refunded || 0)
            ),
        0
    );
    if (Number(cycle.commitment_deposit_amount || 0) > 0 && unreturnedDeposits > 0.01) {
        return {
            error: `Return held commitment deposits (₦${unreturnedDeposits.toLocaleString()} remaining) before closing the cycle.`,
        };
    }

    const { error: closeError } = await supabase
        .from('rotational_cycles')
        .update({
            status: 'completed',
            current_round: Number(cycle.total_rounds || rounds?.length || 1),
        })
        .eq('id', cycle.id);

    if (closeError) {
        console.error('Error closing cycle:', closeError);
        return { error: 'Could not close contribution cycle.' };
    }

    revalidatePath(`/groups/${groupId}`);
    revalidatePath('/dashboard');
    return { success: true };
}

export async function replaceRotationalMember(values: {
    groupId: string;
    outgoingUserId: string;
    replacementUserId: string;
    agreementNote: string;
    acceptPostPayoutTransfer?: boolean;
    previousContributionsSettlement?: string;
    postPayoutScope?: 'future_rounds_only' | 'agreed_full_transfer';
}) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please sign in first.' };
    }

    const isAdmin = await isGroupAdmin(supabase, values.groupId, currentUser.id);
    if (!isAdmin) {
        return { error: 'Only an authorized group admin can manage member replacement.' };
    }

    if (!values.outgoingUserId || !values.replacementUserId) {
        return { error: 'Select both the outgoing member and replacement member.' };
    }
    if (values.outgoingUserId === values.replacementUserId) {
        return { error: 'Replacement member must be a different person.' };
    }
    if (!values.agreementNote || values.agreementNote.trim().length < 10) {
        return {
            error: 'Document the replacement agreement (at least 10 characters) before proceeding.',
        };
    }

    const [{ data: cycle }, { data: groupMemberCheck }] = await Promise.all([
        supabase
            .from('rotational_cycles')
            .select('id, status, current_round')
            .eq('group_id', values.groupId)
            .single(),
        supabase
            .from('group_members')
            .select('user_id')
            .eq('group_id', values.groupId)
            .eq('user_id', values.replacementUserId)
            .maybeSingle(),
    ]);

    if (!cycle || cycle.status !== 'active') {
        return { error: 'Member replacement applies only to active contribution cycles.' };
    }
    if (!groupMemberCheck) {
        return {
            error: 'Invite or add the replacement person to this group before assigning them to the cycle.',
        };
    }

    const [{ data: slots }, { data: rounds }, { data: outgoingContribs }, { data: openDefaults }] =
        await Promise.all([
            supabase
                .from('rotational_slots')
                .select('id, user_id, slot_order, has_collected')
                .eq('cycle_id', cycle.id)
                .order('slot_order', { ascending: true }),
            supabase
                .from('rotational_rounds')
                .select('id, round_number, recipient_user_id, payout_status, contribution_deadline, due_date')
                .eq('cycle_id', cycle.id),
            supabase
                .from('rotational_contributions')
                .select('id, round_id, amount_due, amount_paid, status')
                .eq('cycle_id', cycle.id)
                .eq('user_id', values.outgoingUserId),
            supabase
                .from('rotational_defaults')
                .select('contribution_id, status')
                .eq('cycle_id', cycle.id)
                .eq('user_id', values.outgoingUserId)
                .neq('status', 'resolved'),
        ]);

    const currentSlots = slots || [];
    const outgoingSlot = currentSlots.find((s) => s.user_id === values.outgoingUserId);
    if (!outgoingSlot) {
        return { error: 'Outgoing member is not assigned a slot in this cycle.' };
    }

    const existingReplacementSlot = currentSlots.find((s) => s.user_id === values.replacementUserId);
    if (existingReplacementSlot) {
        return { error: 'Replacement member already holds a collection slot in this cycle.' };
    }

    const roundMap = new Map((rounds || []).map((r) => [r.id, r]));
    const defaultedContribIds = new Set((openDefaults || []).map((d) => d.contribution_id));
    const totalPreviouslyPaid = (outgoingContribs || []).reduce(
        (sum, c) => sum + Number(c.amount_paid || 0),
        0
    );
    const totalRemainingObligation = (outgoingContribs || []).reduce(
        (sum, c) => sum + Math.max(0, Number(c.amount_due || 0) - Number(c.amount_paid || 0)),
        0
    );

    const todayISO = new Date().toISOString().split('T')[0];
    const currentRoundNum = Number(cycle.current_round || 1);
    const postPayoutScope = values.postPayoutScope || 'future_rounds_only';

    // Situation A: Outgoing member has NOT collected yet
    if (!outgoingSlot.has_collected) {
        if (
            totalPreviouslyPaid > 0 &&
            (!values.previousContributionsSettlement ||
                values.previousContributionsSettlement.trim().length < 8)
        ) {
            return {
                error: `Situation A requires documenting how the outgoing member's prior ₦${totalPreviouslyPaid.toLocaleString()} contribution(s) will be settled.`,
            };
        }
    } else {
        // Situation B: Outgoing member HAS ALREADY collected
        if (totalRemainingObligation > 0 && !values.acceptPostPayoutTransfer) {
            return {
                error: `Situation B: Outgoing member already collected their payout and owes ₦${totalRemainingObligation.toLocaleString()}. Confirm how future responsibilities vs existing debt are handled before proceeding.`,
            };
        }
    }

    const openUnpaidContribIds = (outgoingContribs || [])
        .filter((c) => {
            const r = roundMap.get(c.round_id);
            const paid = Number(c.amount_paid || 0);
            if (!r || r.payout_status === 'paid_out' || paid > 0.01) return false;

            if (!outgoingSlot.has_collected) {
                return true; // Situation A: all open unpaid future rounds transfer
            }

            // Situation B: preserve already-due/overdue/defaulted obligations on outgoing member
            // unless an explicit full-debt settlement/transfer agreement is confirmed!
            if (postPayoutScope === 'agreed_full_transfer') {
                return true;
            }
            const deadline = (r.contribution_deadline || r.due_date || '').split('T')[0];
            const isFutureRound = r.round_number > currentRoundNum && (!deadline || deadline > todayISO);
            return isFutureRound && !defaultedContribIds.has(c.id) && c.status !== 'overdue';
        })
        .map((c) => c.id);

    const preservedDebtAmount = (outgoingContribs || [])
        .filter((c) => !openUnpaidContribIds.includes(c.id))
        .reduce(
            (sum, c) => sum + Math.max(0, Number(c.amount_due || 0) - Number(c.amount_paid || 0)),
            0
        );

    const nowISO = new Date().toISOString();

    if (!outgoingSlot.has_collected) {
        // Situation A: transfer uncollected collection slot and remaining rounds
        await supabase
            .from('rotational_slots')
            .update({
                user_id: values.replacementUserId,
                confirmed: true,
                confirmed_at: nowISO,
            })
            .eq('id', outgoingSlot.id);

        const futureRecipientRoundIds = (rounds || [])
            .filter(
                (r) => r.recipient_user_id === values.outgoingUserId && r.payout_status !== 'paid_out'
            )
            .map((r) => r.id);

        if (futureRecipientRoundIds.length > 0) {
            await supabase
                .from('rotational_rounds')
                .update({ recipient_user_id: values.replacementUserId })
                .in('id', futureRecipientRoundIds);
        }
    }

    if (openUnpaidContribIds.length > 0) {
        await supabase
            .from('rotational_contributions')
            .update({ user_id: values.replacementUserId })
            .in('id', openUnpaidContribIds);
    }

    const previousOrder = currentSlots.map((s) => ({
        slot_order: s.slot_order,
        user_id: s.user_id,
        has_collected: s.has_collected,
    }));
    const newOrder = currentSlots.map((s) => ({
        slot_order: s.slot_order,
        user_id: s.user_id === values.outgoingUserId && !outgoingSlot.has_collected
            ? values.replacementUserId
            : s.user_id,
        obligation_assumed_by:
            s.user_id === values.outgoingUserId ? values.replacementUserId : undefined,
        preserved_outgoing_debt:
            s.user_id === values.outgoingUserId && preservedDebtAmount > 0
                ? preservedDebtAmount
                : undefined,
    }));

    const situationLabel = outgoingSlot.has_collected
        ? `Situation B (Already Collected · ${
              postPayoutScope === 'agreed_full_transfer'
                  ? 'Agreed Debt Transfer'
                  : `Future Rounds Only — ₦${preservedDebtAmount.toLocaleString()} preserved on outgoing member`
          })`
        : `Situation A (Not Yet Collected · Prior Contributions: ${
              values.previousContributionsSettlement?.trim() || `₦${totalPreviouslyPaid.toLocaleString()} recorded`
          })`;

    await supabase.from('rotational_order_history').insert({
        cycle_id: cycle.id,
        group_id: values.groupId,
        changed_by: currentUser.id,
        reason: `Member replacement [Slot #${outgoingSlot.slot_order} · ${situationLabel}]: ${values.agreementNote.trim()}`,
        previous_order: previousOrder,
        new_order: newOrder,
    });

    revalidatePath(`/groups/${values.groupId}`);
    revalidatePath('/dashboard');
    return { success: true, preservedDebtAmount };
}

export async function recordCommitmentDeposit(values: {
    groupId: string;
    slotId: string;
    mode: 'submit' | 'verify_held';
    amount?: number;
    reference?: string;
}) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please sign in first.' };
    }

    const [{ data: slot }, isAdmin] = await Promise.all([
        supabase
            .from('rotational_slots')
            .select('id, cycle_id, group_id, user_id, deposit_expected, deposit_paid, deposit_status')
            .eq('id', values.slotId)
            .single(),
        isGroupAdmin(supabase, values.groupId, currentUser.id),
    ]);

    if (!slot || slot.group_id !== values.groupId) {
        return { error: 'Member slot not found.' };
    }

    const { data: cycle } = await supabase
        .from('rotational_cycles')
        .select('commitment_deposit_amount')
        .eq('id', slot.cycle_id)
        .single();

    const expectedDeposit = Math.max(
        0,
        Number(cycle?.commitment_deposit_amount ?? slot.deposit_expected ?? 0)
    );
    if (expectedDeposit <= 0) {
        return { error: 'This cycle does not require a commitment deposit.' };
    }

    if (values.mode === 'submit') {
        if (slot.user_id !== currentUser.id) {
            return { error: 'You can only submit confirmation for your own commitment deposit.' };
        }
        if (slot.deposit_status === 'held') {
            return { error: 'Your commitment deposit is already verified as held.' };
        }
        const { error } = await supabase
            .from('rotational_slots')
            .update({
                deposit_expected: expectedDeposit,
                deposit_status: 'submitted',
                deposit_reference: values.reference?.trim() || null,
            })
            .eq('id', slot.id);

        if (error) {
            return { error: 'Could not submit commitment deposit confirmation. Ensure deposit columns exist.' };
        }
        revalidatePath(`/groups/${values.groupId}`);
        return { success: true };
    }

    if (!isAdmin) {
        return { error: 'Only a group admin can verify commitment deposits as held.' };
    }

    const paidAmount = Math.max(0, Number(values.amount ?? expectedDeposit));
    if (!Number.isFinite(paidAmount) || paidAmount <= 0) {
        return { error: 'Deposit amount must be greater than zero.' };
    }

    const nextStatus = paidAmount >= expectedDeposit - 0.01 ? 'held' : 'pending';
    const { error } = await supabase
        .from('rotational_slots')
        .update({
            deposit_expected: expectedDeposit,
            deposit_paid: Math.min(expectedDeposit, paidAmount),
            deposit_status: nextStatus,
            deposit_reference: values.reference?.trim() || null,
        })
        .eq('id', slot.id);

    if (error) {
        console.error('Error recording commitment deposit:', error);
        return { error: 'Could not update commitment deposit. Ensure deposit columns exist.' };
    }

    revalidatePath(`/groups/${values.groupId}`);
    revalidatePath('/dashboard');
    return { success: true };
}

export async function applyCommitmentDepositToDefault(values: {
    groupId: string;
    slotId: string;
    contributionId: string;
    reason?: string;
}) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please sign in first.' };
    }

    const isAdmin = await isGroupAdmin(supabase, values.groupId, currentUser.id);
    if (!isAdmin) {
        return { error: 'Only a group admin can initiate a default recovery from a commitment deposit.' };
    }

    const [{ data: slot }, { data: contrib }] = await Promise.all([
        supabase
            .from('rotational_slots')
            .select('id, cycle_id, group_id, user_id, deposit_paid, deposit_applied, deposit_refunded')
            .eq('id', values.slotId)
            .single(),
        supabase
            .from('rotational_contributions')
            .select('id, round_id, cycle_id, group_id, user_id, amount_due, amount_paid')
            .eq('id', values.contributionId)
            .single(),
    ]);

    if (!slot || !contrib || slot.group_id !== values.groupId || contrib.user_id !== slot.user_id) {
        return { error: 'Invalid slot or contribution obligation selected.' };
    }

    const availableDeposit = Math.max(
        0,
        Number(slot.deposit_paid || 0) -
            Number(slot.deposit_applied || 0) -
            Number(slot.deposit_refunded || 0)
    );
    const remainingObligation = Math.max(
        0,
        Number(contrib.amount_due || 0) - Number(contrib.amount_paid || 0)
    );

    if (availableDeposit <= 0.01) {
        return { error: 'This member has no remaining commitment deposit buffer to apply.' };
    }
    if (remainingObligation <= 0.01) {
        return { error: 'This round contribution is already fully paid.' };
    }

    const applyAmount = Math.round(Math.min(availableDeposit, remainingObligation) * 100) / 100;
    const nowISO = new Date().toISOString();
    const auditRef = values.reason?.trim()
        ? `Commitment Deposit Default Recovery: ${values.reason.trim()}`
        : 'Applied from Commitment Deposit due to default';

    const { error: claimError } = await supabase.from('rotational_payment_claims').insert({
        contribution_id: contrib.id,
        round_id: contrib.round_id,
        cycle_id: contrib.cycle_id,
        group_id: values.groupId,
        user_id: contrib.user_id,
        amount: applyAmount,
        payment_method: 'commitment_deposit',
        payment_date: nowISO.split('T')[0],
        reference: auditRef,
        status: 'confirmed',
        verified_by: currentUser.id,
        verified_at: nowISO,
    });

    if (claimError) {
        console.error('Error recording deposit recovery transaction:', claimError);
        return { error: 'Could not apply commitment deposit to contribution transaction ledger.' };
    }

    await syncContributionFromTransactions(
        supabase,
        contrib,
        currentUser.id,
        'commitment_deposit',
        auditRef,
        nowISO
    );

    const nextApplied = Number(slot.deposit_applied || 0) + applyAmount;
    const remainingAfter = Math.max(
        0,
        Number(slot.deposit_paid || 0) - nextApplied - Number(slot.deposit_refunded || 0)
    );

    const { error: applyDepositDefaultErr } = await supabase
        .from('rotational_slots')
        .update({
            deposit_applied: nextApplied,
            deposit_status: remainingAfter <= 0.01 ? 'applied_to_default' : 'partially_applied',
        })
        .eq('id', slot.id);

    if (applyDepositDefaultErr) {
        console.warn('Could not update slot deposit status:', applyDepositDefaultErr);
    }

    const { data: openDef } = await supabase
        .from('rotational_defaults')
        .select('id, amount_owed')
        .eq('contribution_id', contrib.id)
        .neq('status', 'resolved')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

    await recordDefaultResolutionAudit(supabase, {
        defaultId: openDef?.id || null,
        cycleId: contrib.cycle_id,
        roundId: contrib.round_id,
        userId: contrib.user_id,
        resolutionType: 'Reserve',
        amountResolved: applyAmount,
        approvedBy: currentUser.id,
        notes: auditRef,
    });

    revalidatePath(`/groups/${values.groupId}`);
    revalidatePath('/dashboard');
    return { success: true, appliedAmount: applyAmount };
}

export async function refundCommitmentDeposits(values: {
    groupId: string;
    slotId?: string;
}) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please sign in first.' };
    }

    const isAdmin = await isGroupAdmin(supabase, values.groupId, currentUser.id);
    if (!isAdmin) {
        return { error: 'Only a group admin can return commitment deposits.' };
    }

    const { data: cycle } = await supabase
        .from('rotational_cycles')
        .select('id, commitment_deposit_amount')
        .eq('group_id', values.groupId)
        .single();

    if (!cycle) {
        return { error: 'Rotational cycle not found.' };
    }

    const [{ data: slots }, { data: contribs }] = await Promise.all([
        supabase
            .from('rotational_slots')
            .select('id, user_id, deposit_paid, deposit_applied, deposit_refunded')
            .eq('cycle_id', cycle.id),
        supabase
            .from('rotational_contributions')
            .select('user_id, amount_due, amount_paid')
            .eq('cycle_id', cycle.id),
    ]);

    const owedByUser = new Map<string, number>();
    (contribs || []).forEach((c) => {
        const owed = Math.max(0, Number(c.amount_due || 0) - Number(c.amount_paid || 0));
        owedByUser.set(c.user_id, (owedByUser.get(c.user_id) || 0) + owed);
    });

    const targetSlots = values.slotId
        ? (slots || []).filter((s) => s.id === values.slotId)
        : (slots || []);

    if (targetSlots.length === 0) {
        return { error: 'No member slots found to refund.' };
    }

    const nowISO = new Date().toISOString();
    let refundedCount = 0;

    for (const slot of targetSlots) {
        const available = Math.max(
            0,
            Number(slot.deposit_paid || 0) -
                Number(slot.deposit_applied || 0) -
                Number(slot.deposit_refunded || 0)
        );
        if (available <= 0.01) continue;

        const memberOwed = owedByUser.get(slot.user_id) || 0;
        if (memberOwed > 0.01) {
            if (values.slotId) {
                return {
                    error: `Cannot return deposit while this member still owes ₦${memberOwed.toLocaleString()} in scheduled contributions.`,
                };
            }
            continue;
        }

        await supabase
            .from('rotational_slots')
            .update({
                deposit_refunded: Number(slot.deposit_refunded || 0) + available,
                deposit_status: 'refunded',
                deposit_refunded_at: nowISO,
            })
            .eq('id', slot.id);
        refundedCount += 1;
    }

    if (refundedCount === 0) {
        return {
            error: 'No eligible held commitment deposits are ready to return (either already returned/applied or members still have unpaid obligations).',
        };
    }

    revalidatePath(`/groups/${values.groupId}`);
    revalidatePath('/dashboard');
    return { success: true, refundedCount };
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

export async function nominateRotationalGuarantor(values: {
    groupId: string;
    slotId: string;
    guarantorName: string;
    guarantorContact: string;
}) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please sign in or join the group first.' };
    }

    if (!values.guarantorName || values.guarantorName.trim().length < 2) {
        return { error: 'Enter the guarantor full name.' };
    }
    if (!values.guarantorContact || values.guarantorContact.trim().length < 5) {
        return { error: 'Enter the guarantor phone/WhatsApp number or email.' };
    }

    const [{ data: slot }, isAdmin] = await Promise.all([
        supabase
            .from('rotational_slots')
            .select('id, group_id, user_id')
            .eq('id', values.slotId)
            .single(),
        isGroupAdmin(supabase, values.groupId, currentUser.id),
    ]);

    if (!slot || slot.group_id !== values.groupId) {
        return { error: 'Member slot not found.' };
    }
    if (!isAdmin && slot.user_id !== currentUser.id) {
        return { error: 'You can only nominate a guarantor for your own position.' };
    }

    const token = crypto.randomBytes(16).toString('hex');
    const { error } = await supabase
        .from('rotational_slots')
        .update({
            guarantor_name: values.guarantorName.trim(),
            guarantor_contact: values.guarantorContact.trim(),
            guarantor_status: 'pending_confirmation',
            guarantor_terms_accepted: false,
            guarantor_confirmed_at: null,
            guarantor_token: token,
        })
        .eq('id', slot.id);

    if (error) {
        console.error('Error saving guarantor nomination:', error);
        return { error: 'Could not save guarantor nomination. Ensure guarantor columns exist on rotational_slots.' };
    }

    revalidatePath(`/groups/${values.groupId}`);
    return { success: true, token };
}

export async function verifyGuarantorManually(values: {
    groupId: string;
    slotId: string;
    decision: 'confirm' | 'decline' | 'remove';
}) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please sign in first.' };
    }

    const isAdmin = await isGroupAdmin(supabase, values.groupId, currentUser.id);
    if (!isAdmin) {
        return { error: 'Only a group admin can manually verify or remove a guarantor record.' };
    }

    const nowISO = new Date().toISOString();
    const updatePayload =
        values.decision === 'remove'
            ? {
                  guarantor_name: null,
                  guarantor_contact: null,
                  guarantor_status: 'none',
                  guarantor_terms_accepted: false,
                  guarantor_confirmed_at: null,
                  guarantor_token: null,
              }
            : {
                  guarantor_status: values.decision === 'confirm' ? 'confirmed' : 'declined',
                  guarantor_terms_accepted: values.decision === 'confirm',
                  guarantor_confirmed_at: values.decision === 'confirm' ? nowISO : null,
              };

    const { error } = await supabase
        .from('rotational_slots')
        .update(updatePayload)
        .eq('id', values.slotId)
        .eq('group_id', values.groupId);

    if (error) {
        console.error('Error updating guarantor status:', error);
        return { error: 'Could not update guarantor record.' };
    }

    revalidatePath(`/groups/${values.groupId}`);
    return { success: true };
}

export async function respondToGuarantorRequest(values: {
    token: string;
    decision: 'confirm' | 'decline';
    acceptedTerms?: boolean;
}) {
    const supabase = createClient();

    if (!values.token) {
        return { error: 'Missing guarantor confirmation token.' };
    }
    if (values.decision === 'confirm' && !values.acceptedTerms) {
        return { error: 'You must accept the documented guarantee terms before confirming.' };
    }

    const { data: slot } = await supabase
        .from('rotational_slots')
        .select('id, group_id, guarantor_status')
        .eq('guarantor_token', values.token)
        .maybeSingle();

    if (!slot) {
        return { error: 'Guarantor confirmation request not found.' };
    }
    if (slot.guarantor_status === 'confirmed' || slot.guarantor_status === 'declined') {
        return { error: 'This guarantor request has already been responded to.' };
    }

    const nowISO = new Date().toISOString();
    const { error } = await supabase
        .from('rotational_slots')
        .update({
            guarantor_status: values.decision === 'confirm' ? 'confirmed' : 'declined',
            guarantor_terms_accepted: values.decision === 'confirm',
            guarantor_confirmed_at: values.decision === 'confirm' ? nowISO : null,
        })
        .eq('id', slot.id);

    if (error) {
        console.error('Error responding to guarantor request:', error);
        return { error: 'Could not save confirmation response.' };
    }

    revalidatePath(`/groups/${slot.group_id}`);
    revalidatePath(`/guarantor/${values.token}`);
    return { success: true };
}

async function recordDefaultResolutionAudit(
    supabase: ReturnType<typeof createClient>,
    params: {
        defaultId: string | null;
        cycleId: string;
        roundId: string;
        userId: string;
        resolutionType: 'Recovery' | 'Reserve' | 'Replacement' | 'Extension';
        amountResolved: number;
        approvedBy: string;
        notes?: string;
    }
) {
    const todayISO = new Date().toISOString().split('T')[0];

    let targetDefaultId = params.defaultId;
    if (!targetDefaultId) {
        const { data: cdRow } = await supabase
            .from('contribution_defaults')
            .select('id')
            .eq('cycle_id', params.cycleId)
            .eq('round_id', params.roundId)
            .eq('user_id', params.userId)
            .neq('status', 'Resolved')
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();
        if (cdRow?.id) targetDefaultId = cdRow.id;
    }

    if (targetDefaultId) {
        const { error: resErr } = await supabase.from('default_resolutions').insert({
            default_id: targetDefaultId,
            resolution_type: params.resolutionType,
            amount_resolved: Math.max(0, Number(params.amountResolved || 0)),
            approved_by: params.approvedBy,
            resolution_date: todayISO,
            notes: params.notes?.trim() || null,
        });
        if (resErr && resErr.code !== '42P01' && resErr.code !== 'PGRST205') {
            console.warn('Could not insert default_resolutions row:', resErr);
        }
    }
}

export async function recordRotationalDefault(values: {
    groupId: string;
    contributionId: string;
    notes?: string;
}) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please sign in first.' };
    }

    const isAdmin = await isGroupAdmin(supabase, values.groupId, currentUser.id);
    if (!isAdmin) {
        return { error: 'Only a group admin can record and escalate a default.' };
    }

    const { data: contrib } = await supabase
        .from('rotational_contributions')
        .select('id, round_id, cycle_id, group_id, user_id, amount_due, amount_paid')
        .eq('id', values.contributionId)
        .single();

    if (!contrib || contrib.group_id !== values.groupId) {
        return { error: 'Contribution record not found.' };
    }

    const remaining = Math.max(0, Number(contrib.amount_due || 0) - Number(contrib.amount_paid || 0));
    if (remaining <= 0.01) {
        return { error: 'This contribution has no outstanding balance.' };
    }

    const [{ data: round }, { data: cycle }] = await Promise.all([
        supabase
            .from('rotational_rounds')
            .select('round_number, contribution_deadline, due_date')
            .eq('id', contrib.round_id)
            .single(),
        supabase
            .from('rotational_cycles')
            .select('*')
            .eq('id', contrib.cycle_id)
            .single(),
    ]);

    const deadlineISO = (round?.contribution_deadline || round?.due_date || '').split('T')[0];
    const todayISO = new Date().toISOString().split('T')[0];
    if (deadlineISO && todayISO <= deadlineISO) {
        return { error: 'Cannot record a default before the contribution deadline has passed.' };
    }

    const graceDays = Math.max(0, Number(cycle?.grace_period_days ?? 3));
    const graceEnd = deadlineISO ? new Date(`${deadlineISO}T00:00:00Z`) : new Date();
    graceEnd.setUTCDate(graceEnd.getUTCDate() + graceDays);
    const graceDeadlineISO = graceEnd.toISOString().split('T')[0];

    const lateFeeApplied = Math.max(0, Number(cycle?.late_fee_amount || 0));
    const notes =
        values.notes?.trim() ||
        `Escalated Round ${round?.round_number ?? ''} unpaid balance after ${graceDays}-day grace period.`;

    await supabase
        .from('rotational_contributions')
        .update({ status: 'overdue' })
        .eq('id', contrib.id);

    let { data: insertedDefault, error: defaultInsertError } = await supabase
        .from('rotational_defaults')
        .insert({
            cycle_id: contrib.cycle_id,
            round_id: contrib.round_id,
            contribution_id: contrib.id,
            group_id: values.groupId,
            user_id: contrib.user_id,
            amount_owed: remaining,
            late_fee_applied: lateFeeApplied,
            grace_deadline: graceDeadlineISO,
            status: 'defaulted',
            notes,
            recorded_by: currentUser.id,
        })
        .select('id')
        .maybeSingle();

    if (defaultInsertError && (defaultInsertError.code === '42703' || defaultInsertError.code === 'PGRST204' || defaultInsertError.code === '23514')) {
        const retry = await supabase
            .from('rotational_defaults')
            .insert({
                cycle_id: contrib.cycle_id,
                round_id: contrib.round_id,
                contribution_id: contrib.id,
                group_id: values.groupId,
                user_id: contrib.user_id,
                amount_owed: remaining,
                grace_deadline: graceDeadlineISO,
                status: 'recorded',
                notes,
                recorded_by: currentUser.id,
            })
            .select('id')
            .maybeSingle();
        defaultInsertError = retry.error;
        insertedDefault = retry.data;
    }

    // Sync normalized contribution_defaults table (if provisioned)
    const { error: cdErr } = await supabase.from('contribution_defaults').insert({
        ...(insertedDefault?.id ? { id: insertedDefault.id } : {}),
        cycle_id: contrib.cycle_id,
        round_id: contrib.round_id,
        user_id: contrib.user_id,
        expected_amount: Number(contrib.amount_due || 0),
        unpaid_amount: remaining,
        default_date: todayISO,
        status: 'Open',
    });
    if (cdErr && cdErr.code !== '42P01' && cdErr.code !== 'PGRST205' && cdErr.code !== '23505') {
        console.warn('Could not sync contribution_defaults row:', cdErr);
    }

    if (defaultInsertError) {
        // Fallback audit record when rotational_defaults table hasn't been created yet
        await supabase.from('rotational_order_history').insert({
            cycle_id: contrib.cycle_id,
            group_id: values.groupId,
            changed_by: currentUser.id,
            reason: `[DEFAULT RECORDED] Round ${round?.round_number ?? ''} — ₦${remaining.toLocaleString()} debt${lateFeeApplied > 0 ? ` + ₦${lateFeeApplied.toLocaleString()} flat late fee` : ''}: ${notes}`,
            previous_order: [],
            new_order: [],
        });
    }

    revalidatePath(`/groups/${values.groupId}`);
    revalidatePath('/dashboard');
    return { success: true };
}

export async function updateDefaultResolution(values: {
    groupId: string;
    defaultId: string;
    status:
        | 'defaulted'
        | 'group_notified'
        | 'dispute_resolution'
        | 'recovery_in_progress'
        | 'formal_recovery'
        | 'resolved';
    notes?: string;
}) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please sign in first.' };
    }

    const isAdmin = await isGroupAdmin(supabase, values.groupId, currentUser.id);
    if (!isAdmin) {
        return { error: 'Only a group admin can update default resolution status.' };
    }

    const nowISO = new Date().toISOString();
    const { error } = await supabase
        .from('rotational_defaults')
        .update({
            status: values.status,
            notes: values.notes?.trim() || undefined,
            resolved_at: values.status === 'resolved' ? nowISO : null,
        })
        .eq('id', values.defaultId)
        .eq('group_id', values.groupId);

    if (error) {
        console.error('Error updating default status:', error);
        return { error: 'Could not update default resolution status.' };
    }

    const mappedCdStatus =
        values.status === 'resolved'
            ? 'Resolved'
            : values.status === 'defaulted'
              ? 'Open'
              : 'Under Review';

    await supabase
        .from('contribution_defaults')
        .update({ status: mappedCdStatus })
        .eq('id', values.defaultId);

    revalidatePath(`/groups/${values.groupId}`);
    return { success: true };
}

export async function recordDefaultResolution(values: {
    groupId: string;
    defaultId: string;
    resolutionType: 'Recovery' | 'Reserve' | 'Replacement' | 'Extension';
    amountResolved: number;
    notes?: string;
}) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please sign in first.' };
    }

    const isAdmin = await isGroupAdmin(supabase, values.groupId, currentUser.id);
    if (!isAdmin) {
        return { error: 'Only a group admin can record a default resolution.' };
    }

    const amountResolved = Math.max(0, Number(values.amountResolved || 0));
    const notes = values.notes?.trim() || null;

    const { data: defRow } = await supabase
        .from('rotational_defaults')
        .select('id, cycle_id, round_id, user_id, amount_owed, status')
        .eq('id', values.defaultId)
        .eq('group_id', values.groupId)
        .maybeSingle();

    if (!defRow) {
        return { error: 'Default record not found.' };
    }

    const todayISO = new Date().toISOString().split('T')[0];
    const nowISO = new Date().toISOString();

    const { error: insertErr } = await supabase.from('default_resolutions').insert({
        default_id: defRow.id,
        resolution_type: values.resolutionType,
        amount_resolved: amountResolved,
        approved_by: currentUser.id,
        resolution_date: todayISO,
        notes,
    });

    if (insertErr && insertErr.code !== '42P01' && insertErr.code !== 'PGRST205') {
        console.error('Error recording default resolution:', insertErr);
        return { error: 'Could not record default resolution.' };
    }

    const isFullyResolved = amountResolved >= Number(defRow.amount_owed || 0) - 0.01 && Number(defRow.amount_owed || 0) > 0;
    const nextRotStatus = isFullyResolved ? 'resolved' : 'recovery_in_progress';
    const nextCdStatus = isFullyResolved ? 'Resolved' : 'Under Review';

    await Promise.all([
        supabase
            .from('rotational_defaults')
            .update({
                status: nextRotStatus,
                ...(notes ? { notes: `[${values.resolutionType}] ${notes}` } : {}),
                ...(isFullyResolved ? { resolved_at: nowISO } : {}),
            })
            .eq('id', defRow.id),
        supabase
            .from('contribution_defaults')
            .update({
                status: nextCdStatus,
                unpaid_amount: Math.max(0, Number(defRow.amount_owed || 0) - amountResolved),
            })
            .eq('id', defRow.id),
        supabase.from('rotational_order_history').insert({
            cycle_id: defRow.cycle_id,
            group_id: values.groupId,
            changed_by: currentUser.id,
            reason: `[DEFAULT RESOLUTION · ${values.resolutionType.toUpperCase()}] ₦${amountResolved.toLocaleString()}${notes ? ` — ${notes}` : ''}`,
            previous_order: [],
            new_order: [],
        }),
    ]);

    revalidatePath(`/groups/${values.groupId}`);
    revalidatePath('/dashboard');
    return { success: true };
}

async function computeMemberSavingsBalance(
    supabase: ReturnType<typeof createClient>,
    planId: string,
    userId: string
) {
    const [{ data: contribs }, { data: withdrawals }] = await Promise.all([
        supabase
            .from('savings_contributions')
            .select('amount, status')
            .eq('plan_id', planId)
            .eq('user_id', userId),
        supabase
            .from('savings_withdrawals')
            .select('amount, status')
            .eq('plan_id', planId)
            .eq('user_id', userId),
    ]);

    const verifiedContributed = (contribs || [])
        .filter((c) => c.status === 'verified')
        .reduce((sum, c) => sum + Number(c.amount || 0), 0);

    const approvedWithdrawn = (withdrawals || [])
        .filter((w) => w.status === 'approved')
        .reduce((sum, w) => sum + Number(w.amount || 0), 0);

    const pendingWithdrawn = (withdrawals || [])
        .filter((w) => w.status === 'pending')
        .reduce((sum, w) => sum + Number(w.amount || 0), 0);

    const availableBalance = Math.max(0, verifiedContributed - approvedWithdrawn);

    return {
        verifiedContributed,
        approvedWithdrawn,
        pendingWithdrawn,
        availableBalance,
        requestableBalance: Math.max(0, availableBalance - pendingWithdrawn),
    };
}

export async function submitSavingsContribution(values: {
    groupId: string;
    planId: string;
    periodNumber: number;
    amount: number;
    paymentMethod?: string;
    note?: string;
}) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please sign in first.' };
    }

    const numericAmount = Number(values.amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
        return { error: 'Contribution amount must be greater than zero.' };
    }

    const { data: membership } = await supabase
        .from('group_members')
        .select('user_id')
        .eq('group_id', values.groupId)
        .eq('user_id', currentUser.id)
        .maybeSingle();

    if (!membership) {
        return { error: 'Only group members can submit savings contributions.' };
    }

    const { data: plan } = await supabase
        .from('savings_plans')
        .select('id, status, total_periods')
        .eq('id', values.planId)
        .eq('group_id', values.groupId)
        .maybeSingle();

    if (!plan) {
        return { error: 'Savings plan not found.' };
    }
    if (plan.status === 'completed') {
        return { error: 'This savings plan is already completed.' };
    }

    const periodNum = Math.round(Number(values.periodNumber));
    if (periodNum < 1 || periodNum > Number(plan.total_periods)) {
        return { error: `Period must be between 1 and ${plan.total_periods}.` };
    }

    const { error } = await supabase.from('savings_contributions').insert({
        plan_id: values.planId,
        group_id: values.groupId,
        user_id: currentUser.id,
        period_number: periodNum,
        amount: numericAmount,
        status: 'verification_pending',
        payment_method: values.paymentMethod?.trim() || null,
        note: values.note?.trim() || null,
        submitted_by: currentUser.id,
        submitted_at: new Date().toISOString(),
    });

    if (error) {
        console.error('Error submitting savings contribution:', error);
        return { error: 'Could not submit your savings contribution.' };
    }

    revalidatePath(`/groups/${values.groupId}`);
    revalidatePath('/dashboard');
    return { success: true };
}

export async function recordSavingsContributionAdmin(values: {
    groupId: string;
    planId: string;
    memberUserId: string;
    periodNumber: number;
    amount: number;
    paymentMethod?: string;
    note?: string;
}) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please sign in first.' };
    }

    const isAdmin = await isGroupAdmin(supabase, values.groupId, currentUser.id);
    if (!isAdmin) {
        return { error: 'Only a group admin can directly record verified deposits.' };
    }

    const numericAmount = Number(values.amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
        return { error: 'Contribution amount must be greater than zero.' };
    }

    const [{ data: membership }, { data: plan }] = await Promise.all([
        supabase
            .from('group_members')
            .select('user_id')
            .eq('group_id', values.groupId)
            .eq('user_id', values.memberUserId)
            .maybeSingle(),
        supabase
            .from('savings_plans')
            .select('id, status, total_periods')
            .eq('id', values.planId)
            .eq('group_id', values.groupId)
            .maybeSingle(),
    ]);

    if (!membership) {
        return { error: 'Selected user is not a member of this group.' };
    }
    if (!plan) {
        return { error: 'Savings plan not found.' };
    }
    if (plan.status === 'completed') {
        return { error: 'This savings plan is already completed.' };
    }

    const periodNum = Math.round(Number(values.periodNumber));
    if (periodNum < 1 || periodNum > Number(plan.total_periods)) {
        return { error: `Period must be between 1 and ${plan.total_periods}.` };
    }

    const nowISO = new Date().toISOString();
    const { error } = await supabase.from('savings_contributions').insert({
        plan_id: values.planId,
        group_id: values.groupId,
        user_id: values.memberUserId,
        period_number: periodNum,
        amount: numericAmount,
        status: 'verified',
        payment_method: values.paymentMethod?.trim() || null,
        note: values.note?.trim() || null,
        submitted_by: currentUser.id,
        submitted_at: nowISO,
        verified_by: currentUser.id,
        verified_at: nowISO,
    });

    if (error) {
        console.error('Error recording savings deposit:', error);
        return { error: 'Could not record savings contribution.' };
    }

    revalidatePath(`/groups/${values.groupId}`);
    revalidatePath('/dashboard');
    return { success: true };
}

export async function reviewSavingsContribution(values: {
    groupId: string;
    contributionId: string;
    decision: 'verified' | 'rejected';
}) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please sign in first.' };
    }

    const isAdmin = await isGroupAdmin(supabase, values.groupId, currentUser.id);
    if (!isAdmin) {
        return { error: 'Only a group admin can verify savings deposits.' };
    }

    const { data: updated, error } = await supabase
        .from('savings_contributions')
        .update({
            status: values.decision,
            verified_by: currentUser.id,
            verified_at: new Date().toISOString(),
        })
        .eq('id', values.contributionId)
        .eq('group_id', values.groupId)
        .eq('status', 'verification_pending')
        .select('id')
        .maybeSingle();

    if (error) {
        console.error('Error reviewing savings contribution:', error);
        return { error: 'Could not review this deposit.' };
    }
    if (!updated) {
        return { error: 'This savings deposit has already been reviewed.' };
    }

    revalidatePath(`/groups/${values.groupId}`);
    revalidatePath('/dashboard');
    return { success: true };
}

export async function requestSavingsWithdrawal(values: {
    groupId: string;
    planId: string;
    amount: number;
    reason?: string;
}) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please sign in first.' };
    }

    const numericAmount = Number(values.amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
        return { error: 'Withdrawal amount must be greater than zero.' };
    }

    const [{ data: membership }, { data: plan }] = await Promise.all([
        supabase
            .from('group_members')
            .select('user_id')
            .eq('group_id', values.groupId)
            .eq('user_id', currentUser.id)
            .maybeSingle(),
        supabase
            .from('savings_plans')
            .select('id, status, maturity_date, custody_mode, withdrawal_rule')
            .eq('id', values.planId)
            .eq('group_id', values.groupId)
            .maybeSingle(),
    ]);

    if (!membership) {
        return { error: 'Only group members can request savings withdrawals.' };
    }
    if (!plan) {
        return { error: 'Savings plan not found.' };
    }
    if (plan.status === 'completed') {
        return { error: 'This savings plan is already closed.' };
    }

    const todayISO = new Date().toISOString().split('T')[0];
    const isMatured = plan.status === 'matured' || todayISO >= plan.maturity_date;
    if (plan.withdrawal_rule === 'at_maturity_only' && !isMatured) {
        return {
            error: `Withdrawals are locked until the plan maturity date (${plan.maturity_date}).`,
        };
    }

    const balance = await computeMemberSavingsBalance(supabase, plan.id, currentUser.id);
    if (numericAmount > balance.requestableBalance) {
        return {
            error: `Requested amount exceeds your requestable balance (₦${balance.requestableBalance.toLocaleString()}).`,
        };
    }

    const autoApproved =
        plan.withdrawal_rule === 'anytime_own_balance' &&
        plan.custody_mode === 'individual_balances';
    const nowISO = new Date().toISOString();

    const { error } = await supabase.from('savings_withdrawals').insert({
        plan_id: plan.id,
        group_id: values.groupId,
        user_id: currentUser.id,
        amount: numericAmount,
        reason: values.reason?.trim() || null,
        status: autoApproved ? 'approved' : 'pending',
        requested_at: nowISO,
        reviewed_by: autoApproved ? currentUser.id : null,
        reviewed_at: autoApproved ? nowISO : null,
    });

    if (error) {
        console.error('Error requesting savings withdrawal:', error);
        return { error: 'Could not submit withdrawal request.' };
    }

    revalidatePath(`/groups/${values.groupId}`);
    revalidatePath('/dashboard');
    return { success: true, autoApproved };
}

export async function reviewSavingsWithdrawal(values: {
    groupId: string;
    withdrawalId: string;
    decision: 'approved' | 'rejected';
    reviewNote?: string;
}) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please sign in first.' };
    }

    const isAdmin = await isGroupAdmin(supabase, values.groupId, currentUser.id);
    if (!isAdmin) {
        return { error: 'Only a group admin can review withdrawal requests.' };
    }

    const { data: withdrawal } = await supabase
        .from('savings_withdrawals')
        .select('id, plan_id, user_id, amount, status')
        .eq('id', values.withdrawalId)
        .eq('group_id', values.groupId)
        .maybeSingle();

    if (!withdrawal) {
        return { error: 'Withdrawal request not found.' };
    }
    if (withdrawal.status !== 'pending') {
        return { error: 'This withdrawal request has already been reviewed.' };
    }

    if (values.decision === 'approved') {
        const balance = await computeMemberSavingsBalance(
            supabase,
            withdrawal.plan_id,
            withdrawal.user_id
        );
        if (Number(withdrawal.amount) > balance.availableBalance) {
            return {
                error: `Member available savings balance (₦${balance.availableBalance.toLocaleString()}) is insufficient for this payout.`,
            };
        }
    }

    const { data: updated, error } = await supabase
        .from('savings_withdrawals')
        .update({
            status: values.decision,
            reviewed_by: currentUser.id,
            reviewed_at: new Date().toISOString(),
            review_note: values.reviewNote?.trim() || null,
        })
        .eq('id', values.withdrawalId)
        .eq('group_id', values.groupId)
        .eq('status', 'pending')
        .select('id')
        .maybeSingle();

    if (error) {
        console.error('Error reviewing savings withdrawal:', error);
        return { error: 'Could not update withdrawal request.' };
    }
    if (!updated) {
        return { error: 'This withdrawal request has already been reviewed.' };
    }

    revalidatePath(`/groups/${values.groupId}`);
    revalidatePath('/dashboard');
    return { success: true };
}

export async function updateSavingsPlanStatus(values: {
    groupId: string;
    planId: string;
    status: 'active' | 'matured' | 'completed';
}) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please sign in first.' };
    }

    const isAdmin = await isGroupAdmin(supabase, values.groupId, currentUser.id);
    if (!isAdmin) {
        return { error: 'Only a group admin can change the savings plan status.' };
    }

    const { error } = await supabase
        .from('savings_plans')
        .update({
            status: values.status,
            completed_at: values.status === 'completed' ? new Date().toISOString() : null,
        })
        .eq('id', values.planId)
        .eq('group_id', values.groupId);

    if (error) {
        console.error('Error updating savings plan status:', error);
        return { error: 'Could not update savings plan status.' };
    }

    revalidatePath(`/groups/${values.groupId}`);
    revalidatePath('/dashboard');
    return { success: true };
}

    

async function fetchMemberHistoryFlags(
    supabase: ReturnType<typeof createClient>,
    userIds: string[]
) {
    const map = new Map<string, { completedCycles: number; defaultedCycles: number }>();
    if (userIds.length === 0) return map;

    const { data: rpcRecords, error: rpcError } = await supabase.rpc(
        'get_member_contribution_records',
        { target_user_ids: userIds }
    );

    if (!rpcError && Array.isArray(rpcRecords)) {
        rpcRecords.forEach((row: Record<string, unknown>) => {
            const uid = String(row.user_id || '');
            if (!uid) return;
            map.set(uid, {
                completedCycles: Number(row.completed_cycles || 0),
                defaultedCycles: Number(row.defaulted_cycles || 0),
            });
        });
        return map;
    }

    const [{ data: slotsRows }, { data: defaultRows }] = await Promise.all([
        supabase
            .from('rotational_slots')
            .select('user_id, cycle_id, rotational_cycles!inner(status)')
            .in('user_id', userIds)
            .eq('rotational_cycles.status', 'completed'),
        supabase
            .from('rotational_defaults')
            .select('user_id, cycle_id, status')
            .in('user_id', userIds)
            .neq('status', 'resolved'),
    ]);

    const completedCycleSets = new Map<string, Set<string>>();
    (slotsRows as Array<{ user_id: string; cycle_id: string }> | null)?.forEach((r) => {
        if (!completedCycleSets.has(r.user_id)) completedCycleSets.set(r.user_id, new Set());
        completedCycleSets.get(r.user_id)!.add(r.cycle_id);
    });

    const defaultCycleSets = new Map<string, Set<string>>();
    (defaultRows as Array<{ user_id: string; cycle_id: string }> | null)?.forEach((r) => {
        if (!defaultCycleSets.has(r.user_id)) defaultCycleSets.set(r.user_id, new Set());
        defaultCycleSets.get(r.user_id)!.add(r.cycle_id);
    });

    userIds.forEach((uid) => {
        map.set(uid, {
            completedCycles: completedCycleSets.get(uid)?.size || 0,
            defaultedCycles: defaultCycleSets.get(uid)?.size || 0,
        });
    });

    return map;
}

export async function updateEarlySlotPolicy(values: {
    groupId: string;
    earlySlotPolicy: EarlySlotPolicy;
    earlySlotCutoff: number;
}) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please sign in first.' };
    }

    const isAdmin = await isGroupAdmin(supabase, values.groupId, currentUser.id);
    if (!isAdmin) {
        return { error: 'Only a group admin can change early-collection eligibility rules.' };
    }

    const { data: cycle } = await supabase
        .from('rotational_cycles')
        .select('id, status, target_members')
        .eq('group_id', values.groupId)
        .maybeSingle();

    if (!cycle) {
        return { error: 'Rotational cycle not found.' };
    }
    if (cycle.status !== 'draft') {
        return { error: 'Rules are locked once the cycle has been activated.' };
    }

    const { count: confirmedSlotCount } = await supabase
        .from('rotational_slots')
        .select('*', { count: 'exact', head: true })
        .eq('cycle_id', cycle.id)
        .eq('confirmed', true);

    if (confirmedSlotCount && confirmedSlotCount > 0) {
        return {
            error: 'Rules cannot be changed after members have accepted the contribution agreement.',
        };
    }

    const normalizedCutoff =
        values.earlySlotPolicy === 'open_to_all'
            ? 0
            : normalizeEarlySlotCutoff(values.earlySlotCutoff, Number(cycle.target_members || 10));

    const { error } = await supabase
        .from('rotational_cycles')
        .update({
            early_slot_policy: values.earlySlotPolicy,
            early_slot_cutoff: normalizedCutoff,
        })
        .eq('id', cycle.id);

    if (error) {
        console.error('Error updating early slot policy:', error);
        return { error: 'Could not update early collection rules. Ensure the migration columns exist.' };
    }

    revalidatePath(`/groups/${values.groupId}`);
    return { success: true };
}

type RawPayoutAccountRecord = {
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
};

async function fetchRawPayoutAccountsForUser(
    supabase: ReturnType<typeof createClient>,
    userId: string
): Promise<RawPayoutAccountRecord[]> {
    const { data, error } = await supabase
        .from('member_payout_accounts')
        .select(
            'id, user_id, bank_name, account_number_encrypted, account_number, account_name, account_type, verification_status, is_active, created_at, updated_at'
        )
        .eq('user_id', userId)
        .order('is_active', { ascending: false })
        .order('updated_at', { ascending: false });

    if (!error && Array.isArray(data)) {
        return data as RawPayoutAccountRecord[];
    }

    if (error && error.code !== '42703' && error.code !== 'PGRST204') {
        console.warn('Error querying extended payout accounts:', error);
    }

    const { data: legacyData } = await supabase
        .from('member_payout_accounts')
        .select('user_id, bank_name, account_number, account_name, account_type, created_at, updated_at')
        .eq('user_id', userId);

    return ((legacyData as RawPayoutAccountRecord[] | null) || []).map((row) => ({
        ...row,
        verification_status: 'Pending',
        is_active: true,
    }));
}

async function verifyMemberPayoutUpdateAuth(
    supabase: ReturnType<typeof createClient>,
    currentUser: {
        id: string;
        phone_number: string | null;
        phone_hash: string;
    },
    existingAccounts: RawPayoutAccountRecord[],
    values: {
        verificationPhone?: string;
        currentAccountLast4?: string;
        otpCode?: string;
        currentFullAccountNumber?: string;
        purpose?: 'update_payout_account' | 'switch_active_payout_account';
    }
): Promise<{ ok: true } | { ok: false; error: string }> {
    const {
        extractAccountLast4,
        decryptPayoutValue,
        matchesRegisteredPhone,
        verifyOtpCodeHash,
        selectActivePayoutAccount,
    } = await import('@/lib/security/payout-crypto');

    const referenceAccount = selectActivePayoutAccount(existingAccounts) || existingAccounts[0];
    if (!referenceAccount) {
        return { ok: true };
    }

    if (currentUser.phone_number) {
        if (
            !matchesRegisteredPhone(
                values.verificationPhone || '',
                currentUser.phone_number,
                currentUser.phone_hash
            )
        ) {
            return {
                ok: false,
                error:
                    'Please confirm the registered WhatsApp/phone number on your profile before changing bank details.',
            };
        }
    }

    const storedCipher =
        referenceAccount.account_number_encrypted || referenceAccount.account_number || '';
    const submittedLast4 = (values.currentAccountLast4 || '').replace(/\s+/g, '').trim();
    const matchesAnyLast4 = existingAccounts.some(
        (acc) =>
            extractAccountLast4(acc.account_number_encrypted || acc.account_number) === submittedLast4
    );

    if (extractAccountLast4(storedCipher) && !matchesAnyLast4) {
        return {
            ok: false,
            error: 'The last 4 digits do not match any of your currently saved bank accounts.',
        };
    }

    const {
        data: { user: authUser },
    } = await supabase.auth.getUser();
    const hasWebhook = Boolean(process.env.OTP_DELIVERY_WEBHOOK_URL);
    const cleanCurrentFull = (values.currentFullAccountNumber || '').replace(/\s+/g, '').trim();
    const plainExistingFull = decryptPayoutValue(storedCipher).replace(/\s+/g, '').trim();
    const authFullAccountBypassAllowed =
        Boolean(authUser) &&
        !hasWebhook &&
        Boolean(cleanCurrentFull) &&
        cleanCurrentFull === plainExistingFull;

    if (authFullAccountBypassAllowed) {
        return { ok: true };
    }

    const submittedOtp = (values.otpCode || '').replace(/\s+/g, '').trim();
    if (!/^\d{6}$/.test(submittedOtp)) {
        return {
            ok: false,
            error:
                'This action requires a valid 6-digit one-time verification code. Request a verification code first.',
        };
    }

    const nowISO = new Date().toISOString();
    const { data: otpRow, error: otpFetchError } = await supabase
        .from('member_verification_codes')
        .select('id, code_hash, expires_at, attempts, max_attempts, status, consumed_at')
        .eq('user_id', currentUser.id)
        .eq('purpose', 'update_payout_account')
        .eq('status', 'sent')
        .is('consumed_at', null)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

    if (otpFetchError) {
        if (otpFetchError.code === '42P01' || otpFetchError.code === 'PGRST205') {
            return {
                ok: false,
                error:
                    'Verification table member_verification_codes is missing. Run the security SQL migration first.',
            };
        }
        console.error('Error checking OTP code:', otpFetchError);
        return { ok: false, error: 'Could not verify your one-time verification code.' };
    }

    if (!otpRow || !otpRow.code_hash) {
        return {
            ok: false,
            error:
                'No active 6-digit verification code found. Request a verification code and enter the code sent to you.',
        };
    }

    if (new Date(otpRow.expires_at).getTime() < Date.now()) {
        await supabase
            .from('member_verification_codes')
            .update({ status: 'expired', consumed_at: nowISO })
            .eq('id', otpRow.id);
        return {
            ok: false,
            error: 'Your verification code has expired. Please request a new verification code.',
        };
    }

    const currentAttempts = Number(otpRow.attempts || 0);
    const maxAttempts = Number(otpRow.max_attempts || 5);
    if (currentAttempts >= maxAttempts) {
        await supabase
            .from('member_verification_codes')
            .update({ status: 'locked', consumed_at: nowISO })
            .eq('id', otpRow.id);
        return {
            ok: false,
            error: 'Too many invalid verification attempts. Please request a new code.',
        };
    }

    const isValidOtp = verifyOtpCodeHash(
        currentUser.id,
        'update_payout_account',
        submittedOtp,
        otpRow.code_hash
    );

    if (!isValidOtp) {
        const nextAttempts = currentAttempts + 1;
        await supabase
            .from('member_verification_codes')
            .update({
                attempts: nextAttempts,
                ...(nextAttempts >= maxAttempts
                    ? { status: 'locked', consumed_at: nowISO }
                    : {}),
            })
            .eq('id', otpRow.id);
        const remaining = Math.max(0, maxAttempts - nextAttempts);
        return {
            ok: false,
            error:
                remaining > 0
                    ? `Incorrect verification code. ${remaining} attempt(s) remaining.`
                    : 'Incorrect verification code. Maximum attempts reached; please request a new code.',
        };
    }

    const { data: consumedRow, error: consumeErr } = await supabase
        .from('member_verification_codes')
        .update({
            consumed_at: nowISO,
            status: 'verified',
        })
        .eq('id', otpRow.id)
        .is('consumed_at', null)
        .select('id')
        .maybeSingle();

    if (consumeErr || !consumedRow) {
        return {
            ok: false,
            error: 'This verification code has already been used. Please request a new code.',
        };
    }

    return { ok: true };
}

export async function registerPayoutAccount(values: {
    groupId?: string;
    cycleId?: string;
    accountId?: string;
    addNew?: boolean;
    setAsActive?: boolean;
    bankName: string;
    accountNumber: string;
    accountName: string;
    accountType?: string;
    verificationPhone?: string;
    currentAccountLast4?: string;
    otpCode?: string;
    currentFullAccountNumber?: string;
}) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please open your invite link or sign in before registering your payout account.' };
    }

    const {
        encryptPayoutValue,
        maskServerAccountNumber,
    } = await import('@/lib/security/payout-crypto');

    const bankName = values.bankName?.trim();
    const cleanedAccountNumber = (values.accountNumber || '').replace(/\s+/g, '').trim();
    const accountName = values.accountName?.trim();
    const accountType = values.accountType?.trim() || null;

    if (!bankName || bankName.length < 2) {
        return { error: 'Please enter your bank name.' };
    }
    if (!/^\d{8,15}$/.test(cleanedAccountNumber)) {
        return { error: 'Please enter a valid bank account number (e.g. 10-digit NUBAN).' };
    }
    if (!accountName || accountName.length < 2) {
        return { error: 'Please enter the account name.' };
    }

    if (values.groupId) {
        const { data: membership } = await supabase
            .from('group_members')
            .select('user_id')
            .eq('group_id', values.groupId)
            .eq('user_id', currentUser.id)
            .maybeSingle();

        if (!membership) {
            return { error: 'You must be a member of this group to register a payout account here.' };
        }
    }

    const existingAccounts = await fetchRawPayoutAccountsForUser(supabase, currentUser.id);
    const hasExisting = existingAccounts.length > 0;
    const nowISO = new Date().toISOString();

    if (hasExisting) {
        const verified = await verifyMemberPayoutUpdateAuth(
            supabase,
            currentUser,
            existingAccounts,
            values
        );
        if (!verified.ok) {
            return { error: verified.error };
        }
    }

    const encryptedAccountNumber = encryptPayoutValue(cleanedAccountNumber);
    const encryptedAccountName = encryptPayoutValue(accountName);
    const accountLast4 = cleanedAccountNumber.slice(-4);
    const shouldActivate = values.setAsActive !== false;
    const verificationStatus = hasExisting ? 'Verified' : 'Pending';

    if (shouldActivate && hasExisting) {
        await supabase
            .from('member_payout_accounts')
            .update({ is_active: false })
            .eq('user_id', currentUser.id);
    }

    let savedAccountId: string | null = values.accountId || null;
    let saveError: { code?: string; message?: string } | null = null;

    if (values.accountId && !values.addNew) {
        const { data: updatedRow, error: updErr } = await supabase
            .from('member_payout_accounts')
            .update({
                bank_name: bankName,
                account_number: encryptedAccountNumber,
                account_number_encrypted: encryptedAccountNumber,
                account_name: encryptedAccountName,
                account_type: accountType,
                account_last4: accountLast4,
                verification_status: verificationStatus,
                is_active: shouldActivate,
                encryption_version: 1,
                last_verified_at: nowISO,
                updated_at: nowISO,
            })
            .eq('id', values.accountId)
            .eq('user_id', currentUser.id)
            .select('id')
            .maybeSingle();

        saveError = updErr;
        if (updatedRow?.id) savedAccountId = updatedRow.id;
    } else if (values.addNew && hasExisting) {
        const { data: insertedRow, error: insErr } = await supabase
            .from('member_payout_accounts')
            .insert({
                user_id: currentUser.id,
                bank_name: bankName,
                account_number: encryptedAccountNumber,
                account_number_encrypted: encryptedAccountNumber,
                account_name: encryptedAccountName,
                account_type: accountType,
                account_last4: accountLast4,
                verification_status: verificationStatus,
                is_active: shouldActivate,
                encryption_version: 1,
                last_verified_at: nowISO,
                updated_at: nowISO,
            })
            .select('id')
            .maybeSingle();

        saveError = insErr;
        if (insertedRow?.id) savedAccountId = insertedRow.id;
    } else {
        const existingSingle = existingAccounts[0];
        if (existingSingle?.id) {
            const { data: updatedRow, error: updErr } = await supabase
                .from('member_payout_accounts')
                .update({
                    bank_name: bankName,
                    account_number: encryptedAccountNumber,
                    account_number_encrypted: encryptedAccountNumber,
                    account_name: encryptedAccountName,
                    account_type: accountType,
                    account_last4: accountLast4,
                    verification_status: verificationStatus,
                    is_active: shouldActivate,
                    encryption_version: 1,
                    last_verified_at: nowISO,
                    updated_at: nowISO,
                })
                .eq('id', existingSingle.id)
                .eq('user_id', currentUser.id)
                .select('id')
                .maybeSingle();

            saveError = updErr;
            if (updatedRow?.id) savedAccountId = updatedRow.id;
        } else {
            const { data: upsertedRow, error: upsErr } = await supabase
                .from('member_payout_accounts')
                .upsert(
                    {
                        user_id: currentUser.id,
                        bank_name: bankName,
                        account_number: encryptedAccountNumber,
                        account_number_encrypted: encryptedAccountNumber,
                        account_name: encryptedAccountName,
                        account_type: accountType,
                        account_last4: accountLast4,
                        verification_status: verificationStatus,
                        is_active: true,
                        encryption_version: 1,
                        last_verified_at: nowISO,
                        updated_at: nowISO,
                    },
                    { onConflict: 'user_id' }
                )
                .select('id')
                .maybeSingle();

            saveError = upsErr;
            if (upsertedRow?.id) savedAccountId = upsertedRow.id;
        }
    }

    if (saveError && (saveError.code === '42703' || saveError.code === 'PGRST204')) {
        if (values.addNew && hasExisting) {
            return {
                error:
                    'Adding multiple saved payout accounts requires the Section 9 member_payout_accounts migration.',
            };
        }
        const retry = await supabase
            .from('member_payout_accounts')
            .upsert(
                {
                    user_id: currentUser.id,
                    bank_name: bankName,
                    account_number: encryptedAccountNumber,
                    account_name: encryptedAccountName,
                    account_type: accountType,
                    updated_at: nowISO,
                },
                { onConflict: 'user_id' }
            );
        saveError = retry.error;
    }

    if (saveError) {
        if (saveError.code === '23505' && values.addNew) {
            return {
                error:
                    'Multiple saved accounts require dropping the single-user primary key constraint via the Section 9 SQL migration.',
            };
        }
        console.error('Error registering payout account:', saveError);
        return {
            error: 'Could not save your payout account. Ensure the member_payout_accounts table exists.',
        };
    }

    if (values.cycleId && savedAccountId && shouldActivate) {
        const { error: cycleBindErr } = await supabase
            .from('rotational_cycle_payout_accounts')
            .upsert(
                {
                    cycle_id: values.cycleId,
                    user_id: currentUser.id,
                    payout_account_id: savedAccountId,
                    updated_at: nowISO,
                },
                { onConflict: 'cycle_id,user_id' }
            );
        if (cycleBindErr && cycleBindErr.code !== '42P01' && cycleBindErr.code !== 'PGRST205') {
            console.warn('Could not bind active cycle payout account:', cycleBindErr);
        }
    }

    if (values.groupId) {
        revalidatePath(`/groups/${values.groupId}`);
    }
    revalidatePath('/settings');
    return {
        success: true,
        isUpdate: hasExisting,
        maskedAccountNumber: maskServerAccountNumber(cleanedAccountNumber),
        message: hasExisting
            ? values.addNew
                ? 'Your additional payout account has been verified, encrypted, and saved securely.'
                : 'Your payout account has been verified, encrypted, and updated securely.'
            : 'Your payout account has been encrypted and registered successfully. Your bank details remain private until it is your scheduled collection turn.',
    };
}

export async function setActiveCyclePayoutAccount(values: {
    groupId: string;
    cycleId: string;
    accountId: string;
    verificationPhone?: string;
    currentAccountLast4?: string;
    otpCode?: string;
    currentFullAccountNumber?: string;
}) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please sign in first.' };
    }

    const { data: membership } = await supabase
        .from('group_members')
        .select('user_id')
        .eq('group_id', values.groupId)
        .eq('user_id', currentUser.id)
        .maybeSingle();

    if (!membership) {
        return { error: 'You must be a member of this group.' };
    }

    const existingAccounts = await fetchRawPayoutAccountsForUser(supabase, currentUser.id);
    const targetAccount = existingAccounts.find((a) => a.id === values.accountId);
    if (!targetAccount) {
        return { error: 'Selected payout account not found on your profile.' };
    }

    const verified = await verifyMemberPayoutUpdateAuth(
        supabase,
        currentUser,
        existingAccounts,
        values
    );
    if (!verified.ok) {
        return { error: verified.error };
    }

    const nowISO = new Date().toISOString();
    await supabase
        .from('member_payout_accounts')
        .update({ is_active: false })
        .eq('user_id', currentUser.id);

    const { error: activateErr } = await supabase
        .from('member_payout_accounts')
        .update({
            is_active: true,
            verification_status: 'Verified',
            last_verified_at: nowISO,
            updated_at: nowISO,
        })
        .eq('id', values.accountId)
        .eq('user_id', currentUser.id);

    if (activateErr) {
        console.error('Error setting active payout account:', activateErr);
        return { error: 'Could not activate selected payout account.' };
    }

    await supabase.from('rotational_cycle_payout_accounts').upsert(
        {
            cycle_id: values.cycleId,
            user_id: currentUser.id,
            payout_account_id: values.accountId,
            updated_at: nowISO,
        },
        { onConflict: 'cycle_id,user_id' }
    );

    revalidatePath(`/groups/${values.groupId}`);
    return {
        success: true,
        message: 'Active payout account for this cycle has been verified and updated.',
    };
}

export async function requestPayoutChangeOtp(values: {
    groupId?: string;
    verificationPhone?: string;
    currentAccountLast4: string;
}) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please open your invite link or sign in first.' };
    }

    const {
        extractAccountLast4,
        generateSixDigitOtp,
        hashOtpCode,
        matchesRegisteredPhone,
    } = await import('@/lib/security/payout-crypto');

    if (values.groupId) {
        const { data: membership } = await supabase
            .from('group_members')
            .select('user_id')
            .eq('group_id', values.groupId)
            .eq('user_id', currentUser.id)
            .maybeSingle();

        if (!membership) {
            return { error: 'You must be a member of this group to request a verification code.' };
        }
    }

    const existingAccounts = await fetchRawPayoutAccountsForUser(supabase, currentUser.id);

    if (existingAccounts.length === 0) {
        return { error: 'You have not registered a payout account yet.' };
    }

    if (currentUser.phone_number) {
        if (
            !matchesRegisteredPhone(
                values.verificationPhone || '',
                currentUser.phone_number,
                currentUser.phone_hash
            )
        ) {
            return {
                error:
                    'The phone number entered does not match the registered WhatsApp/phone number on your account.',
            };
        }
    }

    const submittedLast4 = (values.currentAccountLast4 || '').replace(/\s+/g, '').trim();
    const matchesAnyLast4 = existingAccounts.some(
        (acc) =>
            extractAccountLast4(acc.account_number_encrypted || acc.account_number) === submittedLast4
    );
    if (!matchesAnyLast4) {
        return {
            error: 'The last 4 digits do not match any of your currently saved bank accounts.',
        };
    }

    const { data: recentCode, error: recentError } = await supabase
        .from('member_verification_codes')
        .select('id, created_at')
        .eq('user_id', currentUser.id)
        .eq('purpose', 'update_payout_account')
        .is('consumed_at', null)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

    if (recentError && (recentError.code === '42P01' || recentError.code === 'PGRST205')) {
        return {
            error:
                'Verification table member_verification_codes is missing. Run the security SQL migration first.',
        };
    }

    if (
        recentCode?.created_at &&
        Date.now() - new Date(recentCode.created_at).getTime() < 45 * 1000
    ) {
        return {
            error: 'A verification request was just created. Please wait 45 seconds before requesting another.',
        };
    }

    const nowISO = new Date().toISOString();
    await supabase
        .from('member_verification_codes')
        .update({ status: 'superseded', consumed_at: nowISO })
        .eq('user_id', currentUser.id)
        .eq('purpose', 'update_payout_account')
        .is('consumed_at', null);

    const webhookUrl = process.env.OTP_DELIVERY_WEBHOOK_URL;
    if (webhookUrl) {
        const otp = generateSixDigitOtp();
        const codeHash = hashOtpCode(currentUser.id, 'update_payout_account', otp);
        const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

        const { error: insertErr } = await supabase.from('member_verification_codes').insert({
            user_id: currentUser.id,
            group_id: values.groupId || null,
            purpose: 'update_payout_account',
            code_hash: codeHash,
            delivery_channel: 'webhook',
            status: 'sent',
            expires_at: expiresAt,
            max_attempts: 5,
        });

        if (insertErr) {
            console.error('Failed to store payout OTP:', insertErr);
            return { error: 'Could not create verification code.' };
        }

        try {
            const webhookRes = await fetch(webhookUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(process.env.OTP_DELIVERY_WEBHOOK_SECRET
                        ? { Authorization: `Bearer ${process.env.OTP_DELIVERY_WEBHOOK_SECRET}` }
                        : {}),
                },
                body: JSON.stringify({
                    to: currentUser.phone_number || values.verificationPhone || null,
                    recipientName: currentUser.display_name,
                    code: otp,
                    purpose: 'update_payout_account',
                    expiresInMinutes: 10,
                }),
            });

            if (!webhookRes.ok) {
                console.error('OTP webhook returned non-OK status:', webhookRes.status);
                return { error: 'Verification delivery service failed. Please try again.' };
            }
        } catch (err) {
            console.error('OTP webhook error:', err);
            return { error: 'Could not reach verification delivery service.' };
        }

        return {
            success: true,
            deliveryMode: 'webhook' as const,
            expiresAt,
            message:
                'A 6-digit verification code has been sent to your registered phone. Enter it below within 10 minutes.',
        };
    }

    // Without an automated SMS/WhatsApp webhook:
    // - In local development, also generate a verifiable code logged on the server terminal for dev testing.
    // - Always log a pending Admin WhatsApp dispatch request so a Group Admin can send the member an out-of-band WhatsApp OTP.
    const isDev = process.env.NODE_ENV === 'development';
    if (isDev) {
        const devOtp = generateSixDigitOtp();
        const devHash = hashOtpCode(currentUser.id, 'update_payout_account', devOtp);
        const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

        const { error: devInsertErr } = await supabase.from('member_verification_codes').insert({
            user_id: currentUser.id,
            group_id: values.groupId || null,
            purpose: 'update_payout_account',
            code_hash: devHash,
            delivery_channel: 'whatsapp_admin',
            status: 'sent',
            expires_at: expiresAt,
            max_attempts: 5,
        });

        if (devInsertErr) {
            console.error('Failed to store dev payout OTP:', devInsertErr);
            return { error: 'Could not create verification request.' };
        }

        console.info(
            `[SabiSpend DEV ONLY] Payout account update OTP for ${currentUser.display_name || currentUser.id}: ${devOtp} (expires in 10m)`
        );

        if (values.groupId) {
            revalidatePath(`/groups/${values.groupId}`);
        }

        return {
            success: true,
            deliveryMode: 'dev_or_admin' as const,
            expiresAt,
            message:
                'Verification code generated. Check your Group Admin WhatsApp dispatch or server dev console, and enter the 6-digit code within 10 minutes.',
        };
    }

    const pendingExpiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    const { error: pendingErr } = await supabase.from('member_verification_codes').insert({
        user_id: currentUser.id,
        group_id: values.groupId || null,
        purpose: 'update_payout_account',
        code_hash: null,
        delivery_channel: 'whatsapp_admin',
        status: 'pending_admin_dispatch',
        expires_at: pendingExpiresAt,
        max_attempts: 5,
    });

    if (pendingErr) {
        console.error('Failed to create admin dispatch OTP request:', pendingErr);
        return { error: 'Could not submit verification code request.' };
    }

    if (values.groupId) {
        revalidatePath(`/groups/${values.groupId}`);
    }

    return {
        success: true,
        deliveryMode: 'admin_whatsapp' as const,
        expiresAt: pendingExpiresAt,
        message:
            'Verification request logged. Ask your Group Admin to send your 6-digit one-time code to your registered WhatsApp number.',
    };
}

export async function dispatchMemberPayoutOtp(values: {
    groupId: string;
    targetUserId: string;
}) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please sign in first.' };
    }

    const isAdmin = await isGroupAdmin(supabase, values.groupId, currentUser.id);
    if (!isAdmin) {
        return { error: 'Only a group admin can dispatch member payout verification codes.' };
    }

    if (values.targetUserId === currentUser.id) {
        return {
            error:
                'For security, an admin cannot self-issue their own WhatsApp OTP. Use the configured SMS/WhatsApp webhook or Supabase Auth verification.',
        };
    }

    const [{ data: membership }, { data: targetUser }, { data: group }] = await Promise.all([
        supabase
            .from('group_members')
            .select('user_id')
            .eq('group_id', values.groupId)
            .eq('user_id', values.targetUserId)
            .maybeSingle(),
        supabase
            .from('users')
            .select('id, display_name, phone_number')
            .eq('id', values.targetUserId)
            .maybeSingle(),
        supabase
            .from('groups')
            .select('name')
            .eq('id', values.groupId)
            .maybeSingle(),
    ]);

    if (!membership || !targetUser) {
        return { error: 'Member not found in this group.' };
    }

    const { generateSixDigitOtp, hashOtpCode } = await import('@/lib/security/payout-crypto');
    const { buildWhatsAppUrl } = await import('@/lib/phone');

    const otp = generateSixDigitOtp();
    const codeHash = hashOtpCode(values.targetUserId, 'update_payout_account', otp);
    const nowISO = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    await supabase
        .from('member_verification_codes')
        .update({ status: 'superseded', consumed_at: nowISO })
        .eq('user_id', values.targetUserId)
        .eq('purpose', 'update_payout_account')
        .is('consumed_at', null);

    const { error: insertErr } = await supabase.from('member_verification_codes').insert({
        user_id: values.targetUserId,
        group_id: values.groupId,
        purpose: 'update_payout_account',
        code_hash: codeHash,
        delivery_channel: 'whatsapp_admin',
        status: 'sent',
        issued_by_user_id: currentUser.id,
        expires_at: expiresAt,
        max_attempts: 5,
    });

    if (insertErr) {
        console.error('Error dispatching member payout OTP:', insertErr);
        return {
            error:
                'Could not issue verification code. Ensure the member_verification_codes migration has been applied.',
        };
    }

    const memberName = targetUser.display_name || 'Member';
    const groupName = group?.name || 'SabiSpend';
    const msg = `Hi ${memberName}, your SabiSpend one-time verification code to update your payout bank account in "${groupName}" is: ${otp}. It expires in 10 minutes and works once. Do not share this code in public group chats.`;
    const whatsappUrl = buildWhatsAppUrl(targetUser.phone_number, msg);

    revalidatePath(`/groups/${values.groupId}`);
    return {
        success: true,
        whatsappUrl,
        memberName,
        hasPhone: Boolean(targetUser.phone_number),
        expiresAt,
    };
}

export async function revealOwnPayoutAccount(values: {
    groupId?: string;
    accountId?: string;
}) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please open your invite link or sign in first.' };
    }

    if (values.groupId) {
        const { data: membership } = await supabase
            .from('group_members')
            .select('user_id')
            .eq('group_id', values.groupId)
            .eq('user_id', currentUser.id)
            .maybeSingle();

        if (!membership) {
            return { error: 'You must be a member of this group to view your saved payout account.' };
        }
    }

    const accounts = await fetchRawPayoutAccountsForUser(supabase, currentUser.id);
    const {
        decryptPayoutValue,
        selectActivePayoutAccount,
        normalizePayoutVerificationStatus,
    } = await import('@/lib/security/payout-crypto');

    const account = values.accountId
        ? accounts.find((a) => a.id === values.accountId) || null
        : selectActivePayoutAccount(accounts);

    if (!account) {
        return { error: 'You have not registered a payout account yet.' };
    }

    const cipher = account.account_number_encrypted || account.account_number || '';
    const decryptedNumber = decryptPayoutValue(cipher);
    const decryptedName = decryptPayoutValue(account.account_name);

    return {
        success: true,
        account: {
            id: account.id,
            user_id: account.user_id,
            bank_name: account.bank_name,
            account_number: decryptedNumber,
            account_name: decryptedName,
            account_type: account.account_type,
            verification_status: normalizePayoutVerificationStatus(account.verification_status),
            is_active: account.is_active !== false,
            updated_at: account.updated_at,
        },
    };
}

export async function accessActiveRoundPayoutAccount(values: {
    groupId: string;
    roundId: string;
}) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please open your invite link or sign in first.' };
    }

    const [{ data: membership }, isAdmin] = await Promise.all([
        supabase
            .from('group_members')
            .select('user_id')
            .eq('group_id', values.groupId)
            .eq('user_id', currentUser.id)
            .maybeSingle(),
        isGroupAdmin(supabase, values.groupId, currentUser.id),
    ]);

    if (!membership && !isAdmin) {
        return { error: 'Only members of this group can access active payout details.' };
    }

    const [{ data: cycle }, { data: round }] = await Promise.all([
        supabase
            .from('rotational_cycles')
            .select('id, status, current_round')
            .eq('group_id', values.groupId)
            .maybeSingle(),
        supabase
            .from('rotational_rounds')
            .select('id, cycle_id, group_id, round_number, recipient_user_id, payout_status')
            .eq('id', values.roundId)
            .eq('group_id', values.groupId)
            .maybeSingle(),
    ]);

    if (!cycle || !round) {
        return { error: 'Collection round not found.' };
    }
    if (cycle.status !== 'active') {
        return { error: 'Payout accounts stay hidden until the cycle is active.' };
    }
    if (round.payout_status === 'paid_out') {
        return {
            error: 'This round has already been paid out and recipient bank details are now hidden again.',
        };
    }
    if (Number(round.round_number) !== Number(cycle.current_round)) {
        return {
            error: `Bank details for Round #${round.round_number} stay hidden until Round #${cycle.current_round} is completed and this round becomes active.`,
        };
    }

    const [recipientAccounts, { data: cycleBinding }] = await Promise.all([
        fetchRawPayoutAccountsForUser(supabase, round.recipient_user_id),
        supabase
            .from('rotational_cycle_payout_accounts')
            .select('payout_account_id')
            .eq('cycle_id', round.cycle_id)
            .eq('user_id', round.recipient_user_id)
            .maybeSingle(),
    ]);

    const {
        decryptPayoutValue,
        selectActivePayoutAccount,
        normalizePayoutVerificationStatus,
    } = await import('@/lib/security/payout-crypto');

    const account = selectActivePayoutAccount(
        recipientAccounts,
        cycleBinding?.payout_account_id || null
    );

    if (!account) {
        return { error: 'The active collector has not registered a payout account yet.' };
    }

    const cipher = account.account_number_encrypted || account.account_number || '';
    const decryptedAccount = {
        id: account.id,
        user_id: account.user_id,
        bank_name: account.bank_name,
        account_number: decryptPayoutValue(cipher),
        account_name: decryptPayoutValue(account.account_name),
        account_type: account.account_type,
        verification_status: normalizePayoutVerificationStatus(account.verification_status),
        is_active: account.is_active !== false,
        updated_at: account.updated_at,
    };

    const accessorRole =
        round.recipient_user_id === currentUser.id
            ? 'owner'
            : isAdmin
              ? 'admin'
              : 'member';

    const accessedAt = new Date().toISOString();

    if (round.recipient_user_id !== currentUser.id) {
        const [{ error: logError }, { error: accessLogErr }] = await Promise.all([
            supabase.from('payout_account_access_logs').insert({
                cycle_id: round.cycle_id,
                round_id: round.id,
                round_number: round.round_number,
                group_id: values.groupId,
                account_owner_user_id: round.recipient_user_id,
                accessed_by_user_id: currentUser.id,
                accessor_role: accessorRole,
                accessed_at: accessedAt,
            }),
            account.id
                ? supabase.from('payout_access_logs').insert({
                      payout_account_id: account.id,
                      accessed_by: currentUser.id,
                      cycle_id: round.cycle_id,
                      round_id: round.id,
                      accessed_at: accessedAt,
                      access_reason: 'Payout processing',
                  })
                : Promise.resolve({ error: null }),
        ]);

        if (logError) {
            console.warn('Could not insert payout_account_access_logs row:', logError);
        }
        if (accessLogErr && accessLogErr.code !== '42P01' && accessLogErr.code !== 'PGRST205') {
            console.warn('Could not insert payout_access_logs row:', accessLogErr);
        }
    }

    revalidatePath(`/groups/${values.groupId}`);
    return { success: true, account: decryptedAccount };
}

export async function grantContributionGraceExtension(values: {
    groupId: string;
    contributionId: string;
    extraDays: number;
    reason?: string;
}) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please sign in first.' };
    }

    const isAdmin = await isGroupAdmin(supabase, values.groupId, currentUser.id);
    if (!isAdmin) {
        return { error: 'Only a group admin can grant a payment extension.' };
    }

    const extraDays = Math.max(1, Math.min(30, Math.round(Number(values.extraDays || 3))));

    const { data: contrib } = await supabase
        .from('rotational_contributions')
        .select('id, round_id, cycle_id, group_id, user_id')
        .eq('id', values.contributionId)
        .eq('group_id', values.groupId)
        .maybeSingle();

    if (!contrib) {
        return { error: 'Contribution record not found.' };
    }

    const { data: round } = await supabase
        .from('rotational_rounds')
        .select('round_number, contribution_deadline, due_date')
        .eq('id', contrib.round_id)
        .maybeSingle();

    const baseDateStr = (round?.contribution_deadline || round?.due_date || new Date().toISOString().split('T')[0]).split('T')[0];
    const todayStr = new Date().toISOString().split('T')[0];
    const anchorStr = todayStr > baseDateStr ? todayStr : baseDateStr;
    const extendedDate = new Date(`${anchorStr}T00:00:00Z`);
    extendedDate.setUTCDate(extendedDate.getUTCDate() + extraDays);
    const extendedISO = extendedDate.toISOString().split('T')[0];

    // Store extended deadline on contribution if column exists, and sync any open default grace_deadline
    const { error: contribErr } = await supabase
        .from('rotational_contributions')
        .update({ extended_deadline: extendedISO })
        .eq('id', contrib.id);

    if (contribErr && contribErr.code !== '42703' && contribErr.code !== 'PGRST204') {
        console.error('Error extending contribution deadline:', contribErr);
    }

    await supabase
        .from('rotational_defaults')
        .update({
            grace_deadline: extendedISO,
            notes: values.reason?.trim()
                ? `Extension granted until ${extendedISO}: ${values.reason.trim()}`
                : `Admin granted ${extraDays}-day extension until ${extendedISO}.`,
        })
        .eq('contribution_id', contrib.id)
        .neq('status', 'resolved');

    const { data: extDef } = await supabase
        .from('rotational_defaults')
        .select('id, amount_owed')
        .eq('contribution_id', contrib.id)
        .neq('status', 'resolved')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

    if (extDef?.id) {
        await recordDefaultResolutionAudit(supabase, {
            defaultId: extDef.id,
            cycleId: contrib.cycle_id,
            roundId: contrib.round_id,
            userId: contrib.user_id,
            resolutionType: 'Extension',
            amountResolved: 0,
            approvedBy: currentUser.id,
            notes: `Extended ${extraDays} day(s) until ${extendedISO}${values.reason?.trim() ? ` — ${values.reason.trim()}` : ''}`,
        });
    }

    await supabase.from('rotational_order_history').insert({
        cycle_id: contrib.cycle_id,
        group_id: values.groupId,
        changed_by: currentUser.id,
        reason: `[EXTENSION GRANTED] Round #${round?.round_number ?? ''} extended by ${extraDays} day(s) to ${extendedISO}${values.reason?.trim() ? ` — ${values.reason.trim()}` : ''}`,
        previous_order: [],
        new_order: [],
    });

    revalidatePath(`/groups/${values.groupId}`);
    revalidatePath('/dashboard');
    return { success: true, extendedDeadline: extendedISO };
}

export async function leaveGroupSafely(groupId: string) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please sign in first.' };
    }

    const [{ data: cycles }, { data: openDefaults }] = await Promise.all([
        supabase
            .from('rotational_cycles')
            .select('id, status')
            .eq('group_id', groupId)
            .in('status', ['active', 'completed']),
        supabase
            .from('rotational_defaults')
            .select('id, amount_owed, status')
            .eq('group_id', groupId)
            .eq('user_id', currentUser.id)
            .neq('status', 'resolved'),
    ]);

    const cycleIds = (cycles || []).map((c) => c.id);
    if (cycleIds.length > 0) {
        const [{ data: mySlots }, { data: myContribs }] = await Promise.all([
            supabase
                .from('rotational_slots')
                .select('has_collected')
                .in('cycle_id', cycleIds)
                .eq('user_id', currentUser.id),
            supabase
                .from('rotational_contributions')
                .select('amount_due, amount_paid')
                .in('cycle_id', cycleIds)
                .eq('user_id', currentUser.id),
        ]);

        const unpaidTotal = (myContribs || []).reduce(
            (sum, c) => sum + Math.max(0, Number(c.amount_due || 0) - Number(c.amount_paid || 0)),
            0
        );
        const hasCollectedAny = (mySlots || []).some((s) => s.has_collected);

        if (unpaidTotal > 0.01 || (openDefaults && openDefaults.length > 0)) {
            return {
                error: hasCollectedAny
                    ? `Cannot leave group: you have already collected a payout and still hold ₦${unpaidTotal.toLocaleString()} in unresolved obligations. Your financial records remain preserved for authorized group administrators.`
                    : `Cannot leave group while ₦${unpaidTotal.toLocaleString()} in scheduled obligations or defaults remain unresolved.`,
            };
        }
    } else if (openDefaults && openDefaults.length > 0) {
        return {
            error: 'Cannot leave group while an unresolved default record exists. Your financial records remain preserved for authorized group administrators.',
        };
    }

    const { error } = await supabase
        .from('group_members')
        .delete()
        .match({ group_id: groupId, user_id: currentUser.id });

    if (error) {
        return { error: error.message };
    }

    revalidatePath('/dashboard');
    revalidatePath('/settings');
    return { success: true };
}

export async function checkAccountDeletionBlocked() {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { blocked: false };
    }

    const [{ data: openDefaults }, { data: nonDraftContribs }] = await Promise.all([
        supabase
            .from('rotational_defaults')
            .select('amount_owed, status')
            .eq('user_id', currentUser.id)
            .neq('status', 'resolved'),
        supabase
            .from('rotational_contributions')
            .select('amount_due, amount_paid, rotational_cycles!inner(status)')
            .eq('user_id', currentUser.id)
            .in('rotational_cycles.status', ['active', 'completed']),
    ]);

    const unpaidTotal = (nonDraftContribs || []).reduce(
        (sum, c) => sum + Math.max(0, Number(c.amount_due || 0) - Number(c.amount_paid || 0)),
        0
    );
    const unresolvedDefaultCount = (openDefaults || []).length;

    if (unpaidTotal > 0.01 || unresolvedDefaultCount > 0) {
        return {
            blocked: true,
            error: `Account cannot be deleted or closed while ₦${unpaidTotal.toLocaleString()} in rotational obligations (${unresolvedDefaultCount} unresolved default(s)) remain active. Financial records stay preserved for authorized group administrators.`,
        };
    }

    return { blocked: false };
}

export async function requestMemberSponsor(values: {
    groupId: string;
    slotId: string;
    sponsorUserId: string;
}) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please sign in first.' };
    }

    const isAdmin = await isGroupAdmin(supabase, values.groupId, currentUser.id);
    if (!isAdmin) {
        return { error: 'Only a group admin can request a member sponsor.' };
    }

    const [{ data: slot }, { data: sponsorMembership }] = await Promise.all([
        supabase
            .from('rotational_slots')
            .select('id, group_id, user_id')
            .eq('id', values.slotId)
            .eq('group_id', values.groupId)
            .maybeSingle(),
        supabase
            .from('group_members')
            .select('user_id')
            .eq('group_id', values.groupId)
            .eq('user_id', values.sponsorUserId)
            .maybeSingle(),
    ]);

    if (!slot) {
        return { error: 'Collection slot not found.' };
    }
    if (!sponsorMembership) {
        return { error: 'Selected sponsor must already be a member of this group.' };
    }
    if (slot.user_id === values.sponsorUserId) {
        return { error: 'A member cannot sponsor themselves.' };
    }

    const { error } = await supabase
        .from('rotational_slots')
        .update({
            sponsor_user_id: values.sponsorUserId,
            sponsor_status: 'requested',
            sponsor_confirmed_at: null,
        })
        .eq('id', slot.id);

    if (error) {
        console.error('Error requesting member sponsor:', error);
        return {
            error: 'Could not request sponsor. Ensure sponsor columns exist on rotational_slots.',
        };
    }

    revalidatePath(`/groups/${values.groupId}`);
    return { success: true };
}

export async function respondToMemberSponsor(values: {
    groupId: string;
    slotId: string;
    decision: 'confirm' | 'decline' | 'remove';
    acceptedStatement?: boolean;
}) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please sign in first.' };
    }

    const [{ data: slot }, isAdmin] = await Promise.all([
        supabase
            .from('rotational_slots')
            .select('id, group_id, user_id, sponsor_user_id, sponsor_status')
            .eq('id', values.slotId)
            .eq('group_id', values.groupId)
            .maybeSingle(),
        isGroupAdmin(supabase, values.groupId, currentUser.id),
    ]);

    if (!slot) {
        return { error: 'Collection slot not found.' };
    }

    if (values.decision === 'remove') {
        if (!isAdmin) {
            return { error: 'Only a group admin can clear a sponsor record.' };
        }
        const { error } = await supabase
            .from('rotational_slots')
            .update({
                sponsor_user_id: null,
                sponsor_status: 'none',
                sponsor_confirmed_at: null,
            })
            .eq('id', slot.id);

        if (error) {
            return { error: 'Could not remove sponsor.' };
        }
        revalidatePath(`/groups/${values.groupId}`);
        return { success: true };
    }

    if (slot.sponsor_user_id !== currentUser.id) {
        return { error: 'Only the invited sponsor can confirm or decline this sponsorship request.' };
    }

    if (values.decision === 'confirm' && !values.acceptedStatement) {
        return {
            error: 'Please confirm that you know this member and support their participation in this contribution cycle.',
        };
    }

    const nowISO = new Date().toISOString();
    const { error } = await supabase
        .from('rotational_slots')
        .update({
            sponsor_status: values.decision === 'confirm' ? 'confirmed' : 'declined',
            sponsor_confirmed_at: values.decision === 'confirm' ? nowISO : null,
        })
        .eq('id', slot.id);

    if (error) {
        console.error('Error responding to member sponsor request:', error);
        return { error: 'Could not record your sponsor response.' };
    }

    revalidatePath(`/groups/${values.groupId}`);
    return { success: true };
}
