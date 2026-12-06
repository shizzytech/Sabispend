'use client';

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { useRouter } from 'next/navigation';
import { Lock } from 'lucide-react';

type UpgradeNudgeProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function UpgradeNudge({ open, onOpenChange }: UpgradeNudgeProps) {
  const router = useRouter();

  const handleContinue = () => {
    onOpenChange(false);
    router.push('/login');
  };

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="max-w-sm">
        <AlertDialogHeader className="text-center space-y-4">
          <AlertDialogTitle className="font-headline text-3xl">Almost there 👀</AlertDialogTitle>
          <AlertDialogDescription className="text-base">
            To continue, we need to save your progress.
            Create a free SabiSpend account in seconds.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="flex-col gap-y-2 pt-4 sm:flex-col sm:space-x-0">
          <Button onClick={handleContinue} className="w-full">
            Save & continue
          </Button>
          <AlertDialogCancel asChild>
            <Button variant="ghost" className="w-full">Not now</Button>
          </AlertDialogCancel>
        </AlertDialogFooter>
        <div className="text-center text-xs text-muted-foreground flex items-center justify-center gap-2 pt-2">
            <Lock className="h-3 w-3"/>
            We don’t post, spam, or message anyone without your permission.
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
