import { NextResponse } from 'next/server';
import { inspectSupabaseEnv } from '@/lib/env';
import { getBackendMode } from '@/lib/storage';

export async function GET() {
  const status = inspectSupabaseEnv();
  const backendMode = getBackendMode();
  const ok =
    backendMode === 'supabase' ||
    (status.environment === 'development' && status.allowLocalFallback);

  return NextResponse.json(
    {
      ok,
      environment: status.environment,
      backendMode,
      missingEnvVars: status.missingVars,
      isolationError: status.isolationError,
    },
    { status: ok ? 200 : 503 }
  );
}
