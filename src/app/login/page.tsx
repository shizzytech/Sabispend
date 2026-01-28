import AuthForm from '@/components/auth-form';
import { Suspense } from 'react';

export default function LoginPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4">
        <Suspense fallback={<div className="text-center"><p>Loading...</p></div>}>
            <AuthForm />
        </Suspense>
    </div>
  );
}
