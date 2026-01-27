import AuthForm from '@/components/auth-form';

export default function LoginPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4">
       <div className="absolute top-8 text-center">
         <h1 className="text-5xl font-headline text-foreground">Ajo Pal</h1>
         <p className="text-muted-foreground mt-2">The app that says what you're afraid to say.</p>
       </div>
      <AuthForm />
    </div>
  );
}
