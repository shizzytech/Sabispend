import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Check } from 'lucide-react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';

export default async function UpgradePage() {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();

    // If user is already logged in, they shouldn't be here.
    if (user) {
        redirect('/dashboard');
    }

    return (
        <div className="flex min-h-screen w-full flex-col items-center justify-center bg-background p-4">
            <Card className="w-full max-w-lg text-center">
                <CardHeader>
                    <CardTitle className="font-headline text-3xl">Save your SabiSpend activity</CardTitle>
                    <CardDescription className="text-base pt-2">
                        You’ve started tracking shared expenses.
                        Create an account so nothing gets lost and everyone stays in sync.
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-8">
                    <ul className="space-y-3 text-left text-muted-foreground w-fit mx-auto">
                        <li className="flex items-center gap-2"><Check className="h-5 w-5 text-primary" /> Keep your groups safe</li>
                        <li className="flex items-center gap-2"><Check className="h-5 w-5 text-primary" /> Access your records on any device</li>
                        <li className="flex items-center gap-2"><Check className="h-5 w-5 text-primary" /> Never lose who owes who</li>
                        <li className="flex items-center gap-2"><Check className="h-5 w-5 text-primary" /> Get reminders sent automatically</li>
                    </ul>

                    <div className="flex flex-col gap-2">
                        <Button asChild size="lg">
                            <Link href="/login">Create free account</Link>
                        </Button>
                        <Button asChild variant="link" className="text-muted-foreground">
                            <Link href="/dashboard?continue_as_guest=true">Continue as guest (for now)</Link>
                        </Button>
                        <p className="text-xs text-muted-foreground">You can upgrade anytime.</p>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}
