import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import { ShieldCheck } from 'lucide-react';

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
                <CardHeader className="items-center">
                    <ShieldCheck className="h-12 w-12 text-primary mb-4" />
                    <CardTitle className="font-headline text-3xl">Protect your records</CardTitle>
                    <CardDescription className="text-base pt-2 max-w-md mx-auto">
                        Without an account, your data stays only on this device. If you change phone or clear your browser, it may be lost. Create a free account to back it up safely.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <div className="flex flex-col gap-2 pt-8">
                        <Button asChild size="lg">
                            <Link href="/login">Protect My Data</Link>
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
