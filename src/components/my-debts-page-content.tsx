'use client';

import * as React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { UploadCloud } from 'lucide-react';
import { UploadProofDialog } from '@/components/upload-proof-dialog';
import Link from 'next/link';

type PendingShare = {
  to: string;
  toAvatar: string | null;
  toInitials: string;
  amount: number;
  for: string;
  group: string;
  groupId: string;
};

type MyDebtsPageContentProps = {
  pendingShares: PendingShare[];
};

export default function MyDebtsPageContent({ pendingShares }: MyDebtsPageContentProps) {
  const [selectedShare, setSelectedShare] = React.useState<PendingShare | null>(null);
  const [isDialogOpen, setIsDialogOpen] = React.useState(false);

  const handleUploadClick = (share: PendingShare) => {
    setSelectedShare(share);
    setIsDialogOpen(true);
  };
  
  return (
    <>
        <div className="space-y-4">
        {pendingShares.map((share, i) => (
            <Card key={i}>
            <CardContent className="p-4 grid grid-cols-1 md:grid-cols-3 items-center gap-4">
                <div className="flex items-center gap-4 col-span-1">
                <Avatar className="h-12 w-12">
                    <AvatarImage src={share.toAvatar || undefined} />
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
