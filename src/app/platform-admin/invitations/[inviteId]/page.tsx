import { notFound } from 'next/navigation';
import { requirePlatformAdminPageAccess } from '@/lib/platform-admin/page-guard';
import { adminInvitations } from '@/lib/platform-admin/service-layer';
import { ControlCentreShell } from '@/components/platform-admin/control-centre-shell';
import { InvitationDetailView } from '@/components/platform-admin/invitation-detail-view';

export const dynamic = 'force-dynamic';

export default async function PlatformAdminInvitationDetailPage({
  params,
}: {
  params: Promise<{ inviteId: string }>;
}) {
  const guard = await requirePlatformAdminPageAccess('invitations');
  if (!guard.allowed) {
    return guard.fallback;
  }

  const { admin } = guard;
  const { inviteId } = await params;
  const detail = await adminInvitations.getDetail(inviteId, { admin });
  if (!detail) {
    notFound();
  }

  return (
    <ControlCentreShell
      activeSection="invitations"
      adminEmail={admin.email}
      adminName={admin.displayName}
      adminRole={admin.role}
      adminSource={admin.source}
      aal={admin.aal}
      mfaVerified={admin.mfaVerified}
      sessionExpiresAt={admin.sessionExpiresAt}
      alertBadgeCounts={{}}
    >
      <InvitationDetailView detail={detail} adminRole={admin.role} />
    </ControlCentreShell>
  );
}
