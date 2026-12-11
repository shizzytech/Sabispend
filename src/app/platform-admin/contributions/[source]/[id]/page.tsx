import { notFound } from 'next/navigation';
import { requirePlatformAdminPageAccess } from '@/lib/platform-admin/page-guard';
import { adminFinancial } from '@/lib/platform-admin/service-layer';
import { ControlCentreShell } from '@/components/platform-admin/control-centre-shell';
import { FinancialInvestigationView } from '@/components/platform-admin/financial-investigation-view';

export const dynamic = 'force-dynamic';

export default async function PlatformAdminFinancialInvestigationPage({
  params,
}: {
  params: Promise<{ source: string; id: string }>;
}) {
  const guard = await requirePlatformAdminPageAccess('contributions');
  if (!guard.allowed) {
    return guard.fallback;
  }

  const { admin } = guard;
  const { source, id } = await params;
  if (source !== 'rotational' && source !== 'savings') {
    notFound();
  }

  const detail = await adminFinancial.getContributionInvestigation(source, id, { admin });
  if (!detail) {
    notFound();
  }

  return (
    <ControlCentreShell
      activeSection="contributions"
      adminEmail={admin.email}
      adminName={admin.displayName}
      adminRole={admin.role}
      adminSource={admin.source}
      aal={admin.aal}
      mfaVerified={admin.mfaVerified}
      sessionExpiresAt={admin.sessionExpiresAt}
      alertBadgeCounts={{}}
    >
      <FinancialInvestigationView detail={detail} adminRole={admin.role} />
    </ControlCentreShell>
  );
}
