import Header from "@/components/header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import Link from "next/link";
import { Share2, UserPlus, ArrowRight, RefreshCw } from "lucide-react";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/require-user";
import { createClient } from "@/lib/supabase/server";
import { inviteMember, revokeDirectInvite, regenerateCommunityInvite } from "@/app/actions";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { unstable_noStore as noStore } from 'next/cache';
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";


const getInitials = (name: string | null) => {
    return name?.split(' ').map(n => n[0]).join('') || 'U';
};

export default async function AddMembersPage({ params }: { params: { groupId: string } }) {
  noStore();
  const user = await requireUser();
  const supabase = createClient();

  const { data: participant } = await supabase
    .from('participants')
    .select('display_name')
    .eq('user_id', user.id)
    .single();

  const inviterName = participant?.display_name?.split(' ')[0] || 'A friend';

  const { data: group, error: groupError } = await supabase
    .from('groups')
    .select('id, name')
    .eq('id', params.groupId)
    .single();

  if (groupError || !group) {
    notFound();
  }
  
  const { data: communityInvite } = await supabase
    .from('invites')
    .select('token')
    .eq('group_id', group.id)
    .eq('invite_type', 'group')
    .eq('status', 'active')
    .maybeSingle();

  const { data: joinedMembersData } = await supabase
    .from('group_members')
    .select('role, participants (id, display_name, avatar_url)')
    .eq('group_id', params.groupId);

  const { data: pendingInvitesData } = await supabase
    .from('invites')
    .select('token, role, status, participants!invites_target_participant_id_fkey(id, display_name, avatar_url)')
    .eq('group_id', params.groupId)
    .eq('invite_type', 'direct')
    .in('status', ['active', 'declined']);

  const joinedMembers = joinedMembersData?.map(m => ({
    status: 'joined',
    role: m.role,
    ...(m.participants || {})
  })) || [];

  const pendingMembers = pendingInvitesData?.map(i => ({
    status: i.status,
    role: i.role,
    invite_token: i.token,
    ...(i.participants || {})
  })) || [];
  
  const allDisplayMembers = [...joinedMembers, ...pendingMembers];

  const constructWhatsappLink = (token: string | null) => {
    if (!token) return '';
    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:9002';
    const joinUrl = `${baseUrl}/i/${token}`;

    const message = `Hi 👋
${inviterName} added you to “${group.name}” on SabiSpend

This group tracks shared expenses so nobody forgets who owes who.

👉 Join group: ${joinUrl}

You can accept or decline. No signup needed.`;
    return `https://wa.me/?text=${encodeURIComponent(message)}`;
  }
  
  const communityInviteCode = communityInvite?.token || '';
  const communityInviteMessage = `Hello everyone 👋

We’re using SabiSpend to track shared expenses for ${group.name}
(no confusion, no money issues later).

👉 Join here: ${process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:9002'}/i/${communityInviteCode}

Accept if you’re part of this group.
Decline if not.`;
  const communityWhatsappLink = `https://wa.me/?text=${encodeURIComponent(communityInviteMessage)}`;


  return (
    <div className="flex min-h-screen w-full flex-col">
      <Header />
      <main className="flex min-h-[calc(100vh-4rem)] flex-1 flex-col gap-4 bg-background p-4 md:gap-8 md:p-10">
        <div className="mx-auto w-full max-w-2xl">
          <div className="text-center mb-8">
            <p className="text-primary font-medium">Step 2 of 2</p>
            <h1 className="font-headline text-3xl md:text-4xl">Add Members to "{group.name}"</h1>
            <p className="text-muted-foreground mt-2">Once they join, members can add and share expenses.</p>
          </div>

          <Card className="mb-6">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><UserPlus /> Invite One Person</CardTitle>
              <CardDescription>Generate a unique, single-use invite link for one person. You can set their role and when the link expires.</CardDescription>
            </CardHeader>
            <CardContent>
              <form action={inviteMember} className="space-y-6">
                <div className="grid sm:grid-cols-2 gap-4">
                    <div className="space-y-2">
                        <Label htmlFor="name">Full Name</Label>
                        <Input id="name" name="name" placeholder="e.g. Ada" required />
                    </div>
                     <div className="space-y-2">
                        <Label htmlFor="phone">Phone Number</Label>
                        <Input id="phone" name="phone" type="tel" placeholder="+234 801 234 5678" required />
                    </div>
                </div>
                
                <div className="space-y-3">
                    <Label>Role</Label>
                    <RadioGroup name="role" defaultValue="member" className="flex gap-4">
                        <div className="flex items-center space-x-2">
                            <RadioGroupItem value="member" id="role-member" />
                            <Label htmlFor="role-member" className="font-normal">Member</Label>
                        </div>
                        <div className="flex items-center space-x-2">
                            <RadioGroupItem value="owner" id="role-admin" />
                            <Label htmlFor="role-admin" className="font-normal">Admin</Label>
                        </div>
                    </RadioGroup>
                </div>

                <div className="space-y-3">
                    <Label>Link Expiry</Label>
                    <RadioGroup name="expiry" defaultValue="168" className="flex gap-4">
                        <div className="flex items-center space-x-2">
                            <RadioGroupItem value="24" id="expiry-24h" />
                            <Label htmlFor="expiry-24h" className="font-normal">24 hours</Label>
                        </div>
                        <div className="flex items-center space-x-2">
                            <RadioGroupItem value="168" id="expiry-7d" />
                            <Label htmlFor="expiry-7d" className="font-normal">7 days</Label>
                        </div>
                        <div className="flex items-center space-x-2">
                            <RadioGroupItem value="never" id="expiry-never" />
                            <Label htmlFor="expiry-never" className="font-normal">Never</Label>
                        </div>
                    </RadioGroup>
                </div>
                
                <Input type="hidden" name="groupId" value={group.id} />
                <Button type="submit" className="w-full">Generate Invite</Button>
              </form>
            </CardContent>
          </Card>
          
           {allDisplayMembers && allDisplayMembers.length > 0 && (
            <Card className="mb-6">
              <CardHeader>
                <CardTitle>Members</CardTitle>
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
                                    <Link href={constructWhatsappLink((member as any).invite_token)} target="_blank">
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

          <div className="relative my-6">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-background px-2 text-muted-foreground">Or</span>
            </div>
          </div>

          <Card>
             <CardHeader>
                <CardTitle className="flex items-center gap-2"><Share2 /> Group & Broadcast Invite</CardTitle>
                <CardDescription>Use this permanent link for large groups or when you don't have phone numbers (e.g. WhatsApp community, church group). It does not expire.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                  <p className="text-sm font-mono p-2 rounded-md bg-muted text-muted-foreground w-full overflow-x-auto">
                      {`${process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:9002'}/i/${communityInviteCode}`}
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
