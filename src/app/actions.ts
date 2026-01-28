'use server';

import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import crypto from 'crypto';
import { cookies } from 'next/headers';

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
    });
    
    if (memberError) {
        console.error('Error adding owner to group:', memberError);
        // Attempt to roll back group creation if member insert fails
        await supabase.from('groups').delete().eq('id', newGroup.id);
        return { error: 'Could not add you as a member to the new group.' };
    }

    revalidatePath('/dashboard');
    // Can't redirect from a server action called in a client component.
    // Return the groupId and let the client component handle the redirect.
    return { groupId: newGroup.id };
}

export async function joinGroup(values: { phoneNumber: string, displayName: string, groupId: string }) {
    const supabase = createClient();
    const cookieStore = cookies();

    // 1. Calculate phone hash
    const phoneHash = crypto.createHash('sha256').update(values.phoneNumber).digest('hex');

    // 2. Upsert participant
    const { data: participant, error: participantError } = await supabase
        .from('participants')
        .upsert({
            phone_hash: phoneHash,
            display_name: values.displayName || null,
        }, { onConflict: 'phone_hash' })
        .select('id')
        .single();
    
    if (participantError || !participant) {
        console.error("Error upserting participant:", participantError);
        return { error: "We couldn’t find your profile right now. Please try again." };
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
        // Already a member, just return success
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
        });
    
    if (memberError) {
        console.error("Error adding to group:", memberError);
        return { error: "We couldn't add you to the group at this time. Please try again." };
    }

    revalidatePath(`/groups/${values.groupId}`);
    return { success: true, participantId: participant.id };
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
