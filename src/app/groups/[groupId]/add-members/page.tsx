import Header from "@/components/header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import Link from "next/link";
import { Share2, UserPlus, ArrowRight } from "lucide-react";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/require-user";
import { createClient } from "@/lib/supabase/server";

export default async function AddMembersPage({ params }: { params: { groupId: string } }) {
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
              <div className="flex gap-2">
                <Input id="phone" type="tel" placeholder="+234 801 234 5678" />
                <Button>Add</Button>
              </div>
              {/* A list of added members could be displayed here */}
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

          <Card>
             <CardHeader>
                <CardTitle className="flex items-center gap-2"><Share2 /> Share an Invite Link</CardTitle>
                <CardDescription>Best for WhatsApp. Anyone with the link can join the group.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col sm:flex-row items-center justify-between gap-4">
                <p className="text-sm font-mono p-2 rounded-md bg-muted text-muted-foreground w-full overflow-x-auto">
                    https://sabispend.app/join/{group.invite_code}
                </p>
                <Button variant="outline" className="w-full sm:w-auto flex-shrink-0">
                    Share on WhatsApp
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
