'use server';

import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { createPrivilegedServerClient } from '@/lib/supabase/admin';
import { cookies } from 'next/headers';
import { normalizePhoneForStorage } from '@/lib/phone';
import {
  findExistingUserByPhone,
  resolveGuestFromSessionCookies,
  resolveGuestSessionContext,
  revokeCurrentGuestSession,
  type GuestRecoverySource,
} from '@/lib/auth/guest-identity';

/**
 * Requires a user to be authenticated with Supabase Auth.
 * If not, redirects to the /login page.
 * @returns The authenticated Supabase user.
 */
export async function requireAuthUser() {
  const supabase = createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  return user;
}

/**
 * Gets the canonical permanent user profile (`public.users`) for the current visitor.
 * Separates permanent identity from device sessions and authentication methods.
 * Does NOT silently auto-create a disconnected profile when an existing guest account
 * cannot be confidently matched; instead, `requireUser()` routes unlinked sessions to `/link-account`.
 */
export async function getCurrentUser(): Promise<{
  id: string;
  display_name: string | null;
  phone_hash: string;
  phone_number: string | null;
  avatar_url: string | null;
} | null> {
  const cookieStore = await cookies();
  const supabase = createClient();
  const db = createPrivilegedServerClient();

  // Priority 1: Authenticated Supabase User
  const {
    data: { user: authUser },
  } = await supabase.auth.getUser();

  if (authUser) {
    const metadataPhone = normalizePhoneForStorage(
      authUser.phone || (authUser.user_metadata?.phone_number as string | undefined)
    );

    // An authenticated user's identity is canonical. Find their permanent app profile.
    let { data: user } = await db
      .from('users')
      .select('id, display_name, phone_hash, phone_number, avatar_url')
      .eq('auth_id', authUser.id)
      .maybeSingle();

    if (!user) {
      // Attempt 1: Link by active guest device session cookie on THIS browser (only unlinked guests).
      const browserGuest = await resolveGuestFromSessionCookies(db, cookieStore);
      if (browserGuest && !browserGuest.auth_id) {
        const { data: updatedUser, error: updateError } = await db
          .from('users')
          .update({
            auth_id: authUser.id,
            display_name: authUser.user_metadata?.full_name || browserGuest.display_name || authUser.email,
            avatar_url: authUser.user_metadata?.avatar_url || browserGuest.avatar_url,
            ...(metadataPhone && !browserGuest.phone_number ? { phone_number: metadataPhone } : {}),
          })
          .eq('id', browserGuest.id)
          .is('auth_id', null)
          .select('id, display_name, phone_hash, phone_number, avatar_url')
          .maybeSingle();

        if (!updateError && updatedUser) {
          await revokeCurrentGuestSession(db, cookieStore);
          return updatedUser;
        }
      }

      // Attempt 2: Only auto-link when Supabase Auth has a verified phone (`authUser.phone`).
      // Normalized matching checks canonical E.164 and legacy raw-hash variants safely.
      if (authUser.phone) {
        const phoneMatchedGuest = await findExistingUserByPhone(db, authUser.phone);
        if (phoneMatchedGuest && !phoneMatchedGuest.auth_id) {
          const { data: updatedByPhone, error: updateByPhoneError } = await db
            .from('users')
            .update({
              auth_id: authUser.id,
              display_name:
                authUser.user_metadata?.full_name || phoneMatchedGuest.display_name || authUser.email,
              avatar_url: authUser.user_metadata?.avatar_url || phoneMatchedGuest.avatar_url,
              ...(metadataPhone && !phoneMatchedGuest.phone_number
                ? { phone_number: metadataPhone }
                : {}),
            })
            .eq('id', phoneMatchedGuest.id)
            .is('auth_id', null)
            .select('id, display_name, phone_hash, phone_number, avatar_url')
            .maybeSingle();

          if (!updateByPhoneError && updatedByPhone) {
            return updatedByPhone;
          }
        }
      }

      // Do NOT silently auto-create a disconnected account here.
      // Caller / requireUser() directs unlinked auth sessions to explicit account recovery or profile creation.
      return null;
    }

    if (user && !user.phone_number && metadataPhone) {
      await db
        .from('users')
        .update({ phone_number: metadataPhone })
        .eq('id', user.id);
      user = { ...user, phone_number: metadataPhone };
    }

    return user;
  }

  // Priority 2: Guest user authenticated via device session token or legacy user_id cookie
  const guestUser = await resolveGuestFromSessionCookies(db, cookieStore);
  if (guestUser) {
    return {
      id: guestUser.id,
      display_name: guestUser.display_name,
      phone_hash: guestUser.phone_hash,
      phone_number: guestUser.phone_number,
      avatar_url: guestUser.avatar_url,
    };
  }

  // No permanent user profile could be identified for this browser.
  return null;
}

export async function getCurrentSessionContext(): Promise<{
  user: {
    id: string;
    display_name: string | null;
    phone_hash: string;
    phone_number: string | null;
    avatar_url: string | null;
  };
  authMethod: 'supabase_auth' | GuestRecoverySource;
  sessionId: string | null;
  isRecoveredSession: boolean;
} | null> {
  const cookieStore = await cookies();
  const supabase = createClient();
  const db = createPrivilegedServerClient();

  const {
    data: { user: authUser },
  } = await supabase.auth.getUser();

  if (authUser) {
    const user = await getCurrentUser();
    if (!user) return null;
    return {
      user,
      authMethod: 'supabase_auth',
      sessionId: null,
      isRecoveredSession: false,
    };
  }

  const guestCtx = await resolveGuestSessionContext(db, cookieStore);
  if (!guestCtx) return null;

  return {
    user: {
      id: guestCtx.user.id,
      display_name: guestCtx.user.display_name,
      phone_hash: guestCtx.user.phone_hash,
      phone_number: guestCtx.user.phone_number,
      avatar_url: guestCtx.user.avatar_url,
    },
    authMethod: guestCtx.recoverySource,
    sessionId: guestCtx.sessionId,
    isRecoveredSession: guestCtx.isRecoveredSession,
  };
}

/**
 * Requires a visitor (guest device session or linked Supabase Auth user) to be identified.
 * - Authenticated users missing a permanent `public.users` link go to `/link-account`
 *   so existing guest financial records can be recovered rather than duplicated.
 * - Visitors without a session go to `/login`, which offers both login and Guest Account Recovery.
 */
export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) {
    const supabase = createClient();
    const {
      data: { user: authUser },
    } = await supabase.auth.getUser();

    if (authUser) {
      redirect('/link-account');
    }
    redirect('/login');
  }
  return user;
}
