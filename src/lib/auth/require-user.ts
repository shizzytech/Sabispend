'use server';

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { cookies } from 'next/headers'
import crypto from 'crypto';
import { normalizePhoneForStorage } from '@/lib/phone';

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
 * It handles authenticated users (with self-healing) and guests with a cookie.
 * @returns The user profile from the `users` table, or null if not identifiable.
 */
export async function getCurrentUser(): Promise<{
    id: string;
    display_name: string | null;
    phone_hash: string;
    phone_number: string | null;
    avatar_url: string | null;
} | null> {
    const cookieStore = cookies();
    const supabase = createClient();

    // Priority 1: Authenticated Supabase User
    const { data: { user: authUser } } = await supabase.auth.getUser();

    if (authUser) {
        const metadataPhone = normalizePhoneForStorage(
            authUser.phone || (authUser.user_metadata?.phone_number as string | undefined)
        );

        // An authenticated user's identity is canonical. Find their app-specific user profile.
        let { data: user } = await supabase
            .from('users')
            .select('id, display_name, phone_hash, phone_number, avatar_url')
            .eq('auth_id', authUser.id)
            .single();

        // 🔥 SELF-HEAL: If profile not found, it means the DB was wiped or there was a race condition.
        // We will attempt to create or link the profile now.
        if (!user) {
            console.log(`Self-healing: No user profile found for auth_id ${authUser.id}. Attempting to create or link.`);

            // Attempt 1: Link by guest cookie (user was guest on THIS browser).
            const guestUserId = cookieStore.get('user_id')?.value;
            if (guestUserId) {
                const { data: updatedUser, error: updateError } = await supabase
                    .from('users')
                    .update({
                        auth_id: authUser.id,
                        display_name: authUser.user_metadata.full_name || authUser.email,
                        avatar_url: authUser.user_metadata.avatar_url,
                        ...(metadataPhone ? { phone_number: metadataPhone } : {}),
                    })
                    .eq('id', guestUserId)
                    .is('auth_id', null) // Only claim unlinked guest accounts
                    .select('id, display_name, phone_hash, phone_number, avatar_url')
                    .maybeSingle();

                if (!updateError && updatedUser) {
                    console.log(`Self-healing: Merged guest account ${guestUserId} to auth_id ${authUser.id}`);
                    cookieStore.delete('user_id');
                    return updatedUser;
                }
            }

            // Attempt 2: Link by verified phone number (user was guest on ANY browser).
            const rawPhoneToMatch = authUser.phone || (authUser.user_metadata?.phone_number as string | undefined);
            if (rawPhoneToMatch) {
                const phoneHash = crypto.createHash('sha256').update(rawPhoneToMatch).digest('hex');
                const { data: updatedUserByPhone, error: updateByPhoneError } = await supabase
                    .from('users')
                    .update({
                        auth_id: authUser.id,
                        display_name: authUser.user_metadata.full_name || authUser.email,
                        avatar_url: authUser.user_metadata.avatar_url,
                        ...(metadataPhone ? { phone_number: metadataPhone } : {}),
                    })
                    .eq('phone_hash', phoneHash)
                    .is('auth_id', null) // IMPORTANT: Only claim unlinked guest accounts
                    .select('id, display_name, phone_hash, phone_number, avatar_url')
                    .maybeSingle();

                if (!updateByPhoneError && updatedUserByPhone) {
                    console.log(`Self-healing: Merged guest account with phone_hash ${phoneHash} to auth_id ${authUser.id}`);
                    return updatedUserByPhone;
                }
            }

            // Attempt 3: If no profile exists after all checks, create one.
            const phoneHash = rawPhoneToMatch
                ? crypto.createHash('sha256').update(rawPhoneToMatch).digest('hex')
                : crypto.createHash('sha256').update(authUser.id).digest('hex'); // Fallback hash

            const { data: newUser, error: createError } = await supabase
                .from('users')
                .insert({
                    auth_id: authUser.id,
                    display_name: authUser.user_metadata.full_name || authUser.email,
                    avatar_url: authUser.user_metadata.avatar_url,
                    phone_hash: phoneHash,
                    phone_number: metadataPhone,
                })
                .select('id, display_name, phone_hash, phone_number, avatar_url')
                .single();

            if (createError) {
                if (createError.code === '23505') { // unique_violation
                    console.warn("Self-healing: Race condition on insert. The user profile likely exists now. Refetching.");
                    const { data: refetchedUser } = await supabase
                        .from('users')
                        .select('id, display_name, phone_hash, phone_number, avatar_url')
                        .eq('auth_id', authUser.id)
                        .single();
                    if (!refetchedUser) throw new Error("Self-healing failed: Could not recover from race condition.");
                    return refetchedUser;
                }
                console.error("CRITICAL: Failed to auto-create user profile in self-heal:", createError);
                throw new Error("Failed to auto-create user profile after login.");
            }
            
            console.log(`Self-healing: Created new user profile ${newUser!.id} for auth_id ${authUser.id}`);
            return newUser;
        }

        if (user && !user.phone_number && metadataPhone) {
            await supabase
                .from('users')
                .update({ phone_number: metadataPhone })
                .eq('id', user.id);
            user = { ...user, phone_number: metadataPhone };
        }

        return user;
    }

    // Priority 2: Guest user identified by a cookie
    const userId = cookieStore.get('user_id')?.value;
    if (userId) {
        const { data: user } = await supabase
            .from('users')
            .select('id, display_name, phone_hash, phone_number, avatar_url')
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
