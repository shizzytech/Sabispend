import { notFound } from 'next/navigation';
import { requirePlatformAdminPageAccess } from '@/lib/platform-admin/page-guard';
import { adminGroups } from '@/lib/platform-admin/service-layer';
import { ControlCentreShell } from '@/components/platform-admin/control-centre-shell';
import { GroupProfileView } from '@/components/platform-admin/group-profile-view';

export const dynamic = 'force-dynamic';

export default async function PlatformAdminGroupPage({
  params,
}: {
  params: Promise<{ groupId: string }>;
}) {
  const guard = await requirePlatformAdminPageAccess('groups');
  if (!guard.allowed) {
    return guard.fallback;
  }

  const { admin } = guard;
  const { groupId } = await params;
  const group = await adminGroups.getProfile(groupId, { admin });
  if (!group) {
    notFound();
  }

  return (
    <ControlCentreShell
      activeSection="groups"
      adminEmail={admin.email}
      adminName={admin.displayName}
      adminRole={admin.role}
      adminSource={admin.source}
      aal={admin.aal}
      mfaVerified={admin.mfaVerified}
      sessionExpiresAt={admin.sessionExpiresAt}
      alertBadgeCounts={{}}
    >
      <GroupProfileView group={group} adminRole={admin.role} />
    </ControlCentreShell>
  );
}
