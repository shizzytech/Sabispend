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

export default async function MyDebtsPage() {
    const user = await requireUser();
    const supabase = createClient();

    const { data: participant } = await supabase
        .from('participants')
        .select('id')
        .eq('user_id', user.id)
        .single();
    
    if (!participant) {
        return (
            <div className="flex min-h-screen w-full flex-col">
                <Header />
                <main className="flex-1 flex items-center justify-center">
                    <p>Could not find your participant profile.</p>
                </main>
            </div>
        )
    }

    const currentParticipantId = participant.id;

    const { data: splits, error } = await supabase
        .from('expense_splits')
        .select(`
            amount,
            is_paid,
            expenses!inner(
                id,
                description,
                paid_by_participant_id,
                groups!inner(id, name),
                participants!inner(id, display_name, avatar_url)
            )
        `)
        .eq('participant_id', currentParticipantId)
        .eq('is_paid', false)
        .neq('expenses.paid_by_participant_id', currentParticipantId);

    if (error) {
        console.error("Error fetching my debts:", error);
    }
    
    const pendingShares = splits?.map(split => {
        const expense = split.expenses as any; // Type casting for simplicity
        const payer = expense.participants;
        const group = expense.groups;
        return {
            to: payer.display_name || 'Someone',
            toAvatar: payer.avatar_url,
            toInitials: (payer.display_name || 'S').split(' ').map((n:string) => n[0]).join(''),
            amount: split.amount,
            for: expense.description,
            group: group.name,
            groupId: group.id
        }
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
