import { NextResponse, type NextRequest } from 'next/server';
import { getPlatformAdminSession } from '@/lib/platform-admin/auth';
import { runPlatformGlobalSearch } from '@/lib/platform-admin/search';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const session = await getPlatformAdminSession();
  if (session.status === 'unauthenticated') {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  if (session.status === 'forbidden') {
    return NextResponse.json({ error: 'Platform admin access required.' }, { status: 403 });
  }

  const q = request.nextUrl.searchParams.get('q') || '';
  const results = await runPlatformGlobalSearch(q);

  return NextResponse.json(
    { results },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
