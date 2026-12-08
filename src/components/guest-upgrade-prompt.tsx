'use client';

import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import Link from 'next/link';
import { KeyRound, Group, UserPlus } from 'lucide-react';

export function GuestUpgradePrompt() {
    return (
        <Card className="mb-8 animate-in fade-in bg-muted/30">
            <CardContent className="p-6">
                <div className="flex flex-col md:flex-row items-center gap-6">
                    <div className="flex-1">
                        <h3 className="font-semibold text-lg mb-2">You’re using SabiSpend as a guest</h3>
                        <p className="text-muted-foreground mb-4">Create a free account to:</p>
                        <ul className="space-y-2 text-sm text-muted-foreground">
                            <li className="flex items-center gap-3">
                                <KeyRound className="h-4 w-4 text-primary" />
                                <span>Recover access if you change your phone</span>
                            </li>
                             <li className="flex items-center gap-3">
                                <Group className="h-4 w-4 text-primary" />
                                <span>Manage multiple groups</span>
                            </li>
                             <li className="flex items-center gap-3">
                                <UserPlus className="h-4 w-4 text-primary" />
                                <span>Become a group admin</span>
                            </li>
                        </ul>
                    </div>
                    <div className="flex flex-col sm:flex-row lg:flex-col gap-2 flex-shrink-0">
                         <Button asChild size="lg">
                            <Link href="/login">Create Free Account</Link>
                        </Button>
                        <Button asChild variant="outline" size="lg">
                            <Link href="/profile">Guest Profile &amp; Groups</Link>
                        </Button>
                    </div>
                </div>
            </CardContent>
        </Card>
    );
}
