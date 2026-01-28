import Header from "@/components/header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import Link from "next/link";
import { Share2, UserPlus, ArrowRight, Copy } from "lucide-react";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/require-user";
import { createClient } from "@/lib/supabase/server";
import { inviteMember } from "@/app/actions";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { unstable_noStore as noStore } from 'next/cache';


const getInitials = (name: string | null) => {
    return name?.split(' ').map(n => n[0]).join('') || 'U';
};

export default async function AddMembersPage({ params }: { params: { groupId: string } }) {
  noStore();
  await requireUser();
  const supabase = createClient();

  const { data: group, error } = await supabase
    .from('groups')
    .select('id, name, invite_code')
    .eq('id', params.groupId)
    .single();

  if (error || !group) {
    notFound();
  }

  const { data: membersData } = await supabase
    .from('group_members')
    .select('status, invite_token, participants (id, display_name, avatar_url)')
    .eq('group_id', params.groupId)

  const members = membersData?.map(m => ({
    status: m.status,
    invite_token: m.invite_token,
    ...(m.participants || {})
  })) || [];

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
              <CardTitle className="flex items-center gap-2"><UserPlus /> Add with Phone Numbers</CardTitle>
              <CardDescription>Add members using their phone numbers. They'll get an SMS invite.</CardDescription>
            </CardHeader>
            <CardContent>
              <form action={inviteMember} className="flex gap-2">
                <Input name="phone" type="tel" placeholder="+234 801 234 5678" required/>
                <Input type="hidden" name="groupId" value={group.id} />
                <Button type="submit">Add</Button>
              </form>
            </CardContent>
          </Card>
          
           {members && members.length > 1 && (
            <Card className="mb-6">
              <CardHeader>
                <CardTitle>Members</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-3">
                  {members.filter(m => m.id).map(member => (
                    <li key={member.id} className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <Avatar className="h-9 w-9">
                          <AvatarImage src={member.avatar_url || undefined} />
                          <AvatarFallback>{getInitials(member.display_name)}</AvatarFallback>
                        </Avatar>
                        <div>
                            <p className="font-medium">{member.display_name || 'Invited Member'}</p>
                            <p className="text-xs text-muted-foreground">{member.status}</p>
                        </div>
                      </div>
                      {member.status === 'pending' && member.invite_token && (
                        <Button variant="outline" size="sm" asChild>
                            <Link href={`https://wa.me/?text=You've been invited to join the group "${group.name}" on SabiSpend. Join here: ${process.env.NEXT_PUBLIC_BASE_URL}/invite/${member.invite_token}`} target="_blank">
                                <Share2 className="mr-2 h-4 w-4"/>
                                Share Invite
                            </Link>
                        </Button>
                      )}
                      {member.status === 'joined' && <Badge variant="secondary">Joined</Badge>}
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
                <CardTitle className="flex items-center gap-2"><Share2 /> Share a Generic Invite Link</CardTitle>
                <CardDescription>Best for WhatsApp. Anyone with the link can join the group.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col sm:flex-row items-center justify-between gap-4">
                <p className="text-sm font-mono p-2 rounded-md bg-muted text-muted-foreground w-full overflow-x-auto">
                    {`${process.env.NEXT_PUBLIC_BASE_URL}/join/${group.invite_code}`}
                </p>
                <Button variant="outline" asChild className="w-full sm:w-auto flex-shrink-0">
                    <Link href={`https://wa.me/?text=Join my group "${group.name}" on SabiSpend: ${process.env.NEXT_PUBLIC_BASE_URL}/join/${group.invite_code}`} target="_blank">
                        Share on WhatsApp
                    </Link>
                </Button>
            </CardContent>
          </Card>
          
          <div className="mt-8 flex justify-end">
             <Button asChild variant="ghost">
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
