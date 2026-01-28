import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { cookies } from 'next/headers'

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
        const { data: participant } = await supabase
            .from('participants')
            .select('id, display_name')
            .eq('user_id', user.id)
            .single();
        if (participant) return participant;
        
        // This can happen if the participant record for a new user hasn't been created yet.
        // The dashboard page handles this creation, so we redirect there.
        redirect('/dashboard');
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
    
    // No user or participant found, so they are anonymous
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
