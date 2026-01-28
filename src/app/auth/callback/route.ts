import { createClient } from '@/lib/supabase/server'
import { NextResponse } from 'next/server'
import { type NextRequest } from 'next/server'

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url)
  const code = requestUrl.searchParams.get('code')
  const origin = requestUrl.origin;

  if (code) {
    const supabase = createClient()
    const { error, data: { session } } = await supabase.auth.exchangeCodeForSession(code)

    if (error || !session?.user) {
        // URL to redirect to upon failure, redirecting to login with an error message
        return NextResponse.redirect(`${origin}/login?error=Could not authenticate user. Please try again.`);
    }

    // Create a participant profile if it doesn't exist.
    // This is crucial for the OTP-less member flow, as everything is tied to a participant.
    // We use the email as a unique hash for Google Auth users, as phone_hash is designed for phone numbers.
    await supabase.from('participants').upsert({
        user_id: session.user.id,
        display_name: session.user.user_metadata.full_name,
        avatar_url: session.user.user_metadata.avatar_url,
        phone_hash: session.user.email, // Using email as a unique identifier for Google-based participants
    }, { onConflict: 'user_id' });

    return NextResponse.redirect(`${origin}/dashboard`);
  }

  // Fallback redirect to login
  return NextResponse.redirect(`${origin}/login`);
}
