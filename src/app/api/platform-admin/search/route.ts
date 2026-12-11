import { NextResponse, type NextRequest } from 'next/server';
import { getPlatformAdminSession } from '@/lib/platform-admin/auth';
import { getAllowedSearchCategories } from '@/lib/platform-admin/rbac';
import { runPlatformGlobalSearch } from '@/lib/platform-admin/search';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const session = await getPlatformAdminSession();
  if (session.status === 'unauthenticated') {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  if (session.status === 'session_expired') {
    return NextResponse.json({ error: session.reason }, { status: 401 });
  }
  if (session.status === 'mfa_required') {
    return NextResponse.json(
      { error: 'MFA verification (AAL2) required for administrator access.' },
      { status: 403 }
    );
  }
  if (session.status === 'forbidden') {
    return NextResponse.json({ error: 'Platform admin access required.' }, { status: 403 });
  }

  const q = request.nextUrl.searchParams.get('q') || '';
  const allowedCategories = getAllowedSearchCategories(session.admin.role);
  const results = await runPlatformGlobalSearch(q, allowedCategories, session.admin);

  return NextResponse.json(
    { results },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
