import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { cookies } from 'next/headers'
import crypto from 'crypto';

export async function requireUser() {
  const supabase = createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect('/login')
  }

  return user
}

export async function getCurrentParticipant() {
    const cookieStore = cookies();
    const supabase = createClient();

    // Priority 1: Authenticated Supabase User (Group Owners)
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
        // Try to find an existing participant linked to this auth user
        const { data: participant } = await supabase
            .from('participants')
            .select('id, display_name')
            .eq('user_id', user.id)
            .single();

        if (participant) {
            return participant; // Found it, we're done.
        }

        // If no participant is linked, this is the first time we've seen this auth user.
        // They might have been a guest, so we need to try and link them.
        const phone = user.phone;
        if (phone) {
             const phoneHash = crypto.createHash('sha256').update(phone).digest('hex');
             // Check if a guest participant with this phone number exists.
             const { data: existingGuest } = await supabase
                .from('participants')
                .select('id, user_id')
                .eq('phone_hash', phoneHash)
                .maybeSingle();

             if (existingGuest && !existingGuest.user_id) {
                // Found an unlinked guest account with the same phone number. Let's claim it.
                const { data: updatedParticipant, error: updateError } = await supabase
                    .from('participants')
                    .update({
                        user_id: user.id,
                        display_name: user.user_metadata.full_name || user.email,
                        avatar_url: user.user_metadata.avatar_url,
                    })
                    .eq('id', existingGuest.id)
                    .select('id, display_name')
                    .single();
                
                if (!updateError && updatedParticipant) {
                    return updatedParticipant;
                }
                console.error('Error claiming guest participant by phone:', updateError);
             }
        }
        
        // If we're here, we couldn't find a guest account to link.
        // We will create a brand new participant record.
        const newParticipantHash = phone 
            ? crypto.createHash('sha256').update(phone).digest('hex')
            : crypto.createHash('sha256').update(user.id).digest('hex'); // Fallback to user ID for uniqueness

        const { data: newParticipant, error: createError } = await supabase
            .from('participants')
            .insert({
                user_id: user.id,
                display_name: user.user_metadata.full_name || user.email,
                avatar_url: user.user_metadata.avatar_url,
                phone_hash: newParticipantHash
            })
            .select('id, display_name')
            .single();

        if (createError) {
            console.error("Failed to create participant for new user:", createError);
            return null; // Fail safely
        }
        
        return newParticipant;
    }

    // Priority 2: Participant from cookie (Group Members)
    const participantId = cookieStore.get('participant_id')?.value;
    if (participantId) {
        const { data: participant } = await supabase
            .from('participants')
            .select('id, display_name')
            .eq('id', participantId)
            .single();
        if (participant) return participant;
    }
    
    // No user or participant found
    return null;
}

export async function requireParticipant() {
    const participant = await getCurrentParticipant();
    if (!participant) {
        // If we can't identify a user or a participant, they need to log in or join a group.
        redirect('/login'); 
    }
    return participant;
}
