'use server';

import { redirect } from 'next/navigation';

export async function logout() {
  // This is a mock logout. In a real app, you would clear the session.
  console.log('Mock logout');
  redirect('/login');
}
