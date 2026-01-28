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
import { createClient } from '@/lib/supabase/client';
import { Chrome } from 'lucide-react';

type UpgradeNudgeProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function UpgradeNudge({ open, onOpenChange }: UpgradeNudgeProps) {
  const supabase = createClient();

  const handleGoogleLogin = async () => {
    const redirectTo = `${location.origin}/auth/callback`;
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
      },
    });
  };

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Want to create your own group?</AlertDialogTitle>
          <AlertDialogDescription>
            Sign in to create groups, manage reminders, and keep everything saved.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="flex-col gap-y-2 sm:flex-col sm:space-x-0">
          <Button onClick={handleGoogleLogin} className="w-full">
            <Chrome className="mr-2 h-4 w-4" />
            Continue with Google
          </Button>
          <AlertDialogCancel asChild>
            <Button variant="ghost" className="w-full">Maybe later</Button>
          </AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
