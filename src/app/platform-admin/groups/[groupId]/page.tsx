import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ArrowLeft, ExternalLink, Layers, ShieldAlert } from 'lucide-react';
import { getPlatformAdminSession } from '@/lib/platform-admin/auth';
import { fetchPlatformGroupDetail } from '@/lib/platform-admin/member-detail';
import { ControlCentreShell } from '@/components/platform-admin/control-centre-shell';

export const dynamic = 'force-dynamic';

export default async function PlatformAdminGroupPage({
  params,
}: {
  params: Promise<{ groupId: string }>;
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
              Your account is not authorized to inspect platform group profiles.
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

  const { groupId } = await params;
  const group = await fetchPlatformGroupDetail(groupId);
  if (!group) {
    notFound();
  }

  return (
    <ControlCentreShell
      activeSection="groups"
      adminEmail={session.admin.email}
      adminName={session.admin.displayName}
      adminRole={session.admin.role}
      adminSource={session.admin.source}
      alertBadgeCounts={{}}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button asChild variant="link" className="p-0 h-auto text-muted-foreground">
            <Link href="/platform-admin?section=groups">
              <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
              Back to Group Management
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={`/groups/${group.id}`}>
              Open Member View
              <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center gap-2">
              <Layers className="h-5 w-5 text-primary" />
              <CardTitle className="font-headline text-2xl">{group.name}</CardTitle>
              <Badge variant="outline">{group.groupKind}</Badge>
              {group.openDefaultsCount > 0 && (
                <Badge variant="destructive">
                  {group.openDefaultsCount} Open Default(s)
                </Badge>
              )}
            </div>
            <CardDescription className="font-mono text-xs">
              Group ID: {group.id} • Owner: {group.ownerName}
              {group.ownerIsGuest ? ' (Guest)' : ''} • Created{' '}
              {new Date(group.createdAt).toLocaleDateString()}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            {group.cycle && (
              <div className="rounded-lg border p-3.5 space-y-1 text-xs">
                <p className="font-semibold text-sm">Rotational Cycle</p>
                <p>Status: {group.cycle.status}</p>
                <p>Contribution: ₦{group.cycle.contributionAmount.toLocaleString()} ({group.cycle.frequency})</p>
                <p>
                  Round: {group.cycle.currentRound || 1} / {group.cycle.totalRounds || '—'}
                </p>
              </div>
            )}
            {group.savingsPlan && (
              <div className="rounded-lg border p-3.5 space-y-1 text-xs">
                <p className="font-semibold text-sm">Savings Plan</p>
                <p>Status: {group.savingsPlan.status}</p>
                <p>Amount: ₦{group.savingsPlan.contributionAmount.toLocaleString()} ({group.savingsPlan.frequency})</p>
                <p>Custody: {group.savingsPlan.custodyMode}</p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Group Members ({group.members.length})</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Member</TableHead>
                  <TableHead>Account Type</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Joined</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {group.members.map((m) => (
                  <TableRow key={m.userId}>
                    <TableCell>
                      <p className="text-sm font-medium">{m.displayName}</p>
                      <p className="text-xs text-muted-foreground font-mono">
                        {m.maskedPhone || 'No phone'}
                      </p>
                    </TableCell>
                    <TableCell>
                      <Badge variant={m.accountType === 'Registered' ? 'default' : 'secondary'}>
                        {m.accountType}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant={m.role === 'Admin' ? 'default' : 'outline'}>{m.role}</Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {m.joinedAt ? new Date(m.joinedAt).toLocaleDateString() : '—'}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button asChild size="sm" variant="outline">
                        <Link href={`/platform-admin/users/${m.userId}`}>View Member</Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </ControlCentreShell>
  );
}
