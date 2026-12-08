import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ShieldAlert, Lock, ArrowLeft } from 'lucide-react';
import { getPlatformAdminSession } from '@/lib/platform-admin/auth';
import {
  CONTROL_CENTRE_SECTIONS,
  fetchPlatformControlCentreSnapshot,
  type ControlCentreSection,
} from '@/lib/platform-admin/data';
import { ControlCentreShell } from '@/components/platform-admin/control-centre-shell';
import { OverviewDashboard } from '@/components/platform-admin/overview-dashboard';
import { OperationalSections } from '@/components/platform-admin/operational-sections';

export const dynamic = 'force-dynamic';

export default async function PlatformAdminPage({
  searchParams,
}: {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const session = await getPlatformAdminSession();

  if (session.status === 'unauthenticated') {
    redirect('/login');
  }

  if (session.status === 'forbidden') {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <Card className="max-w-lg w-full bg-slate-900 border-slate-800 text-slate-100">
          <CardHeader className="text-center items-center space-y-3">
            <div className="h-12 w-12 rounded-full bg-destructive/15 text-destructive flex items-center justify-center">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <CardTitle className="font-headline text-2xl">
              Restricted: Platform Control Centre
            </CardTitle>
            <CardDescription className="text-slate-400">
              Signed in as <strong className="text-slate-200">{session.email || 'Authenticated User'}</strong>, which is not authorized for platform-level administration.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm text-slate-300">
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5 space-y-1.5 text-xs">
              <p className="font-medium text-slate-200 flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-amber-400" />
                Separate Permission Boundary
              </p>
              <p className="text-slate-400">
                Creating or administering groups does not grant Platform Control Centre access. An authorized super admin must add your Supabase Auth email or ID via <code>PLATFORM_ADMIN_EMAILS</code> / <code>platform_admins</code>.
              </p>
            </div>
            <Button asChild variant="outline" className="w-full border-slate-700 bg-slate-900 text-slate-100 hover:bg-slate-800">
              <Link href="/dashboard">
                <ArrowLeft className="mr-2 h-4 w-4" />
                Return to Member Dashboard
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const resolvedParams = searchParams ? await searchParams : {};
  const rawSection = typeof resolvedParams.section === 'string' ? resolvedParams.section : 'overview';
  const activeSection: ControlCentreSection = CONTROL_CENTRE_SECTIONS.includes(
    rawSection as ControlCentreSection
  )
    ? (rawSection as ControlCentreSection)
    : 'overview';
  const initialQuery = typeof resolvedParams.q === 'string' ? resolvedParams.q : '';
  const initialFilter = typeof resolvedParams.filter === 'string' ? resolvedParams.filter : 'all';

  const snapshot = await fetchPlatformControlCentreSnapshot();

  const alertBadgeCounts: Partial<Record<ControlCentreSection, number>> = {
    contributions:
      snapshot.overview.pendingContributionsCount + snapshot.overview.pendingPayoutsCount,
    disputes: snapshot.overview.unresolvedDisputesCount,
    support: snapshot.overview.openSupportTicketsCount,
    recovery: snapshot.recovery.duplicatePhoneClusters.length,
  };

  return (
    <ControlCentreShell
      activeSection={activeSection}
      adminEmail={session.admin.email}
      adminName={session.admin.displayName}
      adminRole={session.admin.role}
      adminSource={session.admin.source}
      alertBadgeCounts={alertBadgeCounts}
    >
      {activeSection === 'overview' ? (
        <OverviewDashboard
          overview={snapshot.overview}
          alerts={snapshot.alerts}
          recentActivity={snapshot.recentActivity}
        />
      ) : (
        <OperationalSections
          section={activeSection}
          snapshot={snapshot}
          adminRole={session.admin.role}
          initialQuery={initialQuery}
          initialFilter={initialFilter}
        />
      )}
    </ControlCentreShell>
  );
}
