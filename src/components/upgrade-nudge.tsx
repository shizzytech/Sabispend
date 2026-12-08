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
import { Lock, ShieldCheck } from 'lucide-react';

type UpgradeNudgeProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  featureName?: string;
  description?: string;
};

export function UpgradeNudge({
  open,
  onOpenChange,
  featureName,
  description,
}: UpgradeNudgeProps) {
  const router = useRouter();

  const handleContinue = () => {
    onOpenChange(false);
    router.push('/login');
  };

  const handleViewGuestProfile = () => {
    onOpenChange(false);
    router.push('/profile');
  };

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="max-w-sm">
        <AlertDialogHeader className="text-center space-y-3">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <AlertDialogTitle className="font-headline text-2xl">
            {featureName ? 'Full Account Setup Required' : 'Almost there 👀'}
          </AlertDialogTitle>
          <AlertDialogDescription className="text-sm sm:text-base">
            {description ||
              (featureName
                ? `${featureName} requires a full SabiSpend account. Complete free account setup in seconds—your joined groups and financial records stay linked automatically.`
                : 'To continue, we need to save your progress. Create a free SabiSpend account in seconds.')}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="flex-col gap-y-2 pt-4 sm:flex-col sm:space-x-0">
          <Button onClick={handleContinue} className="w-full">
            {featureName ? 'Complete Account Setup' : 'Save & continue'}
          </Button>
          {featureName && (
            <Button
              type="button"
              variant="outline"
              onClick={handleViewGuestProfile}
              className="w-full"
            >
              View Guest Profile & Joined Groups
            </Button>
          )}
          <AlertDialogCancel asChild>
            <Button variant="ghost" className="w-full">
              Not now
            </Button>
          </AlertDialogCancel>
        </AlertDialogFooter>
        <div className="text-center text-xs text-muted-foreground flex items-center justify-center gap-2 pt-2">
          <Lock className="h-3 w-3" />
          We don’t post, spam, or message anyone without your permission.
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
