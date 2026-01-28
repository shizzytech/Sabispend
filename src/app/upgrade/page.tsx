import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
                    <CardTitle className="font-headline text-3xl">People use SabiSpend to avoid money wahala</CardTitle>
                    <CardDescription className="text-base pt-2">
                        Friends, housemates, church groups, trips, and family contributions —
                        all stay organised when accounts are saved.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <div className="flex flex-col gap-2 pt-8">
                        <Button asChild size="lg">
                            <Link href="/login">Secure my groups</Link>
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
