'use client';

import * as React from 'react';
import Link from 'next/link';
import { Button, type ButtonProps } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Lock, ShieldCheck, ArrowRight, Users } from 'lucide-react';
import { UpgradeNudge } from '@/components/upgrade-nudge';

interface GuestGatedButtonProps extends Omit<ButtonProps, 'onClick'> {
  featureName: string;
  description?: string;
  children: React.ReactNode;
}

/**
 * Button used on guest-accessible views for actions that require full account setup.
 * Opens the UpgradeNudge dialog explaining what full account setup unlocks.
 */
export function GuestGatedButton({
  featureName,
  description,
  children,
  ...buttonProps
}: GuestGatedButtonProps) {
  const [open, setOpen] = React.useState(false);

  return (
    <>
      <Button type="button" onClick={() => setOpen(true)} {...buttonProps}>
        {children}
      </Button>
      <UpgradeNudge
        open={open}
        onOpenChange={setOpen}
        featureName={featureName}
        description={description}
      />
    </>
  );
}

/**
 * Full-page prompt shown when a guest member visits a route reserved for full accounts.
 */
export function FullAccountRequiredCard({
  featureName,
  description,
  backHref = '/profile',
  backLabel = 'Go to Guest Profile',
}: {
  featureName: string;
  description: string;
  backHref?: string;
  backLabel?: string;
}) {
  return (
    <Card className="mx-auto max-w-xl border-primary/20">
      <CardHeader className="text-center items-center space-y-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Lock className="h-6 w-6" />
        </div>
        <CardTitle className="font-headline text-2xl sm:text-3xl">
          Full Account Setup Required
        </CardTitle>
        <CardDescription className="text-sm sm:text-base max-w-md">
          <strong>{featureName}</strong> is available after completing your free SabiSpend account setup.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="rounded-lg border bg-muted/40 p-4 text-sm text-muted-foreground space-y-2">
          <p>{description}</p>
          <p className="flex items-start gap-2 text-xs text-foreground font-medium">
            <ShieldCheck className="h-4 w-4 text-primary flex-shrink-0 mt-0.5" />
            <span>
              Your existing guest memberships, contributions, and shares stay automatically linked when you complete setup from this browser.
            </span>
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <Button asChild className="flex-1">
            <Link href="/login">
              Complete Account Setup
              <ArrowRight className="ml-2 h-4 w-4" />
            </Link>
          </Button>
          <Button asChild variant="outline" className="flex-1">
            <Link href={backHref}>
              <Users className="mr-2 h-4 w-4" />
              {backLabel}
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
