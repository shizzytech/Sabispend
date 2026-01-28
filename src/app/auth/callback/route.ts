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
  
  // At this point, the user is authenticated and the session is set in the cookies.
  // To be extra safe, we can call getCurrentUser here to ensure the profile
  // is created or linked before redirecting to a page that needs it.
  await getCurrentUser();

  return NextResponse.redirect(`${origin}/auth/success`);
}
