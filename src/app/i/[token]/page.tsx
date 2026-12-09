
import { createClient } from '@/lib/supabase/server';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import Link from 'next/link';
import { InviteFlow } from '@/components/invite-flow';
import { JoinGroupForm } from '@/components/join-group-form';
import { getPlatformConfig } from '@/lib/platform-config/service';

export default async function UniversalInvitePage({ params }: { params: { token: string } }) {
  const supabase = createClient();
  const { token } = params;
  const { config: platformConfig } = await getPlatformConfig();

  if (
    platformConfig.maintenance.enabled ||
    platformConfig.maintenance.restrictedFeatures.includes('group_invitations')
  ) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4 text-center">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>Invitations Temporarily Paused</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              {platformConfig.maintenance.message}
            </p>
            <Button asChild className="w-full">
              <Link href="/">Go to Homepage</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // --- Check for an invite in the invites table ---
  const { data: invite } = await supabase
    .from('invites')
    .select('*')
    .eq('token', token)
    .maybeSingle();

  if (!invite) {
    return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4 text-center">
            <Card className="w-full max-w-sm">
                <CardHeader>
                    <CardTitle>This link doesn’t look right</CardTitle>
                </CardHeader>
                <CardContent>
                    <p className="text-muted-foreground">
                        It may be broken or already used. Ask the person who invited you to resend it.
                    </p>
                    <Button asChild className="mt-6 w-full">
                        <Link href="/">Go to Homepage</Link>
                    </Button>
                </CardContent>
            </Card>
        </div>
      );
  }

  // Handle expired invites
  if (invite.expires_at && new Date(invite.expires_at) < new Date()) {
      await supabase.from('invites').update({ status: 'expired' }).eq('id', invite.id);
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4 text-center">
            <Card className="w-full max-w-sm">
                <CardHeader>
                    <CardTitle>This invite has expired</CardTitle>
                </CardHeader>
                <CardContent>
                    <p className="text-muted-foreground">
                        The invite link for {invite.group_name || 'the group'} is no longer active.
                    </p>
                    <p className="text-sm mt-4">Ask the group admin to resend a new invite.</p>
                </CardContent>
            </Card>
        </div>
      );
    }
  
  // Handle already used / inactive direct invites without reopening the invite
  if (invite.status !== 'active') {
      const isAccepted = invite.status === 'accepted';
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4 text-center">
            <Card className="w-full max-w-md">
                <CardHeader>
                    <CardTitle>
                      {isAccepted ? 'This invitation has already been accepted' : 'This invite is no longer active'}
                    </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                    <p className="text-sm text-muted-foreground">
                        {isAccepted
                          ? 'This invitation has already been accepted. If you are trying to access your existing SabiSpend account on this device, recover your account here.'
                          : `This invitation has already been ${invite.status}.`}
                    </p>
                    <div className="flex flex-col gap-2 pt-2">
                        {isAccepted && (
                          <Button asChild className="w-full">
                              <Link href="/login?mode=recover">Recover Your Account</Link>
                          </Button>
                        )}
                        <Button asChild variant={isAccepted ? 'outline' : 'default'} className="w-full">
                            <Link href="/dashboard">Go to Dashboard</Link>
                        </Button>
                    </div>
                </CardContent>
            </Card>
        </div>
      );
    }

  // --- Direct Invite Flow ---
  if (invite.invite_type === 'direct') {
    if (!platformConfig.invitations.allowDirectInvitations) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4 text-center">
          <Card className="w-full max-w-md">
            <CardHeader>
              <CardTitle>Direct Invitations Disabled</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">
                Direct invitation onboarding is currently disabled by platform administration.
              </p>
            </CardContent>
          </Card>
        </div>
      );
    }
    return (
        <InviteFlow 
            token={token}
            groupName={invite.group_name || 'a group'}
            inviterName={invite.inviter_name || 'A friend'}
        />
    );
  }

  // --- Group Invite Flow ---
  if (invite.invite_type === 'group') {
    if (!platformConfig.invitations.allowReusableGroupInvitations) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4 text-center">
          <Card className="w-full max-w-md">
            <CardHeader>
              <CardTitle>Group Invitations Disabled</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">
                Reusable group invitation links are currently disabled by platform administration.
              </p>
            </CardContent>
          </Card>
        </div>
      );
    }
    const { count: memberCount } = await supabase
      .from('group_members')
      .select('*', { count: 'exact', head: true })
      .eq('group_id', invite.group_id);

    const groupInfo = {
        id: invite.group_id,
        name: invite.group_name || 'A group',
        creatorName: invite.inviter_name || 'A user',
        memberCount: memberCount || 0,
        token: token,
    };

    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4">
        <JoinGroupForm group={groupInfo} />
      </div>
    );
  }

  // Fallback for invalid invite type
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4 text-center">
        <Card className="w-full max-w-sm">
            <CardHeader>
                <CardTitle>Invalid Invite Type</CardTitle>
            </CardHeader>
            <CardContent>
                <p className="text-muted-foreground">This invite link is not configured correctly.</p>
            </CardContent>
        </Card>
    </div>
  );
}

    