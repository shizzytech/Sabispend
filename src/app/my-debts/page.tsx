import * as React from 'react';
import Header from '@/components/header';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { FileText } from 'lucide-react';
import Link from 'next/link';
import { requireUser } from '@/lib/auth/require-user';
import { createClient } from '@/lib/supabase/server';
import MyDebtsPageContent from '@/components/my-debts-page-content';
import { getSplitRemainingAmount, normalizeFundingType } from '@/lib/expenses/calculations';

export default async function MyDebtsPage() {
    const user = await requireUser();
    const supabase = createClient();
    const currentUserId = user.id;

    const { data: splits, error } = await supabase
        .from('expense_splits')
        .select(`
            amount,
            amount_paid,
            is_paid,
            expenses!inner(
                id,
                title,
                description,
                paid_by_user_id,
                funding_type,
                groups!inner(id, name),
                users(id, display_name, avatar_url)
            )
        `)
        .eq('user_id', currentUserId)
        .eq('is_paid', false);

    if (error) {
        console.error("Error fetching my debts:", error);
    }
    
    const pendingShares = splits
        ?.filter(split => {
            const expense = split.expenses as any;
            const fundingType = normalizeFundingType(expense?.funding_type, expense?.paid_by_user_id);
            const remaining = getSplitRemainingAmount(split as any);
            return remaining > 0 && (fundingType !== 'reimbursement' || expense?.paid_by_user_id !== currentUserId);
        })
        .map(split => {
            const expense = split.expenses as any;
            const fundingType = normalizeFundingType(expense.funding_type, expense.paid_by_user_id);
            const payer = expense.users;
            const group = expense.groups;
            const remaining = getSplitRemainingAmount(split as any);
            const targetName = fundingType === 'group_collection'
                ? `${group.name} (Group Collection)`
                : payer?.display_name || `${group.name} (Group Pool)`;
            return {
                to: targetName,
                toAvatar: fundingType === 'group_collection' ? null : payer?.avatar_url,
                toInitials: targetName.split(' ').map((n:string) => n[0]).join('').slice(0, 2),
                amount: remaining,
                for: expense.title || expense.description,
                group: group.name,
                groupId: group.id
            };
        }) || [];
  
  return (
    <>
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
              <h1 className="font-headline text-3xl md:text-4xl">Your Pending Shares</h1>
              <p className="text-muted-foreground">A simple list of your pending shares. No pressure, no wahala.</p>
            </div>
            
            {pendingShares.length > 0 ? (
                <MyDebtsPageContent pendingShares={pendingShares} />
            ) : (
              <div className="text-center py-20 border-2 border-dashed rounded-lg">
                <FileText className="mx-auto h-12 w-12 text-muted-foreground" />
                <h3 className="mt-4 text-lg font-semibold">All clear.</h3>
                <p className="text-muted-foreground mt-2">You have no pending shares. All clear.</p>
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
    </>
  );
}
