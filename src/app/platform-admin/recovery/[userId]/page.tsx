import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ArrowLeft, ShieldAlert } from 'lucide-react';
import { getPlatformAdminSession } from '@/lib/platform-admin/auth';
import { fetchIdentityRecoveryInvestigation } from '@/lib/platform-admin/identity-recovery';
import { ControlCentreShell } from '@/components/platform-admin/control-centre-shell';
import { IdentityInvestigationView } from '@/components/platform-admin/identity-investigation-view';

export const dynamic = 'force-dynamic';

export default async function PlatformAdminRecoveryInvestigationPage({
  params,
}: {
  params: Promise<{ userId: string }>;
}) {
  const session = await getPlatformAdminSession();
  if (session.status === 'unauthenticated') {
    redirect('/login');
  }

  if (session.status === 'forbidden') {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <Card className="max-w-md w-full bg-slate-900 border-slate-800 text-slate-100">
          <CardHeader className="text-center items-center">
            <ShieldAlert className="h-10 w-10 text-destructive mb-2" />
            <CardTitle>Restricted: Platform Control Centre</CardTitle>
            <CardDescription className="text-slate-400">
              Your account is not authorized to access Identity &amp; Recovery Management.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline" className="w-full border-slate-700 bg-slate-900">
              <Link href="/dashboard">
                <ArrowLeft className="mr-2 h-4 w-4" />
                Return to Dashboard
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const { userId } = await params;
  const detail = await fetchIdentityRecoveryInvestigation(userId);
  if (!detail) {
    notFound();
  }

  return (
    <ControlCentreShell
      activeSection="recovery"
      adminEmail={session.admin.email}
      adminName={session.admin.displayName}
      adminRole={session.admin.role}
      adminSource={session.admin.source}
      alertBadgeCounts={{}}
    >
      <IdentityInvestigationView detail={detail} adminRole={session.admin.role} />
    </ControlCentreShell>
  );
}
