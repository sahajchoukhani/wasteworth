export class SupabaseConfigError extends Error {
  public readonly code = 'SUPABASE_CONFIG_ERROR';
  constructor(message: string) {
    super(message);
    this.name = 'SupabaseConfigError';
  }
}

export interface SupabaseEnvStatus {
  configured: boolean;
  missingVars: string[];
  environment: 'production' | 'preview' | 'development';
  allowLocalFallback: boolean;
  isolationError: string | null;
}

export function getRuntimeEnvironment(): 'production' | 'preview' | 'development' {
  const vercelEnv = process.env.VERCEL_ENV;
  if (vercelEnv === 'production') return 'production';
  if (vercelEnv === 'preview') return 'preview';
  if (process.env.NODE_ENV === 'production') return 'production';
  return 'development';
}

export function inspectSupabaseEnv(): SupabaseEnvStatus {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || '';
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || '';
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';

  const missingVars: string[] = [];
  if (!url) missingVars.push('NEXT_PUBLIC_SUPABASE_URL');
  if (!anon) missingVars.push('NEXT_PUBLIC_SUPABASE_ANON_KEY');
  if (!service) missingVars.push('SUPABASE_SERVICE_ROLE_KEY');

  const environment = getRuntimeEnvironment();
  let isolationError: string | null = null;

  if (url) {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:' && environment !== 'development') {
        isolationError =
          'NEXT_PUBLIC_SUPABASE_URL must use https:// in preview and production.';
      }
      // Prevent Vercel preview deployments from ever accessing production data
      const prodRef = process.env.SUPABASE_PRODUCTION_PROJECT_REF?.trim();
      if (
        environment === 'preview' &&
        prodRef &&
        parsed.hostname.includes(prodRef)
      ) {
        isolationError =
          'Environment isolation violation: Vercel Preview deployment is configured with the production Supabase project reference.';
      }
    } catch {
      isolationError = 'NEXT_PUBLIC_SUPABASE_URL is not a valid URL.';
    }
  }

  // Only allow explicit local JSON fallback during local development when opted in
  // (or default off in production/preview so silent fallback can NEVER happen on Vercel).
  const allowLocalFallback =
    environment === 'development' &&
    process.env.WASTEWORTH_ALLOW_LOCAL_FALLBACK === 'true';

  const configured = missingVars.length === 0 && isolationError === null;

  return {
    configured,
    missingVars,
    environment,
    allowLocalFallback,
    isolationError,
  };
}

export function assertSupabaseEnv(): {
  url: string;
  anonKey: string;
  serviceRoleKey: string;
} {
  const status = inspectSupabaseEnv();
  if (status.isolationError) {
    throw new SupabaseConfigError(status.isolationError);
  }
  if (status.missingVars.length > 0) {
    throw new SupabaseConfigError(
      `Missing required Supabase environment variables in ${status.environment}: ${status.missingVars.join(', ')}. Configure them in .env.local (dev) or Vercel Environment Variables (preview/production).`
    );
  }
  return {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL!.trim(),
    anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!.trim(),
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY!.trim(),
  };
}
