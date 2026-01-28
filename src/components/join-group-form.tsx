"use client";

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { AlertCircle, Loader2, Lock } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { joinGroup } from '@/app/actions';

type GroupInfo = {
    id: string;
    name: string;
}

export function JoinGroupForm({ group }: { group: GroupInfo }) {
  const [step, setStep] = useState<'landing' | 'form'>('landing');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const { toast } = useToast();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phoneNumber) {
      setError('Please enter your phone number.');
      return;
    }
    setLoading(true);
    setError(null);
    
    const result = await joinGroup({
        phoneNumber,
        displayName,
        groupId: group.id
    });

    setLoading(false);

    if (result.error) {
      setError(result.error);
    } else {
      toast({
        title: "You're in!",
        description: `You have successfully joined the group "${group.name}".`,
      });
      router.push(`/groups/${group.id}`);
      router.refresh();
    }
  };

  if (step === 'landing') {
    return (
      <div className="w-full max-w-md space-y-6 text-center">
        <h1 className="text-3xl font-headline text-foreground">
          You’re invited to join a group
        </h1>
        <p className="text-2xl text-muted-foreground font-semibold">
          “{group.name}”
        </p>
        <p className="text-lg text-muted-foreground mt-2">
          Track shared expenses and contributions together — no stress, no arguments.
        </p>
        
        <div className="!mt-10">
          <Button onClick={() => setStep('form')} className="w-full" size="lg">Continue</Button>
          <p className="text-sm text-muted-foreground mt-2">No signup required</p>
        </div>

        <div className="!mt-6 p-3 bg-muted/50 rounded-lg text-sm text-muted-foreground flex items-center justify-center gap-2 text-left">
            <Lock className="h-4 w-4 flex-shrink-0" />
            <span>Your phone number is only used to identify you in this group.</span>
        </div>
      </div>
    );
  }

  // Form step
  return (
    <div className="w-full max-w-sm space-y-6">
      <div className="text-center">
        <h1 className="text-3xl font-headline text-foreground">
          One last step...
        </h1>
        <p className="text-muted-foreground mt-2">
          Enter your details to join "{group.name}".
        </p>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Error</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="phone">Your Phone Number</Label>
          <Input
            id="phone"
            type="tel"
            placeholder="+2348012345678"
            value={phoneNumber}
            onChange={(e) => setPhoneNumber(e.target.value)}
            required
          />
           <p className="text-xs text-muted-foreground">
              Use international format (e.g. +234...). This is how the app finds you.
          </p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="name">Your Name (optional)</Label>
          <Input
            id="name"
            type="text"
            placeholder="e.g. Bisi"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
           <p className="text-xs text-muted-foreground">
              This is the name people in the group will see.
            </p>
        </div>
        <Button type="submit" disabled={loading} className="w-full">
          {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {loading ? 'Joining...' : 'Join Group'}
        </Button>
      </form>
    </div>
  );
}
