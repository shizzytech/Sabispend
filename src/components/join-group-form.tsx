"use client";

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { AlertCircle, Loader2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { type Group } from '@/lib/definitions';

export function JoinGroupForm({ group }: { group: Group }) {
  const [phoneNumber, setPhoneNumber] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const { toast } = useToast();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Basic validation
    if (!phoneNumber.startsWith('+234') || phoneNumber.length < 14) {
      setError('Please enter a valid Nigerian phone number starting with +234, e.g., +234 801 234 5678.');
      return;
    }
    setLoading(true);
    setError(null);
    
    // Mock backend logic
    console.log(`Joining group ${group.name} with phone ${phoneNumber} and name ${displayName}`);
    
    setTimeout(() => {
      setLoading(false);
      toast({
        title: "You're in!",
        description: `You have successfully joined the group "${group.name}".`,
      });
      // In a real app, we'd store a participant_id locally
      // and then redirect.
      router.push(`/groups/${group.id}`);
    }, 1000);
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
            placeholder="+234 801 234 5678"
            value={phoneNumber}
            onChange={(e) => setPhoneNumber(e.target.value)}
            required
          />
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
