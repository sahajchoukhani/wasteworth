import { SEED_PRODUCTS } from '@/lib/catalog';
import { SupabaseConfigError } from '@/lib/env';
import { listProducts } from '@/lib/storage';
import { WasteWorthHomeClient } from '@/components/WasteWorthHomeClient';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  let products = SEED_PRODUCTS;
  try {
    products = await listProducts(false);
  } catch (err) {
    if (err instanceof SupabaseConfigError) {
      console.error('[HomePage] Supabase not configured, rendering read-only catalog seed:', err.message);
    } else {
      console.error('[HomePage] Failed to fetch products:', err);
    }
  }
  return <WasteWorthHomeClient initialProducts={products} />;
}
