import Header from "@/components/header";
import { getGroupById, users } from "@/lib/data";
import { notFound } from "next/navigation";
import Image from "next/image";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { PlusCircle, Handshake, UserPlus } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import GentleReminderForm from "@/components/gentle-reminder-form";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";

export default async function GroupPage({ params }: { params: { groupId: string } }) {
  const supabase = createClient();
  const { data: { user: authUser } } = await supabase.auth.getUser();

  if (!authUser) {
    redirect('/login');
  }

  // NOTE: The logic below still uses mock data for demonstration.
  // In a real application, you would fetch the current user's profile
  // and use it to determine ownership.
  const currentUser = { id: 'user-1' }; // Mock current user

  const group = getGroupById(params.groupId);

  if (!group) {
    notFound();
  }
  
  const isOwner = group.creatorId === currentUser.id;

  const getInitials = (name: string) => {
    return name?.split(' ').map(n => n[0]).join('') || 'U';
  };

  return (
    <div className="flex min-h-screen w-full flex-col">
      <Header />
      <main className="flex-1 bg-background p-4 md:p-8">
        <div className="container mx-auto">
          <div className="flex flex-col md:flex-row items-start gap-6 mb-8">
            <Image src={group.iconUrl} alt={group.name} width={100} height={100} className="rounded-xl object-cover aspect-square"/>
            <div>
              <h1 className="font-headline text-4xl">{group.name}</h1>
              <p className="text-muted-foreground">{group.members.length} members</p>
            </div>
            <div className="ml-auto flex gap-2">
                {isOwner && (
                    <Button asChild variant="outline">
                        <Link href={`/groups/${group.id}/add-members`}>
                            <UserPlus className="mr-2 h-4 w-4"/>
                            Add Members
                        </Link>
                    </Button>
                )}
                <Button asChild>
                    <Link href={`/groups/${group.id}/add-expense`}>
                        <PlusCircle className="mr-2 h-4 w-4"/>
                        Add Expense
                    </Link>
                </Button>
            </div>
          </div>

          <div className="grid gap-8 lg:grid-cols-3">
            <div className="lg:col-span-2 space-y-6">
                <Card>
                    <CardHeader>
                        <CardTitle>Recorded Expenses</CardTitle>
                        <CardDescription>A record of all costs shared in this group.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        {group.expenses.length > 0 ? (
                           <div className="space-y-4">
                             {group.expenses.map(expense => {
                                const payer = users.find(u => u.id === expense.paidBy);
                                return (
                                  <Card key={expense.id}>
                                    <CardHeader>
                                      <div className="flex justify-between items-start">
                                        <div>
                                          <CardTitle className="text-lg">{expense.description}</CardTitle>
                                          <CardDescription>
                                            Paid by {payer?.name} on {new Date(expense.date).toLocaleDateString()}
                                          </CardDescription>
                                        </div>
                                        <div className="text-right">
                                          <p className="font-bold text-lg">₦{expense.amount.toLocaleString()}</p>
                                          {expense.isPayWhenYouCan && <Badge variant="secondary">Pay when you can</Badge>}
                                        </div>
                                      </div>
                                    </CardHeader>
                                    <CardContent>
                                      <Separator className="my-2"/>
                                      <ul className="space-y-2 text-sm mt-4">
                                        {expense.splits.map(split => {
                                          const member = users.find(u => u.id === split.userId);
                                          if (!member || split.userId === expense.paidBy) return null;
                                          
                                          return (
                                            <li key={split.userId} className="flex items-center justify-between p-2 rounded-md bg-background">
                                              <div className="flex items-center gap-2">
                                                <Avatar className="h-6 w-6">
                                                  <AvatarImage src={member.avatarUrl} />
                                                  <AvatarFallback>{getInitials(member.name)}</AvatarFallback>
                                                </Avatar>
                                                <span>{member.name}'s share is ₦{split.amount.toLocaleString()}</span>
                                              </div>
                                              {split.isPaid ? (
                                                <Badge variant="outline" className="text-primary border-primary/30">Paid</Badge>
                                              ) : (
                                                <div className="flex items-center gap-2">
                                                    <Badge variant="secondary">Pending</Badge>
                                                    {isOwner && (
                                                        <Dialog>
                                                        <DialogTrigger asChild>
                                                            <Button variant="ghost" size="sm"><Handshake className="h-4 w-4 mr-1"/>Send Reminder</Button>
                                                        </DialogTrigger>
                                                        <DialogContent>
                                                            <DialogHeader>
                                                                <DialogTitle>Send a Gentle Reminder</DialogTitle>
                                                            </DialogHeader>
                                                            <GentleReminderForm recipient={member} expense={expense} groupName={group.name} />
                                                        </DialogContent>
                                                        </Dialog>
                                                    )}
                                                </div>
                                              )}
                                            </li>
                                          );
                                        })}
                                      </ul>
                                    </CardContent>
                                  </Card>
                                )
                             })}
                           </div>
                        ) : (
                            <div className="text-center py-10 border-2 border-dashed rounded-lg">
                                <h3 className="text-lg font-semibold">No expenses here yet</h3>
                                <p className="text-muted-foreground mb-4">Add the first expense to get things started.</p>
                                <Button asChild>
                                    <Link href={`/groups/${group.id}/add-expense`}>
                                        <PlusCircle className="mr-2 h-4 w-4" />
                                        Add an Expense
                                    </Link>
                                </Button>
                            </div>
                        )}
                    </CardContent>
                </Card>
            </div>
            
            <div className="space-y-6">
                 <Card>
                    <CardHeader>
                        <CardTitle>Group Summary</CardTitle>
                        <CardDescription>A summary of where everyone stands. The goal is to get everyone to "All clear."</CardDescription>
                    </CardHeader>
                    <CardContent>
                       <ul className="space-y-3">
                        {group.members.map(member => (
                            <li key={member.id} className="flex items-center justify-between text-sm">
                               <div className="flex items-center gap-3">
                                <Avatar className="h-8 w-8">
                                    <AvatarImage src={member.avatarUrl}/>
                                    <AvatarFallback>{getInitials(member.name)}</AvatarFallback>
                                </Avatar>
                                <span>{member.name}</span>
                               </div>
                                <span className={`font-medium ${member.balance > 0 ? 'text-primary' : member.balance < 0 ? 'text-amber-600' : 'text-muted-foreground'}`}>
                                    {member.balance > 0 ? `Gets back ₦${member.balance.toLocaleString()}` : member.balance < 0 ? `Pending: ₦${Math.abs(member.balance).toLocaleString()}` : 'All clear'}
                                </span>
                            </li>
                        ))}
                       </ul>
                    </CardContent>
                </Card>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
