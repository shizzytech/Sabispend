'use server';

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { cookies } from 'next/headers'
import crypto from 'crypto';

/**
 * Requires a user to be authenticated with Supabase Auth.
 * If not, redirects to the /login page.
 * @returns The authenticated Supabase user.
 */
export async function requireAuthUser() {
  const supabase = createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect('/login')
  }

  return user
}

/**
 * Gets the canonical user profile for the current visitor.
 * This function is the single source of truth for identifying a user.
 * It handles authenticated users, guests with a cookie, and creating new user profiles.
 * @returns The user profile from the `users` table, or null if not identifiable.
 */
export async function getCurrentUser(): Promise<{ id: string; display_name: string | null; phone_hash: string; } | null> {
    const cookieStore = cookies();
    const supabase = createClient();

    // Priority 1: Authenticated Supabase User
    const { data: { user: authUser } } = await supabase.auth.getUser();
    if (authUser) {
        // An authenticated user's identity is canonical. Find their app-specific user profile.
        const { data: user } = await supabase
            .from('users')
            .select('id, display_name, phone_hash')
            .eq('auth_id', authUser.id)
            .single();

        if (user) {
            return user; // Found the linked profile.
        }

        // If no user profile exists for this auth user, it's their first time interacting
        // with data-related features after signing up. Create it now.
        const phoneHash = authUser.phone 
            ? crypto.createHash('sha256').update(authUser.phone).digest('hex') 
            : crypto.createHash('sha256').update(authUser.id).digest('hex'); // Fallback for users without phone

        const { data: newUser, error: createError } = await supabase
            .from('users')
            .insert({
                auth_id: authUser.id,
                display_name: authUser.user_metadata.full_name || authUser.email,
                avatar_url: authUser.user_metadata.avatar_url,
                phone_hash: phoneHash,
            })
            .select('id, display_name, phone_hash')
            .single();

        if (createError) {
            console.error("CRITICAL: Failed to create user profile for authenticated user:", createError);
            return null; // The user is logged in but cannot be represented in the app.
        }
        
        console.log(JSON.stringify({
            auth_uid: authUser.id,
            user_id: newUser!.id,
            action: 'signup_profile_created'
        }));

        return newUser;
    }

    // Priority 2: Guest user identified by a cookie
    const userId = cookieStore.get('user_id')?.value;
    if (userId) {
        const { data: user } = await supabase
            .from('users')
            .select('id, display_name, phone_hash')
            .eq('id', userId)
            .single();
        if (user) return user;
    }
    
    // No user could be identified.
    return null;
}

/**
 * Requires a user (guest or authenticated) to be identifiable.
 * If not, redirects to the /login page.
 * @returns The user profile from the `users` table.
 */
export async function requireUser() {
    const user = await getCurrentUser();
    if (!user) {
        // If we can't identify a user, they need to log in or join a group.
        redirect('/login'); 
    }
    return user;
}
