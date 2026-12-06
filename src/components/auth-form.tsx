"use client";

import { Suspense } from 'react';
import AuthFormContent from './auth-form-content';

export default function AuthForm() {
    return (
        <Suspense fallback={<div>Loading...</div>}>
            <AuthFormContent />
        </Suspense>
    );
}
