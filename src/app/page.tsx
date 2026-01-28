import { Button } from '@/components/ui/button';
import Link from 'next/link';

export default function WelcomePage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4">
      <main className="flex flex-1 flex-col items-center justify-center space-y-6 text-center">
        <h1 className="text-6xl font-headline text-foreground">SabiSpend</h1>
        <p className="text-xl text-muted-foreground">
          Track shared expenses together — without stress.
        </p>
        <div className="flex flex-col space-y-4 w-full max-w-xs pt-8">
          <Button asChild size="lg">
            <Link href="/login">Get Started</Link>
          </Button>
          <Button asChild variant="outline" size="lg">
            <Link href="/login">I have a group invite</Link>
          </Button>
        </div>
      </main>
    </div>
  );
}
