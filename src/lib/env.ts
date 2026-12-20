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

export function getSupabaseUrl(): string {
  return process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || '';
}

/**
 * Supports modern NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY first, with backward
 * compatibility for legacy NEXT_PUBLIC_SUPABASE_ANON_KEY.
 */
export function getSupabasePublicKey(): string {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    ''
  );
}

/**
 * Server-only secret key. Supports modern SUPABASE_SECRET_KEY first, with
 * backward compatibility for legacy SUPABASE_SERVICE_ROLE_KEY.
 * NEVER import or call from a client component.
 */
export function getSupabaseSecretKey(): string {
  return (
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    ''
  );
}

export function inspectSupabaseEnv(): SupabaseEnvStatus {
  const url = getSupabaseUrl();
  const publicKey = getSupabasePublicKey();
  const secretKey = getSupabaseSecretKey();

  const missingVars: string[] = [];
  if (!url) missingVars.push('NEXT_PUBLIC_SUPABASE_URL');
  if (!publicKey) missingVars.push('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
  if (!secretKey) missingVars.push('SUPABASE_SECRET_KEY');

  const environment = getRuntimeEnvironment();
  let isolationError: string | null = null;

  if (url) {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:' && environment !== 'development') {
        isolationError =
          'NEXT_PUBLIC_SUPABASE_URL must use https:// in preview and production.';
      }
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
  publicKey: string;
  secretKey: string;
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
    url: getSupabaseUrl(),
    publicKey: getSupabasePublicKey(),
    secretKey: getSupabaseSecretKey(),
  };
}
