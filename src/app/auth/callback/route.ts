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
    const authUser = data.user;
    let userLinkedOrExists = false;

    // --- Identity Unification Logic ---

    // Priority 1: Check if a user profile already exists for this auth ID.
    const { data: existingUserForAuthId } = await supabase
      .from('users')
      .select('id', { count: 'exact', head: true })
      .eq('auth_id', authUser.id);

    if (existingUserForAuthId && existingUserForAuthId.count > 0) {
      userLinkedOrExists = true;
    }

    // Priority 2: If no profile is linked, try to upgrade a guest account.
    if (!userLinkedOrExists) {
        const guestUserId = request.cookies.get('user_id')?.value;
        // 2a: Link by guest cookie (user was guest on THIS browser).
        if (guestUserId) {
            const { error: updateError } = await supabase
                .from('users')
                .update({ 
                    auth_id: authUser.id,
                    display_name: authUser.user_metadata.full_name || authUser.email,
                    avatar_url: authUser.user_metadata.avatar_url,
                })
                .eq('id', guestUserId)
                .is('auth_id', null); // Only claim unlinked guest accounts

            if (!updateError) {
                userLinkedOrExists = true;
                // Clean up the guest cookie as the user is now authenticated.
                const response = NextResponse.redirect(`${origin}/auth/success`);
                response.cookies.delete('user_id');
                return response;
            }
        }
        
        // 2b: Link by verified phone number (user was guest on ANY browser).
        if (!userLinkedOrExists && authUser.phone) {
            const phoneHash = crypto.createHash('sha256').update(authUser.phone).digest('hex');
            const { error: updateByPhoneError } = await supabase
                .from('users')
                .update({ 
                    auth_id: authUser.id,
                    display_name: authUser.user_metadata.full_name || authUser.email,
                    avatar_url: authUser.user_metadata.avatar_url,
                })
                .eq('phone_hash', phoneHash)
                .is('auth_id', null); // IMPORTANT: Only claim unlinked guest accounts

            if (!updateByPhoneError) {
                userLinkedOrExists = true;
            }
        }
    }

    // --- Redirection Logic ---
    
    // Redirect to the success page, which will then send them to the dashboard.
    // This ensures the profile is created/linked before they hit a data-dependent page.
    return NextResponse.redirect(`${origin}/auth/success`);
  }

  // Fallback for errors or if no user data is returned.
  return NextResponse.redirect(`${origin}/dashboard`);
}
