import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import Link from 'next/link';

export default function AuthSuccessPage() {
    return (
        <div className="flex min-h-screen w-full flex-col items-center justify-center bg-background p-4">
            <Card className="w-full max-w-md text-center">
                <CardHeader className="items-center">
                    <CardTitle className="font-headline text-4xl">You’re all set 🎉</CardTitle>
                    <CardDescription className="text-base pt-2">
                        Your groups, balances, and reminders have been saved successfully.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <Button asChild size="lg" className="w-full mt-4">
                        <Link href="/dashboard">Continue to SabiSpend</Link>
                    </Button>
                </CardContent>
            </Card>
        </div>
    );
}
