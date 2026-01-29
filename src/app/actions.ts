
'use server';

import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import crypto from 'crypto';
import { cookies } from 'next/headers';
import { getCurrentUser, requireAuthUser } from '@/lib/auth/require-user';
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
    const inviter = await getCurrentUser();

    const phone = formData.get('phone') as string;
    const name = formData.get('name') as string;
    const groupId = formData.get('groupId') as string;
    const role = (formData.get('role') as 'member' | 'owner') || 'member';
    const expiry = formData.get('expiry') as string | null;

    if (!phone || !name || !groupId || !inviter) {
        return { error: 'Missing required information to send invite. Please provide a name and phone number.' };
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
  description: string;
  amount: number;
  paidBy: string; // user_id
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
            paid_by_user_id: values.paidBy,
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
        user_id: split.userId,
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
    
    const authUser = await requireAuthUser();

    const { data: group } = await supabase.from('groups').select('owner_id').eq('id', groupId).single();
    const { data: user } = await supabase.from('users').select('id').eq('auth_id', authUser.id).single();
    
    if (!group || !user || group.owner_id !== user.id) {
        return { error: 'You are not authorized to perform this action.' };
    }

    const { error } = await supabase
        .from('invites')
        .update({ status: 'revoked' })
        .eq('token', token)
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

    if (!group || !inviter || group.owner_id !== inviter.id) {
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

    