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
    
    // --- Identity Unification & Creation Logic ---

    // 1. Check if a user profile already exists for this auth ID.
    const { data: existingUser } = await supabase
      .from('users')
      .select('id')
      .eq('auth_id', authUser.id)
      .maybeSingle();
      
    let userProfileExists = !!existingUser;

    // 2. If no profile is linked, try to upgrade a guest account.
    if (!userProfileExists) {
        const guestUserId = request.cookies.get('user_id')?.value;
        // 2a: Link by guest cookie (user was guest on THIS browser).
        if (guestUserId) {
            const { data: updatedUser, error: updateError } = await supabase
                .from('users')
                .update({ 
                    auth_id: authUser.id,
                    display_name: authUser.user_metadata.full_name || authUser.email,
                    avatar_url: authUser.user_metadata.avatar_url,
                })
                .eq('id', guestUserId)
                .is('auth_id', null) // Only claim unlinked guest accounts
                .select('id')
                .maybeSingle();

            if (!updateError && updatedUser) {
                userProfileExists = true;
                const response = NextResponse.redirect(`${origin}/auth/success`);
                response.cookies.delete('user_id');
                return response;
            }
        }
        
        // 2b: Link by verified phone number (user was guest on ANY browser).
        if (!userProfileExists && authUser.phone) {
            const phoneHash = crypto.createHash('sha256').update(authUser.phone).digest('hex');
            const { data: updatedUserByPhone, error: updateByPhoneError } = await supabase
                .from('users')
                .update({ 
                    auth_id: authUser.id,
                    display_name: authUser.user_metadata.full_name || authUser.email,
                    avatar_url: authUser.user_metadata.avatar_url,
                })
                .eq('phone_hash', phoneHash)
                .is('auth_id', null) // IMPORTANT: Only claim unlinked guest accounts
                .select('id')
                .maybeSingle();

            if (!updateByPhoneError && updatedUserByPhone) {
                userProfileExists = true;
            }
        }
    }

    // 3. If no profile exists after all checks, create one.
    if (!userProfileExists) {
        const phoneHash = authUser.phone 
            ? crypto.createHash('sha256').update(authUser.phone).digest('hex') 
            : crypto.createHash('sha256').update(authUser.id).digest('hex'); // Fallback

        const { data: newUser, error: createError } = await supabase
            .from('users')
            .insert({
                auth_id: authUser.id,
                display_name: authUser.user_metadata.full_name || authUser.email,
                avatar_url: authUser.user_metadata.avatar_url,
                phone_hash: phoneHash,
            })
            .select('id')
            .single();

        if (createError) {
             // Check for unique constraint violation on phone_hash, which could mean a race condition
            // where another user record was created with the same phone_hash but is already linked.
            if (createError.code === '23505' && createError.details.includes('phone_hash')) {
                 // In this rare case, we can assume the profile now exists and proceed.
                 // The system will recover on the next page load.
                 console.warn("User profile creation failed due to race condition on phone_hash, but recovering.");
            } else {
                console.error("CRITICAL: Failed to create user profile in auth callback:", createError);
                return NextResponse.redirect(`${origin}/login?error=Could not create user profile`);
            }
        } else {
             console.log(JSON.stringify({
                auth_uid: authUser.id,
                user_id: newUser!.id,
                action: 'signup_profile_created_in_callback'
            }));
        }
    }

    // --- Redirection Logic ---
    return NextResponse.redirect(`${origin}/auth/success`);
  }

  // Fallback for errors or if no user data is returned.
  return NextResponse.redirect(`${origin}/dashboard`);
}
