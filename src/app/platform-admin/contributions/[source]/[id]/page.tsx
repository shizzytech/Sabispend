import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ArrowLeft, ShieldAlert } from 'lucide-react';
import { getPlatformAdminSession } from '@/lib/platform-admin/auth';
import { fetchFinancialInvestigationDetail } from '@/lib/platform-admin/financial-ops';
import { ControlCentreShell } from '@/components/platform-admin/control-centre-shell';
import { FinancialInvestigationView } from '@/components/platform-admin/financial-investigation-view';

export const dynamic = 'force-dynamic';

export default async function PlatformAdminFinancialInvestigationPage({
  params,
}: {
  params: Promise<{ source: string; id: string }>;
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
              Your account is not authorized to access Financial Operations.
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

  const { source, id } = await params;
  if (source !== 'rotational' && source !== 'savings') {
    notFound();
  }

  const detail = await fetchFinancialInvestigationDetail(source, id);
  if (!detail) {
    notFound();
  }

  return (
    <ControlCentreShell
      activeSection="contributions"
      adminEmail={session.admin.email}
      adminName={session.admin.displayName}
      adminRole={session.admin.role}
      adminSource={session.admin.source}
      alertBadgeCounts={{}}
    >
      <FinancialInvestigationView detail={detail} adminRole={session.admin.role} />
    </ControlCentreShell>
  );
}

