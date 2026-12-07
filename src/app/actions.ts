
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
    groupKind?: 'shared_expense' | 'rotational';
    contributionAmount?: number;
    frequency?: RotationalFrequency;
    customIntervalDays?: number;
    startDate?: string;
    targetMembers?: number;
    deadlineDay?: number;
    payoutDay?: number;
    payoutOffsetDays?: number;
    requireFullCollection?: boolean;
    commitmentDepositAmount?: number;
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
    if (groupKind === 'rotational' && (!values.contributionAmount || values.contributionAmount <= 0)) {
        return { error: 'Please specify a valid contribution amount for this rotational group.' };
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
        const { error: cycleError } = await supabase.from('rotational_cycles').insert({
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
            require_full_collection: values.requireFullCollection ?? true,
            commitment_deposit_amount: Math.max(0, Number(values.commitmentDepositAmount || 0)),
            status: 'draft',
            current_round: 1,
            created_by: user.id,
        });

        if (cycleError) {
            console.error('Error creating rotational cycle:', cycleError);
            await supabase.from('group_members').delete().eq('group_id', newGroup.id);
            await supabase.from('invites').delete().eq('group_id', newGroup.id);
            await supabase.from('groups').delete().eq('id', newGroup.id);
            return { error: 'Could not configure rotational cycle. Ensure rotational tables exist.' };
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
        return { error: `Amount exceeds remaining balance (â‚¦${remaining.toLocaleString()}).` };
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
            error: `Cannot pay more than remaining collected group funds (â‚¦${remainingGroupFunds.toLocaleString()}).`,
        };
    }

    if (values.amount > remainingBillBalance + 0.01) {
        return {
            error: `Payment exceeds remaining bill balance (â‚¦${remainingBillBalance.toLocaleString()}).`,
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
            .select('id, status, commitment_deposit_amount')
            .eq('group_id', groupId)
            .single(),
        supabase
            .from('group_members')
            .select('user_id')
            .eq('group_id', groupId),
        supabase
            .from('rotational_slots')
            .select('user_id, deposit_paid, deposit_applied, deposit_refunded, deposit_status, deposit_reference, guarantor_name, guarantor_contact, guarantor_status, guarantor_terms_accepted, guarantor_confirmed_at, guarantor_token')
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

    const existingByUser = new Map((existingSlots || []).map((s) => [s.user_id, s]));
    const expectedDeposit = Math.max(0, Number(cycle.commitment_deposit_amount || 0));

    await supabase.from('rotational_slots').delete().eq('cycle_id', cycle.id);

    const slotsToInsert = uniqueOrder.map((userId, index) => {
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

    const { error: slotsError } = await supabase.from('rotational_slots').insert(slotsToInsert);
    if (slotsError) {
        console.error('Error saving rotational slots:', slotsError);
        return { error: 'Could not save the collection order.' };
    }

    revalidatePath(`/groups/${groupId}`);
    return { success: true };
}

export async function confirmRotationalSlot(
    groupId: string,
    acceptedPostPayoutObligation = true
) {
    const supabase = createClient();
    const currentUser = await getCurrentUser();
    if (!currentUser) {
        return { error: 'Please sign in or join the group first.' };
    }

    if (!acceptedPostPayoutObligation) {
        return {
            error: 'Please accept the contribution obligation agreement (including continuing contributions after payout) before confirming.',
        };
    }

    const { data: cycle } = await supabase
        .from('rotational_cycles')
        .select('id, status')
        .eq('group_id', groupId)
        .single();

    if (!cycle) {
        return { error: 'Rotational cycle not found.' };
    }

    const { data: slot } = await supabase
        .from('rotational_slots')
        .select('id, confirmed')
        .eq('cycle_id', cycle.id)
        .eq('user_id', currentUser.id)
        .maybeSingle();

    if (!slot) {
        return { error: 'The admin must save the collection order before you can confirm your position.' };
    }

    const { error } = await supabase
        .from('rotational_slots')
        .update({
            confirmed: true,
            confirmed_at: new Date().toISOString(),
        })
        .eq('id', slot.id);

    if (error) {
        console.error('Error confirming rotational slot:', error);
        return { error: 'Could not confirm your position.' };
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
            .select('id, contribution_amount, commitment_deposit_amount, frequency, custom_interval_days, start_date, target_members, deadline_day, payout_day, payout_offset_days, status')
            .eq('group_id', groupId)
            .single(),
        supabase
            .from('group_members')
            .select('user_id')
            .eq('group_id', groupId),
        supabase
            .from('rotational_slots')
            .select('id, user_id, slot_order, confirmed, deposit_paid, deposit_status')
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
                error: `${missingDepositCount} member(s) still need their â‚¦${requiredDeposit.toLocaleString()} commitment deposit verified as held before activation.`,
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
            .select('id, status')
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

    // Do not allow moving members who have already collected their turn
    for (let i = 0; i < currentSlots.length; i++) {
        const oldSlot = currentSlots[i];
        if (oldSlot.has_collected && values.orderedUserIds[i] !== oldSlot.user_id) {
            return { error: `Round ${oldSlot.slot_order} has already been collected and cannot be reassigned.` };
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
        return { error: `Claimed amount exceeds your remaining balance (â‚¦${remaining.toLocaleString()}).` };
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
            error: `Claim amount (â‚¦${Number(claim.amount).toLocaleString()}) exceeds remaining balance (â‚¦${remainingBefore.toLocaleString()}).`,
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

    const [{ data: round }, { data: confirmedBefore }, isAdmin] = await Promise.all([
        supabase
            .from('rotational_rounds')
            .select('recipient_user_id, payout_status')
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
        return { error: `Amount exceeds remaining balance (â‚¦${remaining.toLocaleString()}).` };
    }

    const nowISO = new Date().toISOString();
    const method = values.paymentMethod || 'bank_transfer';
    const ref = values.reference?.trim() || null;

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
        reference: ref,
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
            ref,
            nowISO
        );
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
        .select('id, total_rounds, require_full_collection')
        .eq('id', round.cycle_id)
        .single();

    const requireFullCollection = cycleConfig?.require_full_collection ?? true;
    const totalCollected = (roundContribs || []).reduce((sum, c) => sum + Number(c.amount_paid || 0), 0);
    if (requireFullCollection && totalCollected < Number(round.expected_total) - 0.01) {
        return {
            error: `All contributions must be collected before payout (â‚¦${totalCollected.toLocaleString()} / â‚¦${Number(round.expected_total).toLocaleString()}).`,
        };
    }
    if (!requireFullCollection && totalCollected <= 0.01) {
        return { error: 'At least one confirmed contribution is required before recording a payout.' };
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
            error: `Amount paid (â‚¦${amountPaid.toLocaleString()}) cannot exceed the authorized round pool (â‚¦${Number(round.expected_total).toLocaleString()}).`,
        };
    }
    if (amountPaid > totalCollected + 0.01) {
        return {
            error: `Amount paid (â‚¦${amountPaid.toLocaleString()}) cannot exceed the collected amount (â‚¦${totalCollected.toLocaleString()}).`,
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

    await supabase
        .from('rotational_slots')
        .update({ has_collected: true, collected_at: paidOutAtISO })
        .eq('cycle_id', round.cycle_id)
        .eq('user_id', round.recipient_user_id);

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
            error: `Cannot close cycle: â‚¦${unpaidSum.toLocaleString()} across ${unpaidObligations.length} contribution obligation(s) remains unpaid.`,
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
            error: `Return held commitment deposits (â‚¦${unreturnedDeposits.toLocaleString()} remaining) before closing the cycle.`,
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
            .select('id, status')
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

    const [{ data: slots }, { data: rounds }, { data: outgoingContribs }] = await Promise.all([
        supabase
            .from('rotational_slots')
            .select('id, user_id, slot_order, has_collected')
            .eq('cycle_id', cycle.id)
            .order('slot_order', { ascending: true }),
        supabase
            .from('rotational_rounds')
            .select('id, round_number, recipient_user_id, payout_status')
            .eq('cycle_id', cycle.id),
        supabase
            .from('rotational_contributions')
            .select('id, round_id, amount_due, amount_paid, status')
            .eq('cycle_id', cycle.id)
            .eq('user_id', values.outgoingUserId),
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
    const totalRemainingObligation = (outgoingContribs || []).reduce(
        (sum, c) => sum + Math.max(0, Number(c.amount_due || 0) - Number(c.amount_paid || 0)),
        0
    );

    if (outgoingSlot.has_collected && totalRemainingObligation > 0 && !values.acceptPostPayoutTransfer) {
        return {
            error: `Outgoing member already collected their payout and still has â‚¦${totalRemainingObligation.toLocaleString()} in unpaid obligations. Acknowledge post-payout obligation assumption first.`,
        };
    }

    const openUnpaidContribIds = (outgoingContribs || [])
        .filter((c) => {
            const r = roundMap.get(c.round_id);
            const paid = Number(c.amount_paid || 0);
            return r && r.payout_status !== 'paid_out' && paid <= 0.01;
        })
        .map((c) => c.id);

    const nowISO = new Date().toISOString();

    // Preserve already-collected payouts/slots & all paid historical records;
    // only reassign uncollected payout slot + open unpaid contribution obligations.
    if (!outgoingSlot.has_collected) {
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
    }));

    await supabase.from('rotational_order_history').insert({
        cycle_id: cycle.id,
        group_id: values.groupId,
        changed_by: currentUser.id,
        reason: `Member replacement (slot #${outgoingSlot.slot_order}${
            outgoingSlot.has_collected ? ' [already collected]' : ''
        }; â‚¦${totalRemainingObligation.toLocaleString()} remaining obligations): ${values.agreementNote.trim()}`,
        previous_order: previousOrder,
        new_order: newOrder,
    });

    revalidatePath(`/groups/${values.groupId}`);
    revalidatePath('/dashboard');
    return { success: true };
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

    await supabase
        .from('rotational_slots')
        .update({
            deposit_applied: nextApplied,
            deposit_status: remainingAfter <= 0.01 ? 'applied_to_default' : 'partially_applied',
        })
        .eq('id', slot.id);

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
                    error: `Cannot return deposit while this member still owes â‚¦${memberOwed.toLocaleString()} in scheduled contributions.`,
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

    
