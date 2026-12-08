import { createClient } from '@/lib/supabase/server';
import { NextResponse, type NextRequest } from 'next/server';
import { getCurrentUser } from '@/lib/auth/require-user';

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')

  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=missing_code`);
  }

  const supabase = createClient();
  const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);

  if (exchangeError) {
    console.error('Authentication error:', exchangeError.message);
    return NextResponse.redirect(`${origin}/login?error=Could not authenticate user`);
  }
  
  // Check whether this Supabase Auth login already resolves to a permanent SabiSpend profile.
  // If not, send the user to /link-account so they can recover an existing guest record safely.
  const linkedProfile = await getCurrentUser();
  if (!linkedProfile) {
    return NextResponse.redirect(`${origin}/link-account`);
  }

  return NextResponse.redirect(`${origin}/auth/success`);
}
