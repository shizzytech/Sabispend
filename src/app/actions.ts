'use server';

import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import crypto from 'crypto';
import { cookies } from 'next/headers';
import { getCurrentParticipant, requireUser } from '@/lib/auth/require-user';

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

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
        return { error: 'You must be logged in to create a group.' };
    }

    // 1. Get creator's participant ID from their user ID
    const { data: participant, error: participantError } = await supabase
        .from('participants')
        .select('id')
        .eq('user_id', user.id)
        .single();
    
    if (participantError || !participant) {
        return { error: "Could not find your participant profile. Please visit the dashboard first to create one." };
    }

    // 2. Create the group
    const inviteCode = Math.random().toString(36).substring(2, 8).toUpperCase();
    const { data: newGroup, error: groupError } = await supabase
        .from('groups')
        .insert({
            name: values.name,
            icon_url: values.iconUrl,
            created_by: user.id,
            invite_code: inviteCode,
        })
        .select('id')
        .single();

    if (groupError || !newGroup) {
        console.error('Error creating group:', groupError);
        return { error: 'Could not create the group.' };
    }

    // 3. Add creator as the first member
    const { error: memberError } = await supabase.from('group_members').insert({
        group_id: newGroup.id,
        participant_id: participant.id,
        role: 'owner',
        status: 'joined',
    });
    
    if (memberError) {
        console.error('Error adding owner to group:', memberError);
        // Attempt to roll back group creation if member insert fails
        await supabase.from('groups').delete().eq('id', newGroup.id);
        return { error: 'Could not add you as a member to the new group.' };
    }

    revalidatePath('/dashboard');
    return { groupId: newGroup.id };
}

export async function inviteMember(formData: FormData) {
    const supabase = createClient();
    const inviter = await getCurrentParticipant();

    const phone = formData.get('phone') as string;
    const name = formData.get('name') as string;
    const groupId = formData.get('groupId') as string;
    const role = (formData.get('role') as 'member' | 'owner') || 'member';
    const expiry = formData.get('expiry') as string | null; // e.g., "24" (hours), "168" (hours), "never"

    if (!phone || !name || !groupId || !inviter) {
        return { error: 'Missing required information to send invite. Please provide a name and phone number.' };
    }

    // 1. Find or create participant
    const phoneHash = crypto.createHash('sha256').update(phone).digest('hex');
    let { data: participant } = await supabase
        .from('participants')
        .select('id, display_name')
        .eq('phone_hash', phoneHash)
        .maybeSingle();

    if (!participant) {
        // Participant doesn't exist, create them with the provided name
        const { data: newParticipant, error: newParticipantError } = await supabase
            .from('participants')
            .insert({ phone_hash: phoneHash, display_name: name })
            .select('id, display_name')
            .single();

        if (newParticipantError || !newParticipant) {
            console.error("Error creating new participant for invite:", newParticipantError);
            return { error: "Couldn't create a profile for that phone number." };
        }
        participant = newParticipant;
    }
    
    if (!participant) {
      return { error: "Could not find or create a profile for that phone number." };
    }

    // 2. Check if member already exists (pending or joined)
    const { data: existingMember } = await supabase
        .from('group_members')
        .select('status')
        .eq('group_id', groupId)
        .eq('participant_id', participant.id)
        .maybeSingle();

    if (existingMember) {
        if (existingMember.status === 'joined') {
            return { error: `${participant.display_name || 'This user'} is already in the group.` };
        }
        return { error: 'An invitation has already been sent to this user.' };
    }

    // 3. Create a pending invitation
    const inviteToken = crypto.randomBytes(16).toString('hex');
    const expires = new Date();
    let expiresISO: string | null = new Date(expires.setDate(expires.getDate() + 7)).toISOString(); // Default 7 days

    if (expiry === 'never') {
        expiresISO = null;
    } else if (expiry) {
        expires.setHours(expires.getHours() + parseInt(expiry, 10));
        expiresISO = expires.toISOString();
    }


    const { error: inviteError } = await supabase
        .from('group_members')
        .insert({
            group_id: groupId,
            participant_id: participant.id,
            role: role,
            status: 'pending',
            invite_token: inviteToken,
            invited_by: inviter.id,
            invite_expires_at: expiresISO,
        });

    if (inviteError) {
        console.error("Error creating invitation:", inviteError);
        return { error: "Could not create the invitation." };
    }

    revalidatePath(`/groups/${groupId}/add-members`);
    return { success: true };
}

export async function joinGroup(values: { phoneNumber: string, groupId: string }) {
    const supabase = createClient();
    const cookieStore = cookies();

    // Check group member limit
    const { count: memberCount } = await supabase
        .from('group_members')
        .select('*', { count: 'exact', head: true })
        .eq('group_id', values.groupId)
        .eq('status', 'joined');

    if (memberCount !== null && memberCount >= MAX_GROUP_MEMBERS) {
        return { error: 'This group has reached the maximum number of members.' };
    }

    // 1. Calculate phone hash
    const phoneHash = crypto.createHash('sha256').update(values.phoneNumber).digest('hex');

    // 2. Find or create participant
    let { data: participant } = await supabase
        .from('participants')
        .select('id')
        .eq('phone_hash', phoneHash)
        .maybeSingle();
    
    if (!participant) {
        const { data: newParticipant, error: participantError } = await supabase
            .from('participants')
            .insert({ phone_hash: phoneHash })
            .select('id')
            .single();
        
        if (participantError || !newParticipant) {
            console.error("Error creating participant:", participantError);
            return { error: "We couldn’t find your profile right now. Please try again." };
        }
        participant = newParticipant;
    }
    
    // Set cookie for participant session
    cookieStore.set('participant_id', participant.id, { path: '/', httpOnly: true, maxAge: 60 * 60 * 24 * 365 });

    // 3. Check if already a member
    const { data: existingMember } = await supabase
        .from('group_members')
        .select('id')
        .eq('group_id', values.groupId)
        .eq('participant_id', participant.id)
        .maybeSingle();

    if (existingMember) {
        revalidatePath(`/groups/${values.groupId}`);
        return { success: true, alreadyMember: true };
    }
    
    // 4. Add to group_members
    const { error: memberError } = await supabase
        .from('group_members')
        .insert({
            group_id: values.groupId,
            participant_id: participant.id,
            role: 'member',
            status: 'joined',
            joined_at: new Date().toISOString(),
        });
    
    if (memberError) {
        console.error("Error adding to group:", memberError);
        return { error: "We couldn't add you to the group at this time. Please try again." };
    }

    revalidatePath(`/groups/${values.groupId}`);
    return { success: true, participantId: participant.id };
}


export async function acceptInvite(token: string) {
    const supabase = createClient();
    const cookieStore = cookies();

    // 1. Find the pending invite
    const { data: invite, error: inviteError } = await supabase
        .from('group_members')
        .select('id, group_id, participant_id')
        .eq('invite_token', token)
        .eq('status', 'pending')
        .single();

    if (inviteError || !invite) {
        return { error: 'This invite is invalid or has expired.' };
    }

    // Check group member limit
    const { count: memberCount } = await supabase
        .from('group_members')
        .select('*', { count: 'exact', head: true })
        .eq('group_id', invite.group_id)
        .eq('status', 'joined');

    if (memberCount !== null && memberCount >= MAX_GROUP_MEMBERS) {
        return { error: 'This group has reached the maximum number of members and cannot accept new invites.' };
    }

    // 2. Update the status to 'joined'
    const { error: updateError } = await supabase
        .from('group_members')
        .update({
            status: 'joined',
            joined_at: new Date().toISOString(),
            invite_token: null, // Invalidate the token
        })
        .eq('id', invite.id);

    if (updateError) {
        console.error('Error accepting invite:', updateError);
        return { error: 'Could not accept the invite.' };
    }
    
    // 3. Set participant cookie to log them in
    cookieStore.set('participant_id', invite.participant_id, { path: '/', httpOnly: true, maxAge: 60 * 60 * 24 * 365 });

    revalidatePath(`/groups/${invite.group_id}`);
    
    return { 
        success: true, 
        groupId: invite.group_id,
    };
}

export async function declineInvite(token: string) {
    const supabase = createClient();

    // 1. Find the pending invite
    const { data: invite, error: inviteError } = await supabase
        .from('group_members')
        .select('id, group_id, status')
        .eq('invite_token', token)
        .single();

    if (inviteError || !invite) {
        return { error: 'This invite is invalid or has expired.' };
    }
    
    if (invite.status !== 'pending') {
        return { error: 'This invite has already been used.' };
    }

    // 2. Update the status to 'declined'
    const { error: updateError } = await supabase
        .from('group_members')
        .update({
            status: 'declined',
            invite_token: null, // Invalidate the token
        })
        .eq('id', invite.id);

    if (updateError) {
        console.error('Error declining invite:', updateError);
        return { error: 'Could not decline the invite.' };
    }
    
    revalidatePath(`/groups/${invite.group_id}/add-members`);
    return { success: true };
}


interface AddExpenseValues {
  description: string;
  amount: number;
  paidBy: string; // participant_id
  category: string;
  groupId: string;
  splits: { userId: string; amount: number }[];
  isPayWhenYouCan?: boolean;
}

export async function addExpense(values: AddExpenseValues) {
    const supabase = createClient();

    // 1. Insert the expense
    const { data: newExpense, error: expenseError } = await supabase
        .from('expenses')
        .insert({
            group_id: values.groupId,
            description: values.description,
            amount: values.amount,
            paid_by_participant_id: values.paidBy,
            category: values.category,
            is_pay_when_you_can: values.isPayWhenYouCan || false,
        })
        .select('id')
        .single();

    if (expenseError || !newExpense) {
        console.error("Error creating expense:", expenseError);
        return { error: 'Could not create the expense.' };
    }

    // 2. Prepare and insert expense splits
    const splitsToInsert = values.splits.map(split => ({
        expense_id: newExpense.id,
        participant_id: split.userId,
        amount: split.amount,
        // The person who paid has their share marked as paid automatically
        is_paid: split.userId === values.paidBy,
    }));

    const { error: splitsError } = await supabase
        .from('expense_splits')
        .insert(splitsToInsert);

    if (splitsError) {
        console.error("Error creating expense splits:", splitsError);
        // Rollback expense creation
        await supabase.from('expenses').delete().eq('id', newExpense.id);
        return { error: 'Could not create the expense splits.' };
    }
    
    revalidatePath(`/groups/${values.groupId}`);
    return { success: true, expenseId: newExpense.id };
}

export async function revokeDirectInvite(formData: FormData) {
    const supabase = createClient();
    const token = formData.get('token') as string;
    const groupId = formData.get('groupId') as string;

    if (!token || !groupId) {
        return { error: 'Missing required information.' };
    }
    
    const user = await requireUser();

    const { data: group } = await supabase.from('groups').select('created_by').eq('id', groupId).single();
    if (!group || group.created_by !== user.id) {
        return { error: 'You are not authorized to perform this action.' };
    }

    const { error } = await supabase
        .from('group_members')
        .delete()
        .eq('invite_token', token)
        .eq('status', 'pending');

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

    const user = await requireUser();

    const { data: group } = await supabase.from('groups').select('created_by').eq('id', groupId).single();
    if (!group || group.created_by !== user.id) {
        return { error: 'You are not authorized to perform this action.' };
    }
    
    const newInviteCode = Math.random().toString(36).substring(2, 8).toUpperCase();

    const { error } = await supabase
        .from('groups')
        .update({ invite_code: newInviteCode })
        .eq('id', groupId);

    if (error) {
        console.error('Error regenerating invite code:', error);
        return { error: 'Could not regenerate the invite code.' };
    }

    revalidatePath(`/groups/${groupId}/add-members`);
    return { success: true };
}
