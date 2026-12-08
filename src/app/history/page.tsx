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
import { getCurrentSessionContext, requireUser } from '@/lib/auth/require-user';
import { createClient } from '@/lib/supabase/server';
import { getSplitPaidAmount, getSplitStatus, normalizeFundingType } from '@/lib/expenses/calculations';
import { FullAccountRequiredCard } from '@/components/full-account-required';

export default async function HistoryPage() {
  const user = await requireUser();
  const sessionCtx = await getCurrentSessionContext();

  if (sessionCtx?.authMethod !== 'supabase_auth') {
    return (
      <div className="flex min-h-screen w-full flex-col">
        <Header />
        <main className="flex min-h-[calc(100vh-4rem)] flex-1 flex-col justify-center bg-background p-4 md:p-10">
          <FullAccountRequiredCard
            featureName="Full Transaction History"
            description="Viewing your complete cross-group transaction ledger requires a full SabiSpend account. As a guest member, you can still see the groups you joined and leave from your Guest Profile."
          />
        </main>
      </div>
    );
  }

  const supabase = createClient();
  const currentUserId = user.id;

  // Get groups the user is a member of
  const { data: groupMemberships } = await supabase
    .from('group_members')
    .select('group_id')
    .eq('user_id', currentUserId);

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
        users (id, display_name)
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
                const userSplit = expense.expense_splits.find((s: any) => s.user_id === currentUserId);
                const fundingType = normalizeFundingType(expense.funding_type, expense.paid_by_user_id);

                // Only show transactions relevant to the user
                if (!userSplit && expense.paid_by_user_id !== currentUserId) {
                    return null;
                }

                const splitStatus = userSplit ? getSplitStatus(userSplit) : null;
                const paidAmount = userSplit ? getSplitPaidAmount(userSplit) : 0;

                return (
                  <Card key={expense.id}>
                    <CardHeader>
                      <div className="flex justify-between items-start">
                        <div>
                          <CardTitle className="text-lg">{expense.title || expense.description}</CardTitle>
                          <CardDescription>
                            In <Link href={`/groups/${expense.groups?.id}`} className="font-medium text-primary hover:underline">{expense.groups?.name}</Link> on {new Date(expense.date).toLocaleDateString()}
                          </CardDescription>
                        </div>
                        <div className="text-right">
                          <p className="font-bold text-lg">₦{expense.amount.toLocaleString()}</p>
                           <p className="text-sm text-muted-foreground">
                             {fundingType === 'group_collection'
                               ? expense.provider_paid
                                 ? 'Group Collection · Paid to Provider'
                                 : 'Group Collection · Awaiting Provider Payment'
                               : fundingType === 'partial_advance'
                               ? `Partial Advance (₦${Number(expense.advance_amount || 0).toLocaleString()}) by ${expense.paid_by_user_id === currentUserId ? 'you' : expense.users?.display_name || 'Someone'}`
                               : `Paid by ${expense.paid_by_user_id === currentUserId ? 'you' : expense.users?.display_name || 'Someone'}`}
                           </p>
                        </div>
                      </div>
                    </CardHeader>
                    {userSplit && (fundingType !== 'reimbursement' || userSplit.user_id !== expense.paid_by_user_id) && (
                      <CardContent>
                        <Separator className="my-2"/>
                        <div className="flex items-center justify-between text-sm mt-4">
                           <p>Your share:</p>
                           <div className="flex items-center gap-2">
                            <span>₦{Number(userSplit.amount).toLocaleString()}</span>
                             {splitStatus === 'paid' ? (
                                <Badge variant="outline" className="text-green-600 border-green-300">Paid</Badge>
                              ) : splitStatus === 'partially_paid' ? (
                                <Badge variant="outline" className="border-amber-500/40 text-amber-700">
                                  Partially Paid (₦{paidAmount.toLocaleString()})
                                </Badge>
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
