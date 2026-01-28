import Header from '@/components/header';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import Link from 'next/link';
import { List } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { requireParticipant } from '@/lib/auth/require-user';
import { createClient } from '@/lib/supabase/server';

export default async function HistoryPage() {
  const participant = await requireParticipant();
  const supabase = createClient();
  const currentParticipantId = participant.id;

  // Get groups the user is a member of
  const { data: groupMemberships } = await supabase
    .from('group_members')
    .select('group_id')
    .eq('participant_id', currentParticipantId);

  if (!groupMemberships || groupMemberships.length === 0) {
      // Handle case where user is not in any groups yet.
       return (
        <div className="flex min-h-screen w-full flex-col">
            <Header />
            <main className="flex min-h-[calc(100vh-4rem)] flex-1 flex-col gap-4 bg-background p-4 md:gap-8 md:p-10">
                <div className="container mx-auto max-w-4xl">
                     <div className="text-center py-20 border-2 border-dashed rounded-lg">
                        <List className="mx-auto h-12 w-12 text-muted-foreground" />
                        <h3 className="mt-4 text-lg font-semibold">No History Yet</h3>
                        <p className="text-muted-foreground mt-2">When you join a group and share expenses, you'll see your history here.</p>
                        <Button asChild className="mt-4">
                        <Link href="/dashboard">
                            Go to Dashboard
                        </Link>
                        </Button>
                    </div>
                </div>
            </main>
        </div>
      );
  }

  const groupIds = groupMemberships.map(gm => gm.group_id);

  const { data: relevantExpenses, error } = await supabase
      .from('expenses')
      .select(`
        *,
        expense_splits(*),
        groups (id, name),
        participants (id, display_name)
      `)
      .in('group_id', groupIds)
      .order('date', { ascending: false });

  if (error) {
    console.error('Error fetching history:', error);
  }

  return (
    <div className="flex min-h-screen w-full flex-col">
      <Header />
      <main className="flex min-h-[calc(100vh-4rem)] flex-1 flex-col gap-4 bg-background p-4 md:gap-8 md:p-10">
        <div className="container mx-auto max-w-4xl">
          <div className="mb-8">
             <Button asChild variant="link" className="p-0 text-muted-foreground mb-2">
                <Link href="/dashboard">
                  &larr; Back to Dashboard
                </Link>
              </Button>
            <h1 className="font-headline text-3xl md:text-4xl">Transaction History</h1>
            <p className="text-muted-foreground">A complete record of your transactions across all groups.</p>
          </div>

          {relevantExpenses && relevantExpenses.length > 0 ? (
            <div className="space-y-6">
              {relevantExpenses.map(expense => {
                const userSplit = expense.expense_splits.find(s => s.participant_id === currentParticipantId);

                // Only show transactions relevant to the user
                if (!userSplit && expense.paid_by_participant_id !== currentParticipantId) {
                    return null;
                }

                return (
                  <Card key={expense.id}>
                    <CardHeader>
                      <div className="flex justify-between items-start">
                        <div>
                          <CardTitle className="text-lg">{expense.description}</CardTitle>
                          <CardDescription>
                            In <Link href={`/groups/${expense.groups?.id}`} className="font-medium text-primary hover:underline">{expense.groups?.name}</Link> on {new Date(expense.date).toLocaleDateString()}
                          </CardDescription>
                        </div>
                        <div className="text-right">
                          <p className="font-bold text-lg">₦{expense.amount.toLocaleString()}</p>
                           <p className="text-sm text-muted-foreground">Paid by {expense.paid_by_participant_id === currentParticipantId ? 'you' : expense.participants?.display_name || 'Someone'}</p>
                        </div>
                      </div>
                    </CardHeader>
                    {userSplit && userSplit.participant_id !== expense.paid_by_participant_id && (
                      <CardContent>
                        <Separator className="my-2"/>
                        <div className="flex items-center justify-between text-sm mt-4">
                           <p>Your share:</p>
                           <div className="flex items-center gap-2">
                            <span>₦{userSplit.amount.toLocaleString()}</span>
                             {userSplit.is_paid ? (
                                <Badge variant="outline" className="text-green-600 border-green-300">Paid</Badge>
                              ) : (
                                <Badge variant="secondary">Pending</Badge>
                              )}
                           </div>
                        </div>
                      </CardContent>
                    )}
                  </Card>
                );
              })}
            </div>
          ) : (
            <div className="text-center py-20 border-2 border-dashed rounded-lg">
              <List className="mx-auto h-12 w-12 text-muted-foreground" />
              <h3 className="mt-4 text-lg font-semibold">No History Yet</h3>
              <p className="text-muted-foreground mt-2">When you're in a group with expenses, you'll see the history here.</p>
               <Button asChild className="mt-4">
                  <Link href="/dashboard">
                    Go to Dashboard
                  </Link>
                </Button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
