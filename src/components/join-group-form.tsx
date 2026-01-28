"use client";

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { AlertCircle, Loader2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { joinGroup } from '@/app/actions';

type GroupInfo = {
    id: string;
    name: string;
}

export function JoinGroupForm({ group }: { group: GroupInfo }) {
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
      // In a real app, we'd store a participant_id locally
      // and then redirect. For now, just a simple redirect.
      // We also refresh to make sure the new member list is fetched on the group page.
      router.push(`/groups/${group.id}`);
      router.refresh();
    }
  };

  return (
    <div className="w-full max-w-sm space-y-6">
      <div className="text-center">
        <h1 className="text-3xl font-headline text-foreground">
          Join "{group.name}"
        </h1>
        <p className="text-muted-foreground mt-2">
          Enter your details to join the group. No signup required.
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
              Use international format (e.g. +234...).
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
        </div>
        <Button type="submit" disabled={loading} className="w-full">
          {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {loading ? 'Joining...' : 'Join Group'}
        </Button>
      </form>
    </div>
  );
}
