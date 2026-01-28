"use client";

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { AlertCircle, Loader2, Lock, Check, Share2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { joinGroup } from '@/app/actions';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from './ui/card';

type GroupInfo = {
    id: string;
    name: string;
    creatorName: string;
    memberCount: number;
    inviteCode: string;
}

export function JoinGroupForm({ group }: { group: GroupInfo }) {
  const [step, setStep] = useState<'landing' | 'confirm' | 'form' | 'success'>('landing');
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
    
    try {
        const result = await joinGroup({
            phoneNumber,
            displayName,
            groupId: group.id
        });

        if (result.error) {
            setError(result.error);
        } else if (result.alreadyMember) {
            toast({
                title: "You’re already in this group",
                description: "We’ve taken you there 😊",
            });
            router.push(`/groups/${group.id}`);
        } else {
            setStep('success');
        }
    } catch (e) {
        setError("We couldn’t connect right now. Check your internet and try again.");
    } finally {
        setLoading(false);
    }
  };

  const handleShare = () => {
    const inviteLink = `${window.location.origin}/join/${group.inviteCode}`;
    navigator.clipboard.writeText(inviteLink);
    toast({
      title: "Invite Link Copied",
      description: "The invite link has been copied to your clipboard.",
    });
  };

  if (loading) {
    return (
      <div className="w-full max-w-md space-y-4 text-center animate-in fade-in">
        <Loader2 className="mx-auto h-12 w-12 animate-spin text-primary" />
        <h1 className="text-3xl font-headline text-foreground">
          Adding you to the group…
        </h1>
        <p className="text-muted-foreground">
          Just a moment please 🙏🏽
        </p>
      </div>
    );
  }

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
          <Button onClick={() => setStep('confirm')} className="w-full" size="lg">Continue</Button>
          <p className="text-sm text-muted-foreground mt-2">No signup required</p>
        </div>

        <div className="!mt-6 p-3 bg-muted/50 rounded-lg text-sm text-muted-foreground flex items-center justify-center gap-2 text-left">
            <Lock className="h-4 w-4 flex-shrink-0" />
            <span>Your phone number is only used to identify you in this group.</span>
        </div>
      </div>
    );
  }

  if (step === 'confirm') {
    return (
        <div className="w-full max-w-md space-y-6 text-center">
            <h1 className="text-3xl font-headline text-foreground">
                Join this group
            </h1>

            <Card className="text-left">
                <CardHeader>
                    <CardTitle>{group.name}</CardTitle>
                    <CardDescription>Created by {group.creatorName}</CardDescription>
                </CardHeader>
                <CardContent>
                    <p className="text-sm text-muted-foreground">{group.memberCount} members</p>
                </CardContent>
            </Card>

            <div className="text-left space-y-2 text-muted-foreground p-4 rounded-lg bg-background">
                <p>You’ll be able to:</p>
                <ul className="space-y-1">
                    <li className="flex items-center gap-2"><Check className="h-4 w-4 text-primary" /> See what you owe</li>
                    <li className="flex items-center gap-2"><Check className="h-4 w-4 text-primary" /> Confirm payments</li>
                    <li className="flex items-center gap-2"><Check className="h-4 w-4 text-primary" /> Get friendly reminders</li>
                </ul>
            </div>

            <Button onClick={() => setStep('form')} className="w-full" size="lg">Join group</Button>
        </div>
    );
  }

  if (step === 'success') {
    return (
      <div className="w-full max-w-md space-y-6 text-center animate-in fade-in">
        <h1 className="text-4xl font-headline text-foreground">
          You’re in 🎉
        </h1>
        <p className="text-lg text-muted-foreground">
          Welcome to {group.name}
        </p>

        <Card className="text-left">
            <CardContent className="pt-6">
                <p className="font-medium mb-3">You can now:</p>
                <ul className="space-y-2 text-muted-foreground">
                    <li className="flex items-center gap-2"><Check className="h-4 w-4 text-primary" /> View balances</li>
                    <li className="flex items-center gap-2"><Check className="h-4 w-4 text-primary" /> Confirm payments</li>
                    <li className="flex items-center gap-2"><Check className="h-4 w-4 text-primary" /> Upload proof of payment</li>
                </ul>
            </CardContent>
        </Card>
        
        <div className="flex flex-col space-y-2 !mt-8">
            <Button onClick={() => router.push(`/groups/${group.id}?new_member=true`)} size="lg">
                View group
            </Button>
            <Button onClick={handleShare} variant="outline">
                <Share2 className="mr-2 h-4 w-4" />
                Share invite link
            </Button>
        </div>
      </div>
    );
  }

  // Form step
  return (
    <div className="w-full max-w-sm space-y-6">
      <div className="text-center">
        <h1 className="text-3xl font-headline text-foreground">
          Enter your phone number
        </h1>
        <p className="text-muted-foreground mt-2">
          This helps us recognise you in the group.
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
            placeholder="0800 000 0000"
            value={phoneNumber}
            onChange={(e) => setPhoneNumber(e.target.value)}
            required
          />
           <p className="text-xs text-muted-foreground">
              No OTP. No spam. No calls.
          </p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="name">Your name (optional)</Label>
          <Input
            id="name"
            type="text"
            placeholder="e.g. Bisi"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
           <p className="text-xs text-muted-foreground">
              So others know it’s you.
            </p>
        </div>
        <Button type="submit" className="w-full" disabled={loading}>
          {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : "Join now"}
        </Button>
      </form>
      <p className="text-center text-xs text-muted-foreground">
        We won’t share your number with anyone.
      </p>
    </div>
  );
}
