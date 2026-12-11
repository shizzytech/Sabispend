import { notFound } from 'next/navigation';
import { requirePlatformAdminPageAccess } from '@/lib/platform-admin/page-guard';
import { adminUsers } from '@/lib/platform-admin/service-layer';
import { ControlCentreShell } from '@/components/platform-admin/control-centre-shell';
import { UserExperienceView } from '@/components/platform-admin/user-experience-view';

export const dynamic = 'force-dynamic';

export default async function PlatformAdminUserExperiencePage({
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
  const diagnostics = await adminUsers.investigateExperience(userId, { admin });

  if (!diagnostics) {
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
      <UserExperienceView diagnostics={diagnostics} adminRole={admin.role} />
    </ControlCentreShell>
  );
}
