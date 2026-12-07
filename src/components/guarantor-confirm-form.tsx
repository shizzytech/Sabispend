'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { respondToGuarantorRequest } from '@/app/actions';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { AlertTriangle, CheckCircle2, Loader2, XCircle } from 'lucide-react';

export function GuarantorConfirmForm({
  token,
  memberName,
  guarantorName,
  guarantorContact,
  status,
  confirmedAt,
}: {
  token: string;
  memberName: string;
  guarantorName: string;
  guarantorContact: string;
  status: string;
  confirmedAt: string | null;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [acceptedTerms, setAcceptedTerms] = React.useState(false);
  const [isPending, startTransition] = React.useTransition();

  const handleDecision = (decision: 'confirm' | 'decline') => {
    if (decision === 'confirm' && !acceptedTerms) {
      toast({
        variant: 'destructive',
        title: 'Consent required',
        description: 'Please confirm that you understand the arrangement and documented terms.',
      });
      return;
    }

    startTransition(async () => {
      const res = await respondToGuarantorRequest({
        token,
        decision,
        acceptedTerms,
      });

      if (res.error) {
        toast({
          variant: 'destructive',
          title: 'Could not submit response',
          description: res.error,
        });
      } else {
        toast({
          title: decision === 'confirm' ? 'Guarantor Agreement Confirmed' : 'Nomination Declined',
          description:
            decision === 'confirm'
              ? `Recorded your confirmation as guarantor for ${memberName}.`
              : `Recorded that you declined to serve as guarantor for ${memberName}.`,
        });
        router.refresh();
      }
    });
  };

  if (status === 'confirmed') {
    return (
      <div className="rounded-lg border border-primary/30 bg-primary/5 p-4 text-sm space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-primary flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4" />
            Guarantee Confirmation Recorded
          </span>
          <Badge variant="outline" className="text-primary border-primary/30">
            Confirmed
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground">
          {guarantorName} ({guarantorContact}) confirmed the documented guarantee terms for{' '}
          <strong>{memberName}</strong>
          {confirmedAt ? ` on ${new Date(confirmedAt).toLocaleDateString()}` : ''}.
        </p>
      </div>
    );
  }

  if (status === 'declined') {
    return (
      <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-sm space-y-1.5">
        <p className="font-semibold text-destructive flex items-center gap-1.5">
          <XCircle className="h-4 w-4" />
          Guarantor Request Declined
        </p>
        <p className="text-xs text-destructive/90">
          {guarantorName} declined this guarantor nomination for {memberName}.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-amber-500/40 bg-amber-50 p-3.5 text-xs text-amber-950 space-y-1.5">
        <p className="font-semibold flex items-center gap-1.5">
          <AlertTriangle className="h-4 w-4 flex-shrink-0" />
          Important Legal &amp; Enforcement Notice
        </p>
        <p>
          A digital confirmation alone does not automatically create an enforceable financial
          guarantee. Enforceability of financial responsibility requires agreed legal terms,
          explicit consent, and the group&apos;s agreed enforcement process.
        </p>
      </div>

      <div className="flex items-start gap-2.5 rounded-md border p-3 bg-muted/20">
        <Checkbox
          id="guarantor-terms"
          checked={acceptedTerms}
          onCheckedChange={(checked) => setAcceptedTerms(checked === true)}
          className="mt-0.5"
        />
        <Label htmlFor="guarantor-terms" className="text-xs leading-relaxed cursor-pointer">
          I, <strong>{guarantorName}</strong>, confirm that I understand this rotational
          contribution arrangement and agree to the group&apos;s documented guarantee terms as
          guarantor for <strong>{memberName}</strong>.
        </Label>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          className="flex-1"
          disabled={isPending || !acceptedTerms}
          onClick={() => handleDecision('confirm')}
        >
          {isPending ? (
            <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
          ) : (
            <CheckCircle2 className="h-4 w-4 mr-1.5" />
          )}
          Confirm Guarantee Agreement
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={isPending}
          onClick={() => handleDecision('decline')}
        >
          Decline
        </Button>
      </div>
    </div>
  );
}
