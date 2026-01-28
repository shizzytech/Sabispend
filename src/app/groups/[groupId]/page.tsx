import Header from "@/components/header";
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
import { requireParticipant } from "@/lib/auth/require-user";
import { createClient } from "@/lib/supabase/server";

type Participant = {
    id: string;
    display_name: string | null;
    avatar_url: string | null;
};

type ExpenseSplit = {
    id: string;
    expense_id: string;
    participant_id: string;
    amount: number;
    is_paid: boolean;
    paid_at: string | null;
};

type Expense = {
    id: string;
    group_id: string;
    description: string;
    amount: number;
    paid_by_participant_id: string;
    category: string | null;
    date: string;
    is_pay_when_you_can: boolean;
    created_at: string;
    expense_splits: ExpenseSplit[];
    participants: Participant | null; // Payer info
};

export default async function GroupPage({ params, searchParams }: { params: { groupId: string }, searchParams?: { [key: string]: string | string[] | undefined } }) {
  const currentParticipant = await requireParticipant();
  const supabase = createClient();
  const isNewMember = searchParams?.new_member === 'true';

  // Security: Check if current participant is a member of this group
  const { count: memberCheck } = await supabase
    .from('group_members')
    .select('*', { count: 'exact', head: true })
    .eq('group_id', params.groupId)
    .eq('participant_id', currentParticipant.id);

  if (memberCheck === 0) {
    notFound();
  }

  const { data: groupData, error: groupError } = await supabase
    .from('groups')
    .select('id, name, icon_url, created_by')
    .eq('id', params.groupId)
    .single();

  if (groupError || !groupData) {
    notFound();
  }
  
  const { data: membersData } = await supabase
    .from('group_members')
    .select(`participants (id, display_name, avatar_url)`)
    .eq('group_id', params.groupId);

  const members: Participant[] = membersData?.map(m => m.participants as Participant) ?? [];
  const participantMap = new Map(members.map(p => [p.id, p]));

  const { data: expensesData } = await supabase
    .from('expenses')
    .select(`
        *,
        expense_splits(*),
        participants!expenses_paid_by_participant_id_fkey (id, display_name, avatar_url)
    `)
    .eq('group_id', params.groupId)
    .order('date', { ascending: false });

  const expenses: Expense[] = (expensesData as any) ?? [];

  // Calculate balances
  const memberBalances: { [key: string]: number } = {};
  members.forEach(member => {
    memberBalances[member.id] = 0;
  });

  expenses.forEach(expense => {
    expense.expense_splits.forEach(split => {
      if (!split.is_paid) {
        if (split.participant_id !== expense.paid_by_participant_id) {
            memberBalances[expense.paid_by_participant_id] += split.amount;
            memberBalances[split.participant_id] -= split.amount;
        }
      }
    });
  });

  const membersWithBalances = members.map(member => ({
    ...member,
    balance: memberBalances[member.id] || 0,
  }));

  // Check if the current viewer is the group owner
  const { data: { user } } = await supabase.auth.getUser();
  const isOwner = user ? groupData.created_by === user.id : false;

  const getInitials = (name: string | null) => {
    return name?.split(' ').map(n => n[0]).join('') || 'U';
  };

  return (
    <div className="flex min-h-screen w-full flex-col">
      <Header />
      <main className="flex-1 bg-background p-4 md:p-8">
        <div className="container mx-auto">

         {isNewMember && (
            <Card className="mb-6 bg-primary/10 border-primary/20 animate-in fade-in">
                <CardContent className="p-4">
                    <h3 className="font-semibold text-lg">👋 Hi {(currentParticipant.display_name || 'friend').split(' ')[0]}, welcome!</h3>
                    <p className="text-sm text-muted-foreground">This group helps everyone keep track of shared expenses without stress.</p>
                </CardContent>
            </Card>
        )}

          <div className="flex flex-col md:flex-row items-start gap-6 mb-8">
            <Image src={groupData.icon_url || '/placeholder.png'} alt={groupData.name} width={100} height={100} className="rounded-xl object-cover aspect-square"/>
            <div>
              <h1 className="font-headline text-4xl">{groupData.name}</h1>
              <p className="text-muted-foreground">{members.length} members</p>
            </div>
            <div className="ml-auto flex gap-2">
                {isOwner && (
                    <Button asChild variant="outline">
                        <Link href={`/groups/${groupData.id}/add-members`}>
                            <UserPlus className="mr-2 h-4 w-4"/>
                            Add Members
                        </Link>
                    </Button>
                )}
                <Button asChild>
                    <Link href={`/groups/${groupData.id}/add-expense`}>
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
                        {expenses.length > 0 ? (
                           <div className="space-y-4">
                             {expenses.map(expense => {
                                const payer = expense.participants;
                                return (
                                  <Card key={expense.id}>
                                    <CardHeader>
                                      <div className="flex justify-between items-start">
                                        <div>
                                          <CardTitle className="text-lg">{expense.description}</CardTitle>
                                          <CardDescription>
                                            Paid by {payer?.id === currentParticipant.id ? 'you' : payer?.display_name} on {new Date(expense.date).toLocaleDateString()}
                                          </CardDescription>
                                        </div>
                                        <div className="text-right">
                                          <p className="font-bold text-lg">₦{expense.amount.toLocaleString()}</p>
                                          {expense.is_pay_when_you_can && <Badge variant="secondary">Pay when you can</Badge>}
                                        </div>
                                      </div>
                                    </CardHeader>
                                    <CardContent>
                                      <Separator className="my-2"/>
                                      <ul className="space-y-2 text-sm mt-4">
                                        {expense.expense_splits.map(split => {
                                          const member = participantMap.get(split.participant_id);
                                          if (!member || split.participant_id === expense.paid_by_participant_id) return null;
                                          
                                          return (
                                            <li key={split.id} className="flex items-center justify-between p-2 rounded-md bg-background">
                                              <div className="flex items-center gap-2">
                                                <Avatar className="h-6 w-6">
                                                  <AvatarImage src={member.avatar_url || undefined} />
                                                  <AvatarFallback>{getInitials(member.display_name)}</AvatarFallback>
                                                </Avatar>
                                                <span>{member.id === currentParticipant.id ? 'Your' : `${member.display_name}'s`} share is ₦{split.amount.toLocaleString()}</span>
                                              </div>
                                              {split.is_paid ? (
                                                <Badge variant="outline" className="text-primary border-primary/30">Paid</Badge>
                                              ) : (
                                                <div className="flex items-center gap-2">
                                                    <Badge variant="secondary">Pending</Badge>
                                                    {(isOwner || currentParticipant.id === expense.paid_by_participant_id) && (
                                                        <Dialog>
                                                        <DialogTrigger asChild>
                                                            <Button variant="ghost" size="sm"><Handshake className="h-4 w-4 mr-1"/>Send Reminder</Button>
                                                        </DialogTrigger>
                                                        <DialogContent>
                                                            <DialogHeader>
                                                                <DialogTitle>Send a Gentle Reminder</DialogTitle>
                                                            </DialogHeader>
                                                            <GentleReminderForm recipient={member} expense={expense} groupName={groupData.name} />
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
                                <h3 className="text-lg font-semibold">No expenses yet.</h3>
                                {isOwner ? (
                                   <>
                                        <p className="text-muted-foreground mb-4">Add the first expense to get things started.</p>
                                        <Button asChild>
                                            <Link href={`/groups/${groupData.id}/add-expense`}>
                                                <PlusCircle className="mr-2 h-4 w-4" />
                                                Add an Expense
                                            </Link>
                                        </Button>
                                   </>
                                ) : (
                                    <p className="text-muted-foreground mb-4">You’ll see updates here when someone adds one.</p>
                                )}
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
                        {membersWithBalances.map(member => (
                            <li key={member.id} className="flex items-center justify-between text-sm">
                               <div className="flex items-center gap-3">
                                <Avatar className="h-8 w-8">
                                    <AvatarImage src={member.avatar_url || undefined}/>
                                    <AvatarFallback>{getInitials(member.display_name)}</AvatarFallback>
                                </Avatar>
                                <span>{member.id === currentParticipant.id ? 'You' : member.display_name}</span>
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
