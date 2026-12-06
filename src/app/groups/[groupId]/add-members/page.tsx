import Header from "@/components/header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import Link from "next/link";
import { Share2, UserPlus, ArrowRight, RefreshCw } from "lucide-react";
import { notFound } from "next/navigation";
import { requireAuthUser } from "@/lib/auth/require-user";
import { isGroupAdmin } from "@/lib/auth/group-admin";
import { createClient } from "@/lib/supabase/server";
import { revokeDirectInvite, regenerateCommunityInvite } from "@/app/actions";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { unstable_noStore as noStore } from 'next/cache';
import { headers } from 'next/headers';
import { InviteMemberForm } from "@/components/invite-member-form";
import { GroupInviteSelector, type GroupOption } from "@/components/group-invite-selector";

async function getRequestBaseUrl(): Promise<string> {
  const headersList = await headers();
  const rawHost = headersList.get('x-forwarded-host') || headersList.get('host');
  const host = rawHost?.split(',')[0].trim();
  if (!host) {
    return process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:9002';
  }
  const rawProto = headersList.get('x-forwarded-proto')?.split(',')[0].trim();
  const isLocalHost = host.startsWith('localhost') || host.startsWith('127.0.0.1');
  const protocol = rawProto || (isLocalHost ? 'http' : 'https');
  return `${protocol}://${host}`;
}


const getInitials = (name: string | null) => {
    return name?.split(' ').map(n => n[0]).join('') || 'U';
};

export default async function AddMembersPage({ params }: { params: { groupId: string } }) {
  noStore();
  const authUser = await requireAuthUser();
  const supabase = createClient();

  const { data: user } = await supabase
    .from('users')
    .select('id, display_name')
    .eq('auth_id', authUser.id)
    .single();

  if (!user) {
    notFound();
  }

  const inviterName = user.display_name?.split(' ')[0] || 'A friend';

  const { data: group, error: groupError } = await supabase
    .from('groups')
    .select('id, name')
    .eq('id', params.groupId)
    .single();

  if (groupError || !group) {
    notFound();
  }

  const hasAdminPermission = await isGroupAdmin(supabase, group.id, user.id);
  if (!hasAdminPermission) {
    notFound();
  }

  const managedGroupsMap = new Map<string, GroupOption>();
  const [{ data: ownedGroups }, { data: adminMemberships }] = await Promise.all([
    supabase
      .from('groups')
      .select('id, name, group_members(count)')
      .eq('owner_id', user.id)
      .order('created_at', { ascending: false }),
    supabase
      .from('group_members')
      .select('groups (id, name, group_members(count))')
      .eq('user_id', user.id)
      .eq('role', 'owner'),
  ]);

  ownedGroups?.forEach((g) => {
    const memberCount = (g.group_members?.[0] as { count?: number } | undefined)?.count ?? 0;
    managedGroupsMap.set(g.id, { id: g.id, name: g.name, memberCount });
  });

  adminMemberships?.forEach((m) => {
    const g = m.groups as unknown as {
      id: string;
      name: string;
      group_members?: { count?: number }[];
    } | null;
    if (g?.id) {
      const memberCount = g.group_members?.[0]?.count ?? 0;
      managedGroupsMap.set(g.id, { id: g.id, name: g.name, memberCount });
    }
  });

  const managedGroups = Array.from(managedGroupsMap.values());
  
  const { data: communityInvite } = await supabase
    .from('invites')
    .select('token')
    .eq('group_id', group.id)
    .eq('invite_type', 'group')
    .eq('status', 'active')
    .maybeSingle();

  const { data: joinedMembersData } = await supabase
    .from('group_members')
    .select('role, users (id, display_name, avatar_url)')
    .eq('group_id', params.groupId);

  const { data: pendingInvitesData } = await supabase
    .from('invites')
    .select('token, role, status, invited_phone_number, users:target_user_id(id, display_name, avatar_url)')
    .eq('group_id', params.groupId)
    .eq('invite_type', 'direct')
    .in('status', ['active', 'declined']);

  const joinedMembers = joinedMembersData?.map(m => ({
    status: 'joined',
    role: m.role,
    ...(m.users || {})
  })) || [];

  const pendingMembers = pendingInvitesData?.map(i => ({
    status: i.status,
    role: i.role,
    invite_token: i.token,
    phone_number: i.invited_phone_number,
    ...(i.users || {})
  })) || [];
  
  const allDisplayMembers = [...joinedMembers, ...pendingMembers];

  const baseUrl = await getRequestBaseUrl();

  const constructWhatsappLink = (token: string | null, phone: string | null) => {
    if (!token) return '';
    const joinUrl = `${baseUrl}/i/${token}`;

    const message = `Hi 👋
${inviterName} added you to “${group.name}” on SabiSpend

This group tracks shared expenses so nobody forgets who owes who.

👉 Join group: ${joinUrl}

You can accept or decline. No signup needed.`;
    
    // Clean the phone number - remove '+', '-', ' ' and other non-digit characters
    const cleanedPhone = phone ? phone.replace(/\D/g, '') : '';
    const waBase = cleanedPhone ? `https://wa.me/${cleanedPhone}` : 'https://wa.me/';

    return `${waBase}?text=${encodeURIComponent(message)}`;
  }
  
  const communityInviteCode = communityInvite?.token || '';
  const communityInviteUrl = `${baseUrl}/i/${communityInviteCode}`;
  const communityInviteMessage = `Hello everyone 👋

We’re using SabiSpend to track shared expenses for ${group.name}
(no confusion, no money issues later).

👉 Join here: ${communityInviteUrl}

Accept if you’re part of this group.
Decline if not.`;
  const communityWhatsappLink = `https://wa.me/?text=${encodeURIComponent(communityInviteMessage)}`;


  return (
    <div className="flex min-h-screen w-full flex-col">
      <Header />
      <main className="flex min-h-[calc(100vh-4rem)] flex-1 flex-col gap-4 bg-background p-4 md:gap-8 md:p-10">
        <div className="mx-auto w-full max-w-2xl">
          <div className="text-center mb-8">
            <p className="text-primary font-medium text-xs uppercase tracking-wider mb-1">
              Add Members to Your Contribution Group
            </p>
            <h1 className="font-headline text-3xl md:text-4xl">{group.name}</h1>
            <p className="text-muted-foreground mt-2">
              First, select the group you want to invite members to.
            </p>
          </div>

          <GroupInviteSelector groups={managedGroups} currentGroupId={group.id} />

          <Card className="mb-6">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><UserPlus /> Invite One Person</CardTitle>
              <CardDescription>Generate a unique, single-use invite link for <strong>{group.name}</strong>. You can set their role and when the link expires.</CardDescription>
            </CardHeader>
            <CardContent>
              <InviteMemberForm key={group.id} groupId={group.id} groupName={group.name} />
            </CardContent>
          </Card>

          <div className="relative my-6">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-background px-2 text-muted-foreground">Or</span>
            </div>
          </div>

          <Card className="mb-6">
             <CardHeader>
                <CardTitle className="flex items-center gap-2"><Share2 /> Group & Broadcast Invite</CardTitle>
                <CardDescription>Selected group: <strong>{group.name}</strong>. Use this permanent link for large groups or when you don't have phone numbers (e.g. WhatsApp community, church group). It does not expire.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                  <p className="text-sm font-mono p-2 rounded-md bg-muted text-muted-foreground w-full overflow-x-auto">
                      {communityInviteUrl}
                  </p>
                  <Button variant="outline" asChild className="w-full sm:w-auto flex-shrink-0" disabled={!communityInviteCode}>
                      <Link href={communityWhatsappLink} target="_blank">
                          <Share2 className="mr-2 h-4 w-4" />
                          Share to Community
                      </Link>
                  </Button>
              </div>
              <div className="border-t pt-4">
                <form action={regenerateCommunityInvite} className="flex items-center justify-between">
                    <div>
                        <p className="text-sm font-medium">Revoke this link</p>
                        <p className="text-xs text-muted-foreground">If this link is being misused, you can revoke it and generate a new one.</p>
                    </div>
                    <Input type="hidden" name="groupId" value={group.id} />
                    <Button variant="destructive" type="submit">
                        <RefreshCw className="mr-2 h-4 w-4" />
                        Regenerate
                    </Button>
                </form>
              </div>
            </CardContent>
          </Card>

           {allDisplayMembers && allDisplayMembers.length > 0 && (
            <Card className="mb-6">
              <CardHeader>
                <CardTitle>Members</CardTitle>
                <CardDescription>Members and pending invitations for {group.name}.</CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="space-y-3">
                  {allDisplayMembers.map(member => (
                    <li key={(member as any).id || (member as any).invite_token} className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <Avatar className="h-9 w-9">
                          <AvatarImage src={(member as any).avatar_url || undefined} />
                          <AvatarFallback>{getInitials((member as any).display_name)}</AvatarFallback>
                        </Avatar>
                        <div className="flex items-center gap-2">
                            <p className="font-medium">{(member as any).display_name || 'Invited Member'}</p>
                             {member.role === 'owner' && <Badge variant="outline">Admin</Badge>}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {member.status === 'active' && (member as any).invite_token && (
                            <>
                                <Badge variant="outline">Pending</Badge>
                                <Button variant="outline" size="sm" asChild>
                                    <Link href={constructWhatsappLink((member as any).invite_token, (member as any).phone_number)} target="_blank">
                                        <Share2 className="mr-2 h-4 w-4"/>
                                        Share
                                    </Link>
                                </Button>
                                <form action={revokeDirectInvite}>
                                    <Input type="hidden" name="token" value={(member as any).invite_token} />
                                    <Input type="hidden" name="groupId" value={group.id} />
                                    <Button variant="ghost" size="sm" type="submit" className="text-destructive hover:bg-destructive/10 hover:text-destructive">
                                        Revoke
                                    </Button>
                                </form>
                            </>
                        )}
                        {member.status === 'joined' && member.role !== 'owner' && <Badge variant="secondary">Joined</Badge>}
                        {member.status === 'declined' && <Badge variant="destructive">Declined</Badge>}
                      </div>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
          
          <div className="mt-8 flex justify-end">
             <Button asChild>
                <Link href={`/groups/${group.id}`}>
                    Go to Group <ArrowRight className="ml-2 h-4 w-4" />
                </Link>
            </Button>
          </div>
        </div>
      </main>
    </div>
  );
}
