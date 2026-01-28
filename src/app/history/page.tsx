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
import { groups, currentUser, users, expenses as allExpenses } from '@/lib/data';
import { List } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';

export default async function HistoryPage() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    redirect('/login');
  }

  const currentUserId = currentUser.id;

  // For this MVP, we'll just show all expenses from all groups the user is in.
  const userGroups = groups.filter(g => g.members.some(m => m.id === currentUserId));
  const userGroupIds = userGroups.map(g => g.id);
  const relevantExpenses = allExpenses
    .filter(e => userGroupIds.includes(e.groupId))
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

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

          {relevantExpenses.length > 0 ? (
            <div className="space-y-6">
              {relevantExpenses.map(expense => {
                const payer = users.find(u => u.id === expense.paidBy);
                const group = groups.find(g => g.id === expense.groupId);
                const userSplit = expense.splits.find(s => s.userId === currentUserId);

                return (
                  <Card key={expense.id}>
                    <CardHeader>
                      <div className="flex justify-between items-start">
                        <div>
                          <CardTitle className="text-lg">{expense.description}</CardTitle>
                          <CardDescription>
                            In <Link href={`/groups/${group?.id}`} className="font-medium text-primary hover:underline">{group?.name}</Link> on {new Date(expense.date).toLocaleDateString()}
                          </CardDescription>
                        </div>
                        <div className="text-right">
                          <p className="font-bold text-lg">₦{expense.amount.toLocaleString()}</p>
                           <p className="text-sm text-muted-foreground">Paid by {payer?.name}</p>
                        </div>
                      </div>
                    </CardHeader>
                    {userSplit && userSplit.userId !== expense.paidBy && (
                      <CardContent>
                        <Separator className="my-2"/>
                        <div className="flex items-center justify-between text-sm mt-4">
                           <p>Your share:</p>
                           <div className="flex items-center gap-2">
                            <span>₦{userSplit.amount.toLocaleString()}</span>
                             {userSplit.isPaid ? (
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
