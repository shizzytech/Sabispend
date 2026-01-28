
import { createClient } from '@/lib/supabase/server';
import { NextResponse, type NextRequest } from 'next/server';

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');

  if (!code) {
    return NextResponse.redirect(`${url.origin}/login?error=An error occurred during authentication. Please try again.`);
  }
  
  const supabase = createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    console.error('Error exchanging code for session:', error);
    return NextResponse.redirect(`${url.origin}/login?error=Could not authenticate user.`);
  }

  // URL to redirect to after sign in process completes
  return NextResponse.redirect(`${url.origin}/dashboard`);
}
