'use client';

import * as React from 'react';
import Header from '@/components/header';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { groups, currentUser, users } from '@/lib/data';
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { UploadCloud, FileText } from 'lucide-react';
import { UploadProofDialog } from '@/components/upload-proof-dialog';
import Link from 'next/link';


type PendingShare = {
  to: string;
  toAvatar: string;
  toInitials: string;
  amount: number;
  for: string;
  group: string;
  groupId: string;
};

export default function MyDebtsPage() {
  const [selectedShare, setSelectedShare] = React.useState<PendingShare | null>(null);
  const [isDialogOpen, setIsDialogOpen] = React.useState(false);

  const currentUserId = currentUser.id;
  
  const pendingShares: PendingShare[] = [];

  groups.forEach(group => {
    group.expenses.forEach(expense => {
      const userSplit = expense.splits.find(s => s.userId === currentUserId);
      if (userSplit && expense.paidBy !== currentUserId && !userSplit.isPaid) {
        const payer = users.find(u => u.id === expense.paidBy);
        if(payer) {
          pendingShares.push({ 
            to: payer.name, 
            toAvatar: payer.avatarUrl,
            toInitials: payer.name?.split(' ').map(n => n[0]).join('') || 'U',
            amount: userSplit.amount, 
            for: expense.description, 
            group: group.name,
            groupId: group.id
          });
        }
      }
    });
  });

  const handleUploadClick = (share: PendingShare) => {
    setSelectedShare(share);
    setIsDialogOpen(true);
  };
  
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
              <div className="space-y-4">
                {pendingShares.map((share, i) => (
                  <Card key={i}>
                    <CardContent className="p-4 grid grid-cols-1 md:grid-cols-3 items-center gap-4">
                      <div className="flex items-center gap-4 col-span-1">
                        <Avatar className="h-12 w-12">
                          <AvatarImage src={share.toAvatar} />
                          <AvatarFallback>{share.toInitials}</AvatarFallback>
                        </Avatar>
                        <div>
                          <p className="text-sm text-muted-foreground">Your share to</p>
                          <p className="font-semibold">{share.to}</p>
                        </div>
                      </div>
                      
                      <div className="col-span-1">
                        <p className="font-bold text-xl md:text-center">₦{share.amount.toLocaleString()}</p>
                        <p className="text-sm text-muted-foreground md:text-center">for "{share.for}"</p>
                         <p className="text-sm text-muted-foreground md:text-center">
                           in <Link href={`/groups/${share.groupId}`} className="font-medium text-primary hover:underline">{share.group}</Link>
                         </p>
                      </div>

                      <div className="flex justify-end items-center gap-2 col-span-1">
                         <Button variant="outline" size="sm" className="bg-transparent" disabled>Remind Me Later</Button>
                         <Button size="sm" onClick={() => handleUploadClick(share)}>
                            <UploadCloud className="mr-2 h-4 w-4" />
                            I've Paid
                         </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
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
      {selectedShare && (
        <UploadProofDialog 
          share={selectedShare} 
          open={isDialogOpen}
          onOpenChange={setIsDialogOpen}
        />
      )}
    </>
  );
}
