import { createClient } from '@/lib/supabase/server';
import { NextResponse, type NextRequest } from 'next/server';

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
    const guestParticipantId = request.cookies.get('participant_id')?.value;

    if (guestParticipantId) {
      // User was a guest. Link the existing participant record to the new auth user.
      const { error: updateError } = await supabase
        .from('participants')
        .update({ 
            user_id: data.user.id,
            // Also update their name/avatar from the provider if available
            display_name: data.user.user_metadata.full_name || data.user.email,
            avatar_url: data.user.user_metadata.avatar_url,
        })
        .eq('id', guestParticipantId);

      if (updateError) {
        console.error('Error linking guest account:', updateError);
        // Don't block login, but this is an issue.
      }
      // Successfully linked (or failed but we continue anyway). Redirect to dashboard.
      return NextResponse.redirect(`${origin}/dashboard`);
    }

    // This is not a guest upgrade. Check if a participant profile already exists.
    const { data: participant, error: participantError } = await supabase
      .from('participants')
      .select('id')
      .eq('user_id', data.user.id)
      .maybeSingle(); 
    
    // If no participant profile exists, it's a new user who was never a guest.
    if (!participant && !participantError) {
       // On their first visit to the dashboard, a participant profile will be created.
       // Redirect to a success page first for better UX.
       return NextResponse.redirect(`${origin}/auth/success`);
    }
  }

  // It's a returning user who already has a linked participant profile.
  return NextResponse.redirect(`${origin}/dashboard`);
}
