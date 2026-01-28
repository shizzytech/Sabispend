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
    // Check if a participant profile already exists for this user.
    // If not, it's their first time signing in.
    const { data: participant, error: participantError } = await supabase
      .from('participants')
      .select('id')
      .eq('user_id', data.user.id)
      .maybeSingle(); // Use maybeSingle to not throw error if no row found
    
    // If no participant profile exists yet, it's a new signup.
    if (!participant && !participantError) {
       return NextResponse.redirect(`${origin}/auth/success`);
    }
  }

  return NextResponse.redirect(`${origin}/dashboard`);
}
