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

    // Priority 1: Authenticated Supabase User
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
        // An authenticated user's identity is canonical. Find their app-specific participant profile.
        const { data: participant } = await supabase
            .from('participants')
            .select('id, display_name')
            .eq('user_id', user.id)
            .single();

        if (participant) {
            return participant; // Found the linked profile.
        }

        // If no participant profile exists for this user, it's their first time interacting
        // with data-related features after signing up. Create it now.
        const phoneHash = user.phone 
            ? crypto.createHash('sha256').update(user.phone).digest('hex') 
            : crypto.createHash('sha256').update(user.id).digest('hex'); // Fallback for users without phone

        const { data: newParticipant, error: createError } = await supabase
            .from('participants')
            .insert({
                user_id: user.id,
                display_name: user.user_metadata.full_name || user.email,
                avatar_url: user.user_metadata.avatar_url,
                phone_hash: phoneHash,
            })
            .select('id, display_name')
            .single();

        if (createError) {
            console.error("CRITICAL: Failed to create participant for authenticated user:", createError);
            return null; // The user is logged in but cannot be represented in the app.
        }
        
        return newParticipant;
    }

    // Priority 2: Guest user identified by a cookie
    const participantId = cookieStore.get('participant_id')?.value;
    if (participantId) {
        const { data: participant } = await supabase
            .from('participants')
            .select('id, display_name')
            .eq('id', participantId)
            .single();
        if (participant) return participant;
    }
    
    // No user or participant could be identified.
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
