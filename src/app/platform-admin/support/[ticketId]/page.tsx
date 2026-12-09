import { notFound } from 'next/navigation';
import { requirePlatformAdminPageAccess } from '@/lib/platform-admin/page-guard';
import { fetchSupportDeskTicketDetail } from '@/lib/platform-admin/support-desk';
import { ControlCentreShell } from '@/components/platform-admin/control-centre-shell';
import { SupportTicketDetailView } from '@/components/platform-admin/support-ticket-detail-view';

export const dynamic = 'force-dynamic';

export default async function PlatformAdminSupportTicketPage({
  params,
}: {
  params: Promise<{ ticketId: string }>;
}) {
  const guard = await requirePlatformAdminPageAccess('support');
  if (!guard.allowed) {
    return guard.fallback;
  }

  const { admin } = guard;
  const { ticketId } = await params;
  const ticket = await fetchSupportDeskTicketDetail(ticketId);
  if (!ticket) {
    notFound();
  }

  return (
    <ControlCentreShell
      activeSection="support"
      adminEmail={admin.email}
      adminName={admin.displayName}
      adminRole={admin.role}
      adminSource={admin.source}
      aal={admin.aal}
      mfaVerified={admin.mfaVerified}
      sessionExpiresAt={admin.sessionExpiresAt}
      alertBadgeCounts={{}}
    >
      <SupportTicketDetailView ticket={ticket} currentAdminEmail={admin.email} />
    </ControlCentreShell>
  );
}
