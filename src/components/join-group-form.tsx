"use client";

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { AlertCircle, Loader2, Lock } from 'lucide-react';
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
  const [phoneNumber, setPhoneNumber] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const router = useRouter();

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
            groupId: group.id
        });

        if (result.error) {
            setError(result.error);
        } else {
            router.push(`/groups/${group.id}?new_member=true`);
        }
    } catch (e) {
        setError("We couldn’t connect right now. Check your internet and try again.");
    } finally {
        setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-sm space-y-6">
        <div className="text-center">
            <h1 className="text-3xl font-headline text-foreground">
            You’re invited to join
            </h1>
            <p className="text-2xl text-muted-foreground font-semibold">
            “{group.name}”
            </p>
        </div>

        <Card className="text-left">
            <CardHeader>
                <CardTitle>{group.name}</CardTitle>
                <CardDescription>Created by {group.creatorName}</CardDescription>
            </CardHeader>
            <CardContent>
                <p className="text-sm text-muted-foreground">{group.memberCount} members</p>
            </CardContent>
        </Card>

        {error && (
            <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Error</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
            </Alert>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
                <Label htmlFor="phone">Enter your phone number to join</Label>
                <Input
                    id="phone"
                    type="tel"
                    placeholder="0800 000 0000"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    required
                />
                <p className="text-xs text-muted-foreground flex items-center gap-2">
                    <Lock className="h-3 w-3" />
                    <span>Your number is only used to identify you in the group.</span>
                </p>
            </div>
            <Button type="submit" className="w-full" size="lg" disabled={loading}>
            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : "Accept & Join Group"}
            </Button>
        </form>
        <p className="text-center text-xs text-muted-foreground">
            No signup required. No OTP.
        </p>
    </div>
  );
}
