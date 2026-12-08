import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getCurrentSessionContext } from '@/lib/auth/require-user';

export const dynamic = 'force-dynamic';

/**
 * Returns the active visitor's header identity (full authenticated user, guest member, or anonymous)
 * without exposing sensitive credentials.
 */
export async function GET() {
  const supabase = createClient();
  const [{ data: { user: authUser } }, sessionCtx] = await Promise.all([
    supabase.auth.getUser(),
    getCurrentSessionContext(),
  ]);

  if (authUser && sessionCtx?.authMethod === 'supabase_auth') {
    return NextResponse.json(
      {
        kind: 'authenticated',
        userId: sessionCtx.user.id,
        displayName:
          sessionCtx.user.display_name ||
          (authUser.user_metadata?.full_name as string | undefined) ||
          authUser.email ||
          'User',
        email: authUser.email ?? null,
        phoneNumber: sessionCtx.user.phone_number ?? null,
        avatarUrl:
          sessionCtx.user.avatar_url ||
          (authUser.user_metadata?.avatar_url as string | undefined) ||
          null,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (authUser && !sessionCtx) {
    return NextResponse.json(
      {
        kind: 'authenticated_unlinked',
        userId: null,
        displayName:
          (authUser.user_metadata?.full_name as string | undefined) || authUser.email || 'User',
        email: authUser.email ?? null,
        phoneNumber: null,
        avatarUrl: (authUser.user_metadata?.avatar_url as string | undefined) || null,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (sessionCtx) {
    return NextResponse.json(
      {
        kind: 'guest',
        userId: sessionCtx.user.id,
        displayName: sessionCtx.user.display_name || 'Guest Member',
        email: null,
        phoneNumber: sessionCtx.user.phone_number ?? null,
        avatarUrl: sessionCtx.user.avatar_url ?? null,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  return NextResponse.json(
    {
      kind: 'anonymous',
      userId: null,
      displayName: null,
      email: null,
      phoneNumber: null,
      avatarUrl: null,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
