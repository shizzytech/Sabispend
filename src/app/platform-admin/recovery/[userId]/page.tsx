import { notFound } from 'next/navigation';
import { requirePlatformAdminPageAccess } from '@/lib/platform-admin/page-guard';
import { fetchIdentityRecoveryInvestigation } from '@/lib/platform-admin/identity-recovery';
import { ControlCentreShell } from '@/components/platform-admin/control-centre-shell';
import { IdentityInvestigationView } from '@/components/platform-admin/identity-investigation-view';

export const dynamic = 'force-dynamic';

export default async function PlatformAdminRecoveryInvestigationPage({
  params,
}: {
  params: Promise<{ userId: string }>;
}) {
  const guard = await requirePlatformAdminPageAccess('recovery');
  if (!guard.allowed) {
    return guard.fallback;
  }

  const { admin } = guard;
  const { userId } = await params;
  const detail = await fetchIdentityRecoveryInvestigation(userId);
  if (!detail) {
    notFound();
  }

  return (
    <ControlCentreShell
      activeSection="recovery"
      adminEmail={admin.email}
      adminName={admin.displayName}
      adminRole={admin.role}
      adminSource={admin.source}
      aal={admin.aal}
      mfaVerified={admin.mfaVerified}
      sessionExpiresAt={admin.sessionExpiresAt}
      alertBadgeCounts={{}}
    >
      <IdentityInvestigationView detail={detail} adminRole={admin.role} />
    </ControlCentreShell>
  );
}
