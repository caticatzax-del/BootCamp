import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export async function middleware(req: NextRequest) {
  // Simple pass-through for now. For a robust app we'd use @supabase/ssr
  // Since we are building a prototype, we will handle auth checking on the client side in layouts
  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
