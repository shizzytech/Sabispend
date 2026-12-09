import { notFound } from 'next/navigation';
import { requirePlatformAdminPageAccess } from '@/lib/platform-admin/page-guard';
import { fetchPlatformMemberDetail } from '@/lib/platform-admin/member-detail';
import { ControlCentreShell } from '@/components/platform-admin/control-centre-shell';
import { MemberProfileView } from '@/components/platform-admin/member-profile-view';

export const dynamic = 'force-dynamic';

export default async function PlatformAdminMemberPage({
  params,
}: {
  params: Promise<{ userId: string }>;
}) {
  const guard = await requirePlatformAdminPageAccess('users');
  if (!guard.allowed) {
    return guard.fallback;
  }

  const { admin } = guard;
  const { userId } = await params;
  const member = await fetchPlatformMemberDetail(userId);
  if (!member) {
    notFound();
  }

  return (
    <ControlCentreShell
      activeSection="users"
      adminEmail={admin.email}
      adminName={admin.displayName}
      adminRole={admin.role}
      adminSource={admin.source}
      aal={admin.aal}
      mfaVerified={admin.mfaVerified}
      sessionExpiresAt={admin.sessionExpiresAt}
      alertBadgeCounts={{}}
    >
      <MemberProfileView member={member} adminRole={admin.role} />
    </ControlCentreShell>
  );
}
