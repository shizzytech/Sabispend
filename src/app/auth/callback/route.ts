import { createClient } from '@/lib/supabase/server';
import { NextResponse, type NextRequest } from 'next/server';
import crypto from 'crypto';

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')

  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=missing_code`);
  }

  const supabase = createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    console.error('Authentication error:', error.message);
    return NextResponse.redirect(`${origin}/login?error=Could not authenticate user`);
  }
  
  if (data.user) {
    const user = data.user;
    let participantLinkedOrExists = false;

    // --- Identity Unification Logic ---

    // Priority 1: Check if a participant profile already exists for this user ID.
    const { data: existingParticipant } = await supabase
      .from('participants')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id);

    if (existingParticipant && existingParticipant.count > 0) {
      participantLinkedOrExists = true;
    }

    // Priority 2: If no profile is linked, try to upgrade a guest account.
    if (!participantLinkedOrExists) {
        const guestParticipantId = request.cookies.get('participant_id')?.value;
        // 2a: Link by guest cookie (user was guest on THIS browser).
        if (guestParticipantId) {
            const { error: updateError } = await supabase
                .from('participants')
                .update({ 
                    user_id: user.id,
                    display_name: user.user_metadata.full_name || user.email,
                    avatar_url: user.user_metadata.avatar_url,
                })
                .eq('id', guestParticipantId);

            if (!updateError) {
                participantLinkedOrExists = true;
                // Clean up the guest cookie as the user is now authenticated.
                const cookieStore = request.cookies.clone();
                cookieStore.delete('participant_id');
                const response = NextResponse.redirect(`${origin}/auth/success`);
                response.cookies.set(cookieStore.get('participant_id')!);
                return response;
            }
        }
        
        // 2b: Link by verified phone number (user was guest on ANY browser).
        if (!participantLinkedOrExists && user.phone) {
            const phoneHash = crypto.createHash('sha256').update(user.phone).digest('hex');
            const { error: updateByPhoneError } = await supabase
                .from('participants')
                .update({ 
                    user_id: user.id,
                    display_name: user.user_metadata.full_name || user.email,
                    avatar_url: user.user_metadata.avatar_url,
                })
                .eq('phone_hash', phoneHash)
                .is('user_id', null); // IMPORTANT: Only claim unlinked guest accounts

            if (!updateByPhoneError) {
                participantLinkedOrExists = true;
            }
        }
    }

    // --- Redirection Logic ---
    
    // If a profile was just linked, or if this is a brand new user who was never a guest,
    // redirect to the success page. The profile will be created on their first dashboard visit.
    if (participantLinkedOrExists || !existingParticipant) {
       return NextResponse.redirect(`${origin}/auth/success`);
    }
  }

  // Fallback for returning users who already have a profile.
  return NextResponse.redirect(`${origin}/dashboard`);
}
