import Header from '@/components/header';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
  CardFooter,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowDownLeft, ArrowUpRight, PlusCircle, ArrowRight } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import type { Group, Expense, ExpenseSplit } from '@/lib/definitions';
import { redirect } from 'next/navigation';

export default async function Dashboard() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    // This should not be reachable due to the layout guard, but it's a good practice.
    redirect('/login');
  }


  // Ensure a participant profile exists for the logged-in user.
  // This covers both Google and email sign-ups.
  const { data: participantData, error: participantError } = await supabase
    .from('participants')
    .upsert({
        user_id: user.id,
        // Use fallbacks for email/password users who won't have this metadata initially
        display_name: user.user_metadata.full_name || user.email,
        avatar_url: user.user_metadata.avatar_url,
        // Using email as a unique identifier for all authenticated users (group owners)
        phone_hash: user.email!, 
    }, { onConflict: 'user_id' })
    .select('id, display_name')
    .single();

  // If upsert fails for a reason other than the row already existing, show an error.
  if (participantError && participantError.code !== '23505') { // 23505 is unique_violation
    console.error('Error ensuring participant profile:', participantError);
    return (
        <div className="flex min-h-screen w-full flex-col">
            <Header />
            <main className="flex-1 flex items-center justify-center p-4">
                <Card>
                    <CardHeader>
                        <CardTitle>An Error Occurred</CardTitle>
                        <CardDescription>Could not create or retrieve your user profile. Please try again later.</CardDescription>
                    </CardHeader>
                </Card>
            </main>
        </div>
    )
  }
  
  // After upsert, if participantData is null, it means there was a conflict and the data wasn't returned.
  // We need to fetch it separately in that case.
  const participant = participantData ?? (await supabase.from('participants').select('id, display_name').eq('user_id', user.id).single()).data;
  
  if (!participant) {
    return (
        <div className="flex min-h-screen w-full flex-col">
            <Header />
            <main className="flex-1 flex items-center justify-center p-4">
                <Card>
                    <CardHeader>
                        <CardTitle>Profile Not Found</CardTitle>
                        <CardDescription>We couldn't find your participant profile. Please try logging out and back in.</CardDescription>
                    </CardHeader>
                </Card>
            </main>
        </div>
    )
  }

  const currentParticipantId = participant.id;
  const currentUserName = participant.display_name || 'Friend';

  // Fetch groups the user is a member of
  const { data: groupMemberships } = await supabase
    .from('group_members')
    .select('group_id')
    .eq('participant_id', currentParticipantId);

  const groupIds = groupMemberships?.map(gm => gm.group_id) || [];
  
  let userGroups: (Group & { member_count: number, expense_count: number })[] = [];
  let allExpenses: (Expense & { splits: ExpenseSplit[] })[] = [];

  if (groupIds.length > 0) {
    const { data: groupsData } = await supabase
        .from('groups')
        .select(`
            *,
            group_members(count),
            expenses(count)
        `)
        .in('id', groupIds);
    
    userGroups = groupsData?.map(g => ({
        ...g,
        id: g.id,
        name: g.name,
        iconUrl: g.icon_url || '',
        type: 'custom',
        members: [],
        expenses: [],
        creatorId: g.created_by,
        inviteCode: g.invite_code || '',
        member_count: (g.group_members[0] as any)?.count || 0,
        expense_count: (g.expenses[0] as any)?.count || 0,
    })) || [];

    const { data: expensesData } = await supabase
        .from('expenses')
        .select('*, expense_splits(*)')
        .in('group_id', groupIds);
    allExpenses = expensesData as any || [];
  }

  // Calculate Balances
  let getsBack = 0; // Amount others owe the current user
  let pendingSharesTotal = 0; // Amount the current user owes others

  allExpenses.forEach(expense => {
    // If the current user paid, they get back from others
    if (expense.paid_by_participant_id === currentParticipantId) {
      expense.expense_splits.forEach(split => {
        if (split.participant_id !== currentParticipantId && !split.is_paid) {
          getsBack += split.amount;
        }
      });
    }

    // Check splits where the current user is a participant and has a pending share
    const userSplit = expense.expense_splits.find(split => split.participant_id === currentParticipantId);
    if (userSplit && expense.paid_by_participant_id !== currentParticipantId && !userSplit.is_paid) {
      pendingSharesTotal += userSplit.amount;
    }
  });

  const balance = {
    getsBack,
    pending: pendingSharesTotal,
    net: getsBack - pendingSharesTotal,
  };


  // Find who owes you and whom you owe from all expenses
  const { data: allParticipants } = await supabase.from('participants').select('id, display_name');
  const participantMap = new Map(allParticipants?.map(p => [p.id, p.display_name]));

  const pendingItems = {
    getsBack: [] as { from: string, amount: number, for: string, group: string }[],
    shares: [] as { to: string, amount: number, for: string, group: string }[],
  }

  allExpenses.forEach(expense => {
    const groupName = userGroups.find(g => g.id === expense.group_id)?.name || 'a group';
    // If current user paid, others owe them
    if (expense.paid_by_participant_id === currentParticipantId) {
      expense.expense_splits.forEach(split => {
        if (split.participant_id !== currentParticipantId && !split.is_paid) {
          const memberName = participantMap.get(split.participant_id) || 'Someone';
          pendingItems.getsBack.push({ from: memberName, amount: split.amount, for: expense.description, group: groupName });
        }
      });
    }
    // If someone else paid and current user is in split
    const userSplit = expense.expense_splits.find(s => s.participant_id === currentParticipantId);
    if (userSplit && expense.paid_by_participant_id !== currentParticipantId && !userSplit.is_paid) {
      const payerName = participantMap.get(expense.paid_by_participant_id) || 'Someone';
      pendingItems.shares.push({ to: payerName, amount: userSplit.amount, for: expense.description, group: groupName });
    }
  });


  return (
    <div className="flex min-h-screen w-full flex-col">
      <Header />
      <main className="flex min-h-[calc(100vh-4rem)] flex-1 flex-col gap-4 bg-background p-4 md:gap-8 md:p-10">
        <div className="container mx-auto">
          <div className="mb-8">
            <h1 className="font-headline text-3xl md:text-4xl">
              Hello, {currentUserName.split(' ')[0] || 'Friend'}!
            </h1>
            <p className="text-muted-foreground">Here’s a summary of your activity, to keep things clear.</p>
          </div>

          <div className="grid gap-4 md:grid-cols-3 mb-8">
            <Card className="bg-primary/10 border-primary/20">
              <CardHeader>
                <CardTitle className="flex items-center justify-between">
                  <span>Gets Back</span>
                  <ArrowUpRight className="h-5 w-5 text-primary" />
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-bold text-primary">
                  ₦{balance.getsBack.toLocaleString()}
                </p>
              </CardContent>
            </Card>
            <Card className="bg-accent/10 border-accent/20">
              <CardHeader>
                <CardTitle className="flex items-center justify-between">
                  <span>Pending Shares</span>
                  <ArrowDownLeft className="h-5 w-5 text-accent" />
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-bold text-accent-foreground">
                  ₦{balance.pending.toLocaleString()}
                </p>
              </CardContent>
            </Card>
            <Card className="bg-card">
              <CardHeader>
                <CardTitle>Net Balance</CardTitle>
              </CardHeader>
              <CardContent>
                <p className={`text-3xl font-bold ${balance.net >= 0 ? 'text-foreground' : 'text-amber-600'}`}>
                  {balance.net < 0 ? '-' : ''}₦{Math.abs(balance.net).toLocaleString()}
                </p>
              </CardContent>
            </Card>
          </div>
          
          <div className="grid gap-8 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Pending Contributions from Others</CardTitle>
                <CardDescription>A quick look at contributions pending from others.</CardDescription>
              </CardHeader>
              <CardContent>
                {pendingItems.getsBack.length > 0 ? (
                  <ul className="space-y-3">
                    {pendingItems.getsBack.slice(0, 3).map((item, i) => (
                      <li key={i} className="flex justify-between items-center text-sm p-2 rounded-md bg-background">
                        <span><strong>{item.from}</strong>'s share for "{item.for}"</span>
                        <span className="font-bold">₦{item.amount.toLocaleString()}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">Nobody owes you right now. All clear.</p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Your Pending Shares</CardTitle>
                <CardDescription>A summary of your pending contributions.</CardDescription>
              </CardHeader>
              <CardContent>
                {pendingItems.shares.length > 0 ? (
                  <ul className="space-y-3">
                    {pendingItems.shares.slice(0, 3).map((item, i) => (
                      <li key={i} className="flex justify-between items-center text-sm p-2 rounded-md bg-background">
                        <span>Your share to <strong>{item.to}</strong> for "{item.for}"</span>
                        <span className="font-bold">₦{item.amount.toLocaleString()}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">You have no pending shares. All clear.</p>
                )}
              </CardContent>
               {pendingItems.shares.length > 0 && (
                <CardFooter>
                  <Button asChild variant="secondary" className="w-full">
                    <Link href="/my-debts">
                      See All Your Shares <ArrowRight className="ml-2 h-4 w-4" />
                    </Link>
                  </Button>
                </CardFooter>
              )}
            </Card>
          </div>

          <div className="mt-8">
            <div className="flex justify-between items-center mb-4">
              <h2 className="font-headline text-2xl">Your Groups</h2>
              <Button variant="outline" asChild>
                <Link href="/groups/create">
                  <PlusCircle className="mr-2 h-4 w-4" />
                  New Group
                </Link>
              </Button>
            </div>
            {userGroups.length > 0 ? (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {userGroups.map((group) => (
                  <Link key={group.id} href={`/groups/${group.id}`} passHref>
                    <Card className="hover:shadow-lg transition-shadow cursor-pointer h-full flex flex-col">
                      <CardHeader className="flex-row items-center gap-4">
                        <Image
                          src={group.iconUrl}
                          alt={group.name}
                          width={64}
                          height={64}
                          className="rounded-lg aspect-square object-cover"
                        />
                        <div>
                          <CardTitle className="font-headline">{group.name}</CardTitle>
                          <CardDescription>{group.member_count} members</CardDescription>
                        </div>
                      </CardHeader>
                      <CardContent className="flex-grow">
                        <p className="text-sm text-muted-foreground">
                          {group.expense_count} expenses tracked.
                        </p>
                      </CardContent>
                    </Card>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="text-center py-10 border-2 border-dashed rounded-lg">
                <h3 className="text-lg font-semibold">No groups yet.</h3>
                <p className="text-muted-foreground mb-4">Create a group to start sharing costs with friends.</p>
                <Button asChild>
                  <Link href="/groups/create">
                    <PlusCircle className="mr-2 h-4 w-4" />
                    Create a Group
                  </Link>
                </Button>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
