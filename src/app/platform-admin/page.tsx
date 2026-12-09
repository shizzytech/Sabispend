import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ShieldAlert, Lock, ArrowLeft } from 'lucide-react';
import { requirePlatformAdminPageAccess } from '@/lib/platform-admin/page-guard';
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
  const resolvedParams = searchParams ? await searchParams : {};
  const rawSection = typeof resolvedParams.section === 'string' ? resolvedParams.section : 'overview';
  const activeSection: ControlCentreSection = CONTROL_CENTRE_SECTIONS.includes(
    rawSection as ControlCentreSection
  )
    ? (rawSection as ControlCentreSection)
    : 'overview';

  const guard = await requirePlatformAdminPageAccess(activeSection);
  if (!guard.allowed) {
    return guard.fallback;
  }

  const { admin } = guard;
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
      adminEmail={admin.email}
      adminName={admin.displayName}
      adminRole={admin.role}
      adminSource={admin.source}
      aal={admin.aal}
      mfaVerified={admin.mfaVerified}
      sessionExpiresAt={admin.sessionExpiresAt}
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
          adminRole={admin.role}
          currentAdminEmail={admin.email}
          initialQuery={initialQuery}
          initialFilter={initialFilter}
        />
      )}
    </ControlCentreShell>
  );
}
