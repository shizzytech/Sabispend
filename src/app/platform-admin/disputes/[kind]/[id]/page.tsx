import { notFound } from 'next/navigation';
import { requirePlatformAdminPageAccess } from '@/lib/platform-admin/page-guard';
import { fetchDisputeInvestigationDetail } from '@/lib/platform-admin/disputes-ops';
import { ControlCentreShell } from '@/components/platform-admin/control-centre-shell';
import { DisputeInvestigationView } from '@/components/platform-admin/dispute-investigation-view';

export const dynamic = 'force-dynamic';

export default async function PlatformAdminDisputeDetailPage({
  params,
}: {
  params: Promise<{ kind: string; id: string }>;
}) {
  const guard = await requirePlatformAdminPageAccess('disputes');
  if (!guard.allowed) {
    return guard.fallback;
  }

  const { admin } = guard;
  const { kind, id } = await params;
  if (kind !== 'default' && kind !== 'case') {
    notFound();
  }

  const detail = await fetchDisputeInvestigationDetail(kind, id);
  if (!detail) {
    notFound();
  }

  return (
    <ControlCentreShell
      activeSection="disputes"
      adminEmail={admin.email}
      adminName={admin.displayName}
      adminRole={admin.role}
      adminSource={admin.source}
      aal={admin.aal}
      mfaVerified={admin.mfaVerified}
      sessionExpiresAt={admin.sessionExpiresAt}
      alertBadgeCounts={{}}
    >
      <DisputeInvestigationView detail={detail} adminRole={admin.role} />
    </ControlCentreShell>
  );
}
