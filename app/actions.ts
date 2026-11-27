'use server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

export async function signOut() {
  const cookieStore = await cookies();
  cookieStore.delete('lookupdost_session');
  redirect('https://salesdost.zopper.com/work');
}
