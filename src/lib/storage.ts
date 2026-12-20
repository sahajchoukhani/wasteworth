import fs from 'fs';
import path from 'path';
import { SEED_PRODUCTS } from './catalog';
import { inspectSupabaseEnv } from './env';
import { getSupabaseAdmin } from './supabase/server';
import {
  AllowedImageMime,
  detectImageMimeType,
  isSafeStoragePath,
  UploadFolder,
} from './validation';
import { hashTrackingToken, safeEqual } from './tracking';
import {
  CustomCreationRequest,
  DecorEnquiry,
  ORDER_STATUS_LABELS,
  ProductCategory,
  ProductItem,
  RequestStatus,
  SubmissionsStore,
} from '@/types/wasteworth';

const PRIMARY_DATA_DIR = path.join(process.cwd(), 'data');
const PRIMARY_FILE = path.join(PRIMARY_DATA_DIR, 'submissions.json');
const PRIVATE_BUCKET = 'customer-uploads';
const PUBLIC_PRODUCT_BUCKET = 'product-images';

const EMPTY_STORE: SubmissionsStore = {
  products: [...SEED_PRODUCTS],
  requests: [],
  decorEnquiries: [],
};

export function getBackendMode(): 'supabase' | 'local-fallback' | 'unconfigured' {
  const status = inspectSupabaseEnv();
  if (status.configured) return 'supabase';
  if (status.allowLocalFallback) return 'local-fallback';
  return 'unconfigured';
}

function readLocalDevStore(): SubmissionsStore {
  if (!fs.existsSync(/*turbopackIgnore: true*/ PRIMARY_DATA_DIR)) {
    fs.mkdirSync(/*turbopackIgnore: true*/ PRIMARY_DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(/*turbopackIgnore: true*/ PRIMARY_FILE)) {
    fs.writeFileSync(
      /*turbopackIgnore: true*/ PRIMARY_FILE,
      JSON.stringify(EMPTY_STORE, null, 2),
      'utf-8'
    );
    return { products: [...SEED_PRODUCTS], requests: [], decorEnquiries: [] };
  }
  const raw = fs.readFileSync(/*turbopackIgnore: true*/ PRIMARY_FILE, 'utf-8');
  const parsed = JSON.parse(raw) as Partial<SubmissionsStore>;
  return {
    products:
      Array.isArray(parsed.products) && parsed.products.length > 0
        ? parsed.products
        : [...SEED_PRODUCTS],
    requests: Array.isArray(parsed.requests) ? parsed.requests : [],
    decorEnquiries: Array.isArray(parsed.decorEnquiries)
      ? parsed.decorEnquiries
      : [],
  };
}

function writeLocalDevStore(store: SubmissionsStore): void {
  if (!fs.existsSync(/*turbopackIgnore: true*/ PRIMARY_DATA_DIR)) {
    fs.mkdirSync(/*turbopackIgnore: true*/ PRIMARY_DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(
    /*turbopackIgnore: true*/ PRIMARY_FILE,
    JSON.stringify(store, null, 2),
    'utf-8'
  );
}

export function generateReferenceNumber(prefix: 'WW' | 'WWF'): string {
  const year = new Date().getFullYear();
  const randomPart = Math.floor(1000 + Math.random() * 9000);
  const alpha = String.fromCharCode(65 + Math.floor(Math.random() * 26));
  return `${prefix}-${year}-${randomPart}${alpha}`;
}

/* ===========================
 * PRODUCTS
 * =========================== */

function mapProductRow(row: Record<string, unknown>): ProductItem {
  return {
    id: String(row.id),
    slug: String(row.slug),
    name: String(row.name),
    category: row.category as ProductCategory,
    shortDescription: String(row.description),
    materialUsed: String(row.material),
    indicativePrice: String(row.indicative_price),
    image: String(row.image_url),
    customizationAvailable: Array.isArray(row.customization_available)
      ? (row.customization_available as string[])
      : [],
    isConceptRender: Boolean(row.is_concept_render),
    isActive: Boolean(row.is_active),
    displayOrder: Number(row.display_order ?? 0),
    createdAt: row.created_at ? String(row.created_at) : undefined,
  };
}

export async function listProducts(includeInactive = false): Promise<ProductItem[]> {
  const sb = getSupabaseAdmin();
  if (sb) {
    let query = sb
      .from('products')
      .select('*')
      .order('display_order', { ascending: true });
    if (!includeInactive) {
      query = query.eq('is_active', true);
    }
    const { data, error } = await query;
    if (error) {
      throw new Error(`Failed to fetch products from Supabase: ${error.message}`);
    }
    return (data || []).map((row) => mapProductRow(row));
  }

  // Only reached when WASTEWORTH_ALLOW_LOCAL_FALLBACK=true in development
  const local = readLocalDevStore();
  return includeInactive
    ? local.products
    : local.products.filter((p) => p.isActive);
}

export async function createProduct(
  input: Omit<ProductItem, 'id' | 'createdAt'>
): Promise<ProductItem> {
  const sb = getSupabaseAdmin();
  if (sb) {
    const { data, error } = await sb
      .from('products')
      .insert({
        name: input.name,
        slug: input.slug,
        description: input.shortDescription,
        category: input.category,
        material: input.materialUsed,
        indicative_price: input.indicativePrice,
        image_url: input.image,
        customization_available: input.customizationAvailable,
        is_concept_render: Boolean(input.isConceptRender),
        is_active: input.isActive,
        display_order: input.displayOrder,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return mapProductRow(data);
  }

  const store = readLocalDevStore();
  const created: ProductItem = {
    ...input,
    id: `ww-prod-${Date.now()}`,
    createdAt: new Date().toISOString(),
  };
  store.products.push(created);
  writeLocalDevStore(store);
  return created;
}

export async function updateProduct(
  id: string,
  updates: Partial<ProductItem>
): Promise<ProductItem | null> {
  const sb = getSupabaseAdmin();
  if (sb) {
    const patch: Record<string, unknown> = {};
    if (updates.name !== undefined) patch.name = updates.name;
    if (updates.shortDescription !== undefined)
      patch.description = updates.shortDescription;
    if (updates.category !== undefined) patch.category = updates.category;
    if (updates.materialUsed !== undefined) patch.material = updates.materialUsed;
    if (updates.indicativePrice !== undefined)
      patch.indicative_price = updates.indicativePrice;
    if (updates.image !== undefined) patch.image_url = updates.image;
    if (updates.customizationAvailable !== undefined)
      patch.customization_available = updates.customizationAvailable;
    if (updates.isActive !== undefined) patch.is_active = updates.isActive;
    if (updates.displayOrder !== undefined) patch.display_order = updates.displayOrder;

    const { data, error } = await sb
      .from('products')
      .update(patch)
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    return mapProductRow(data);
  }

  const store = readLocalDevStore();
  const idx = store.products.findIndex((p) => p.id === id);
  if (idx === -1) return null;
  store.products[idx] = { ...store.products[idx], ...updates };
  writeLocalDevStore(store);
  return store.products[idx];
}

/* ===========================
 * STORAGE: PRIVATE (customer-uploads) & PUBLIC (product-images)
 * =========================== */

function extFromMime(mime: AllowedImageMime): string {
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  return 'jpg';
}

export async function uploadPrivateFile(
  buffer: Buffer,
  originalName: string,
  mimeType: AllowedImageMime,
  folder: 'materials' | 'logos' | 'references',
  uploadSessionHash?: string | null
): Promise<{ storagePath: string }> {
  const uniqueName = `${folder}/${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 10)}.${extFromMime(mimeType)}`;

  const sb = getSupabaseAdmin();
  if (sb) {
    const { error } = await sb.storage
      .from(PRIVATE_BUCKET)
      .upload(uniqueName, buffer, {
        contentType: mimeType,
        upsert: false,
      });
    if (error) throw new Error(`Supabase private upload failed: ${error.message}`);

    const insertRow: Record<string, unknown> = {
      bucket_id: PRIVATE_BUCKET,
      storage_path: uniqueName,
      original_name: originalName.slice(0, 200),
      mime_type: mimeType,
      size_bytes: buffer.length,
      folder,
    };
    if (uploadSessionHash) {
      insertRow.upload_session_hash = uploadSessionHash;
    }

    const { error: assetErr } = await sb.from('uploaded_assets').insert(insertRow);
    if (assetErr && assetErr.message.includes('upload_session_hash')) {
      delete insertRow.upload_session_hash;
      await sb.from('uploaded_assets').insert(insertRow);
    } else if (assetErr) {
      console.warn('[storage] uploaded_assets insert skipped:', assetErr.message);
    }

    return { storagePath: uniqueName };
  }

  // Strictly dev-only fallback (WASTEWORTH_ALLOW_LOCAL_FALLBACK=true)
  const localDir = path.join(PRIMARY_DATA_DIR, 'uploads', folder);
  fs.mkdirSync(/*turbopackIgnore: true*/ localDir, { recursive: true });
  fs.writeFileSync(
    /*turbopackIgnore: true*/ path.join(PRIMARY_DATA_DIR, 'uploads', uniqueName),
    buffer
  );
  return { storagePath: uniqueName };
}

export async function uploadProductImage(
  buffer: Buffer,
  originalName: string,
  mimeType: AllowedImageMime
): Promise<{ storagePath: string; publicUrl: string }> {
  const uniqueName = `products/${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 10)}.${extFromMime(mimeType)}`;

  const sb = getSupabaseAdmin();
  if (!sb) {
    throw new Error('Supabase must be configured to upload product images.');
  }

  const { error } = await sb.storage
    .from(PUBLIC_PRODUCT_BUCKET)
    .upload(uniqueName, buffer, {
      contentType: mimeType,
      upsert: false,
    });
  if (error) throw new Error(`Supabase product image upload failed: ${error.message}`);

  const { data: pub } = sb.storage
    .from(PUBLIC_PRODUCT_BUCKET)
    .getPublicUrl(uniqueName);

  const { error: assetErr } = await sb.from('uploaded_assets').insert({
    bucket_id: PUBLIC_PRODUCT_BUCKET,
    storage_path: uniqueName,
    original_name: originalName.slice(0, 200),
    mime_type: mimeType,
    size_bytes: buffer.length,
    folder: 'products',
  });
  if (assetErr) {
    console.warn('[storage] uploaded_assets insert skipped:', assetErr.message);
  }

  return { storagePath: uniqueName, publicUrl: pub.publicUrl };
}

export async function createSignedUploadSlot(
  originalName: string,
  mimeType: AllowedImageMime,
  sizeBytes: number,
  folder: UploadFolder,
  uploadSessionHash?: string | null
): Promise<{
  bucket: string;
  storagePath: string;
  signedUrl: string;
  token: string;
}> {
  const bucket = folder === 'products' ? PUBLIC_PRODUCT_BUCKET : PRIVATE_BUCKET;
  const storagePath = `${folder}/${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 10)}.${extFromMime(mimeType)}`;

  const sb = getSupabaseAdmin();
  if (!sb) {
    throw new Error('Supabase Storage is required for signed direct uploads.');
  }

  const { data, error } = await sb.storage
    .from(bucket)
    .createSignedUploadUrl(storagePath, { upsert: false });

  if (error || !data) {
    throw new Error(`Could not create signed upload URL: ${error?.message || 'unknown'}`);
  }

  const insertRow: Record<string, unknown> = {
    bucket_id: bucket,
    storage_path: storagePath,
    original_name: originalName.slice(0, 200),
    mime_type: mimeType,
    size_bytes: sizeBytes,
    folder,
  };
  if (uploadSessionHash && folder !== 'products') {
    insertRow.upload_session_hash = uploadSessionHash;
  }

  const { error: assetErr } = await sb.from('uploaded_assets').insert(insertRow);
  if (assetErr && assetErr.message.includes('upload_session_hash')) {
    delete insertRow.upload_session_hash;
    await sb.from('uploaded_assets').insert(insertRow);
  } else if (assetErr) {
    console.warn('[storage] uploaded_assets pending insert skipped:', assetErr.message);
  }

  return {
    bucket,
    storagePath,
    signedUrl: data.signedUrl,
    token: data.token,
  };
}

export async function verifyUploadedObjectMagicBytes(
  bucket: 'customer-uploads' | 'product-images',
  storagePath: string,
  expectedMime?: string
): Promise<{
  verified: boolean;
  mimeType?: AllowedImageMime;
  publicUrl?: string;
  error?: string;
}> {
  const sb = getSupabaseAdmin();
  if (!sb) {
    throw new Error('Supabase Storage is required to verify uploaded objects.');
  }

  const { data: blob, error } = await sb.storage.from(bucket).download(storagePath);
  if (error || !blob) {
    return { verified: false, error: 'Uploaded file could not be found in storage.' };
  }

  const headerBuf = Buffer.from(await blob.slice(0, 32).arrayBuffer());
  const detectedMime = detectImageMimeType(headerBuf);

  if (!detectedMime || (expectedMime && detectedMime !== expectedMime)) {
    // Only delete unattached objects so verification can never affect an existing submission
    const { data: asset } = await sb
      .from('uploaded_assets')
      .select('id, request_id, decor_enquiry_id')
      .eq('storage_path', storagePath)
      .maybeSingle();

    if (!asset || (!asset.request_id && !asset.decor_enquiry_id)) {
      await sb.storage.from(bucket).remove([storagePath]);
      await sb
        .from('uploaded_assets')
        .delete()
        .eq('storage_path', storagePath)
        .is('request_id', null)
        .is('decor_enquiry_id', null);
    }
    return {
      verified: false,
      error:
        'Uploaded file content failed image signature verification and was removed.',
    };
  }

  let publicUrl: string | undefined;
  if (bucket === PUBLIC_PRODUCT_BUCKET) {
    publicUrl = sb.storage.from(PUBLIC_PRODUCT_BUCKET).getPublicUrl(storagePath)
      .data.publicUrl;
  }

  return { verified: true, mimeType: detectedMime, publicUrl };
}

export class AssetOwnershipError extends Error {
  status: number;
  constructor(message: string, status = 409) {
    super(message);
    this.name = 'AssetOwnershipError';
    this.status = status;
  }
}

async function assertClaimablePrivateAssets(
  sb: NonNullable<ReturnType<typeof getSupabaseAdmin>>,
  rawPaths: string[],
  callerSessionHash?: string | null
): Promise<string[]> {
  const uniquePaths = Array.from(new Set(rawPaths.filter(isSafeStoragePath)));
  if (uniquePaths.length === 0) return [];

  let rows: Array<Record<string, unknown>> | null = null;
  const primary = await sb
    .from('uploaded_assets')
    .select('storage_path, bucket_id, folder, request_id, decor_enquiry_id, upload_session_hash')
    .in('storage_path', uniquePaths);

  if (primary.error && primary.error.message.includes('upload_session_hash')) {
    const fallback = await sb
      .from('uploaded_assets')
      .select('storage_path, bucket_id, folder, request_id, decor_enquiry_id')
      .in('storage_path', uniquePaths);
    if (fallback.error) {
      throw new Error(`Could not verify uploaded assets: ${fallback.error.message}`);
    }
    rows = (fallback.data || []) as Array<Record<string, unknown>>;
  } else if (primary.error) {
    throw new Error(`Could not verify uploaded assets: ${primary.error.message}`);
  } else {
    rows = (primary.data || []) as Array<Record<string, unknown>>;
  }

  const byPath = new Map(
    rows.map((r) => [String(r.storage_path), r])
  );

  for (const p of uniquePaths) {
    const row = byPath.get(p);
    if (!row) {
      throw new AssetOwnershipError(
        'One or more uploaded files could not be verified. Please re-upload and try again.',
        400
      );
    }
    if (row.bucket_id !== PRIVATE_BUCKET || row.folder === 'products') {
      throw new AssetOwnershipError(
        'Invalid asset bucket referenced in submission.',
        400
      );
    }
    if (row.request_id || row.decor_enquiry_id) {
      throw new AssetOwnershipError(
        'An uploaded file is already attached to another submission.',
        409
      );
    }
    const storedSessionHash = row.upload_session_hash
      ? String(row.upload_session_hash)
      : null;
    if (storedSessionHash) {
      if (!callerSessionHash || !safeEqual(callerSessionHash, storedSessionHash)) {
        throw new AssetOwnershipError(
          'You do not have permission to attach one or more uploaded files. Please re-upload them in this session.',
          403
        );
      }
    }
  }

  return uniquePaths;
}

async function cleanupUnreferencedCustomerIfCreated(
  sb: NonNullable<ReturnType<typeof getSupabaseAdmin>>,
  customerId: string | null,
  wasCreated: boolean
): Promise<void> {
  if (!wasCreated || !customerId) return;
  try {
    const [reqCnt, decCnt] = await Promise.all([
      sb
        .from('customization_requests')
        .select('id', { count: 'exact', head: true })
        .eq('customer_id', customerId),
      sb
        .from('decor_enquiries')
        .select('id', { count: 'exact', head: true })
        .eq('customer_id', customerId),
    ]);
    if ((reqCnt.count ?? 0) === 0 && (decCnt.count ?? 0) === 0) {
      await sb.from('customers').delete().eq('id', customerId);
    }
  } catch {
    // Non-fatal cleanup safety
  }
}

export async function cleanupAbandonedUploads(
  olderThanHours = 24
): Promise<{
  deletedCount: number;
  deletedPaths: string[];
  skippedReferencedCount: number;
}> {
  const sb = getSupabaseAdmin();
  if (!sb) {
    throw new Error('Supabase Storage is required for abandoned upload cleanup.');
  }

  const cutoff = new Date(Date.now() - olderThanHours * 3600_000).toISOString();
  const { data: staleRows, error } = await sb
    .from('uploaded_assets')
    .select('id, storage_path')
    .eq('bucket_id', PRIVATE_BUCKET)
    .neq('folder', 'products')
    .is('request_id', null)
    .is('decor_enquiry_id', null)
    .lt('created_at', cutoff)
    .limit(100);

  if (error) throw new Error(error.message);
  if (!staleRows || staleRows.length === 0) {
    return { deletedCount: 0, deletedPaths: [], skippedReferencedCount: 0 };
  }

  // Cross-check live request and enquiry references so cleanup never deletes an active asset
  const [reqRes, decorRes] = await Promise.all([
    sb
      .from('customization_requests')
      .select('uploaded_image_paths, reference_image_paths, logo_path'),
    sb.from('decor_enquiries').select('logo_path'),
  ]);

  if (reqRes.error) {
    throw new Error(`Cleanup reference check failed: ${reqRes.error.message}`);
  }
  if (decorRes.error) {
    throw new Error(`Cleanup reference check failed: ${decorRes.error.message}`);
  }

  const referencedPaths = new Set<string>();
  for (const r of reqRes.data || []) {
    if (Array.isArray(r.uploaded_image_paths)) {
      for (const p of r.uploaded_image_paths) referencedPaths.add(String(p));
    }
    if (Array.isArray(r.reference_image_paths)) {
      for (const p of r.reference_image_paths) referencedPaths.add(String(p));
    }
    if (r.logo_path) referencedPaths.add(String(r.logo_path));
  }
  for (const d of decorRes.data || []) {
    if (d.logo_path) referencedPaths.add(String(d.logo_path));
  }

  const safeToDelete = staleRows.filter(
    (r) => !referencedPaths.has(String(r.storage_path))
  );
  const skippedReferencedCount = staleRows.length - safeToDelete.length;

  if (safeToDelete.length === 0) {
    return { deletedCount: 0, deletedPaths: [], skippedReferencedCount };
  }

  const paths = safeToDelete.map((r) => r.storage_path as string);
  const ids = safeToDelete.map((r) => r.id as string);

  const { error: removeErr } = await sb.storage
    .from(PRIVATE_BUCKET)
    .remove(paths);
  if (removeErr) {
    throw new Error(`Failed to remove abandoned storage objects: ${removeErr.message}`);
  }

  const { error: delErr } = await sb
    .from('uploaded_assets')
    .delete()
    .in('id', ids)
    .is('request_id', null)
    .is('decor_enquiry_id', null);
  if (delErr) {
    throw new Error(`Failed to remove abandoned asset metadata: ${delErr.message}`);
  }

  return { deletedCount: paths.length, deletedPaths: paths, skippedReferencedCount };
}

export async function createSignedAdminUrl(
  storagePath: string
): Promise<string | undefined> {
  if (!isSafeStoragePath(storagePath)) return undefined;

  const sb = getSupabaseAdmin();
  if (sb) {
    const { data, error } = await sb.storage
      .from(PRIVATE_BUCKET)
      .createSignedUrl(storagePath, 300);
    if (error) {
      console.error('[storage] signed URL error:', error.message);
      return undefined;
    }
    return data?.signedUrl;
  }

  // Dev-only fallback
  try {
    const uploadsRoot = path.resolve(PRIMARY_DATA_DIR, 'uploads');
    const resolved = path.resolve(uploadsRoot, storagePath);
    if (!resolved.startsWith(uploadsRoot + path.sep)) return undefined;
    if (fs.existsSync(/*turbopackIgnore: true*/ resolved)) {
      const buf = fs.readFileSync(/*turbopackIgnore: true*/ resolved);
      const ext = path.extname(storagePath).toLowerCase();
      const mime =
        ext === '.png'
          ? 'image/png'
          : ext === '.webp'
          ? 'image/webp'
          : 'image/jpeg';
      return `data:${mime};base64,${buf.toString('base64')}`;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

/* ===========================
 * CUSTOMERS (normalized helper)
 * =========================== */

async function upsertCustomer(
  fullName: string,
  email: string,
  phone: string,
  city: string,
  address: string,
  preferredContact: 'WhatsApp' | 'Email' | 'Phone'
): Promise<{ id: string | null; created: boolean }> {
  const sb = getSupabaseAdmin();
  if (!sb) return { id: null, created: false };

  const normalizedEmail = email.trim().toLowerCase();
  const { data: existing } = await sb
    .from('customers')
    .select('id')
    .eq('email', normalizedEmail)
    .maybeSingle();

  if (existing?.id) {
    await sb
      .from('customers')
      .update({
        full_name: fullName,
        phone,
        city,
        address,
        preferred_contact: preferredContact,
      })
      .eq('id', existing.id);
    return { id: existing.id as string, created: false };
  }

  const { data: inserted, error } = await sb
    .from('customers')
    .insert({
      full_name: fullName,
      email: normalizedEmail,
      phone,
      city,
      address,
      preferred_contact: preferredContact,
    })
    .select('id')
    .single();

  if (error) {
    console.warn('[storage] customer upsert skipped:', error.message);
    return { id: null, created: false };
  }
  return { id: inserted?.id ?? null, created: Boolean(inserted?.id) };
}

/* ===========================
 * CUSTOMIZATION REQUESTS
 * =========================== */

export async function saveCustomRequest(
  payload: Omit<
    CustomCreationRequest,
    | 'id'
    | 'referenceNumber'
    | 'createdAt'
    | 'updatedAt'
    | 'status'
    | 'adminNotes'
    | 'estimatedPrice'
    | 'finalQuotedPrice'
  >,
  uploadSessionHash?: string | null
): Promise<CustomCreationRequest> {
  const referenceNumber = generateReferenceNumber('WW');
  const sb = getSupabaseAdmin();

  if (sb) {
    const safePaths = payload.uploadedImagePaths.filter(isSafeStoragePath);
    const safeRefPaths = (payload.referenceImagePaths || []).filter(
      isSafeStoragePath
    );
    const safeLogoPath = isSafeStoragePath(payload.customization.logoPath)
      ? payload.customization.logoPath
      : null;

    // Idempotency guard: return existing row if the same submission key was already saved
    if (payload.idempotencyKey) {
      const { data: dup } = await sb
        .from('customization_requests')
        .select('*')
        .eq('idempotency_key', payload.idempotencyKey)
        .maybeSingle();
      if (dup) {
        return {
          id: dup.id,
          referenceNumber: dup.reference_number,
          createdAt: dup.created_at,
          updatedAt: dup.updated_at,
          status: dup.status as RequestStatus,
          adminNotes: dup.admin_notes || '',
          estimatedPrice: dup.estimated_price ?? null,
          finalQuotedPrice: dup.final_quoted_price ?? null,
          materials: dup.material_types || [],
          customMaterial: dup.custom_material || '',
          productType: dup.product_category,
          customization: payload.customization,
          uploadedImagePaths: dup.uploaded_image_paths || [],
          referenceImagePaths: dup.reference_image_paths || [],
          uploadedImages: payload.uploadedImages,
          customer: payload.customer,
        };
      }
    }

    // Verify all referenced private assets (including session ownership) BEFORE upserting customer
    const pathsToLink = await assertClaimablePrivateAssets(
      sb,
      [
        ...safePaths,
        ...safeRefPaths,
        ...(safeLogoPath ? [safeLogoPath] : []),
      ],
      uploadSessionHash
    );

    const customerRec = await upsertCustomer(
      payload.customer.fullName,
      payload.customer.email,
      payload.customer.phone,
      payload.customer.city,
      payload.customer.deliveryAddress,
      payload.customer.preferredContact
    );
    const customerId = customerRec.id;

    const { data, error } = await sb
      .from('customization_requests')
      .insert({
        reference_number: referenceNumber,
        customer_id: customerId,
        customer_name: payload.customer.fullName,
        email: payload.customer.email,
        phone: payload.customer.phone,
        city: payload.customer.city,
        address: payload.customer.deliveryAddress,
        preferred_contact: payload.customer.preferredContact,
        material_types: payload.materials,
        custom_material: payload.customMaterial,
        product_category: payload.productType,
        colour_preference: payload.customization.colourPreference,
        design_style: payload.customization.designStyle,
        size: payload.customization.size,
        pattern: payload.customization.pattern,
        personalization_text: payload.customization.personalText,
        special_instructions: payload.customization.specialInstructions,
        uploaded_image_paths: safePaths,
        reference_image_paths: safeRefPaths,
        logo_path: safeLogoPath,
        tracking_token_hash: payload.trackingTokenHash || null,
        idempotency_key: payload.idempotencyKey || null,
        status: 'NEW',
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);

    // Atomically claim and link uploaded assets to this request; rollback row if any claim fails
    if (pathsToLink.length > 0) {
      const { data: linkedRows, error: linkErr } = await sb
        .from('uploaded_assets')
        .update({ request_id: data.id })
        .in('storage_path', pathsToLink)
        .eq('bucket_id', PRIVATE_BUCKET)
        .neq('folder', 'products')
        .is('request_id', null)
        .is('decor_enquiry_id', null)
        .select('storage_path');

      if (linkErr || (linkedRows?.length ?? 0) !== pathsToLink.length) {
        await sb
          .from('uploaded_assets')
          .update({ request_id: null })
          .eq('request_id', data.id);
        await sb.from('customization_requests').delete().eq('id', data.id);
        await cleanupUnreferencedCustomerIfCreated(
          sb,
          customerId,
          customerRec.created
        );
        if (linkErr) {
          throw new Error(`Failed to attach uploaded files: ${linkErr.message}`);
        }
        throw new AssetOwnershipError(
          'An uploaded file was already attached to another submission.',
          409
        );
      }
    }

    return {
      id: data.id,
      referenceNumber: data.reference_number,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
      status: data.status as RequestStatus,
      adminNotes: data.admin_notes || '',
      estimatedPrice: data.estimated_price ?? null,
      finalQuotedPrice: data.final_quoted_price ?? null,
      materials: data.material_types || [],
      customMaterial: data.custom_material || '',
      productType: data.product_category,
      customization: payload.customization,
      uploadedImagePaths: data.uploaded_image_paths || [],
      uploadedImages: payload.uploadedImages,
      customer: payload.customer,
    };
  }

  const store = readLocalDevStore();
  const now = new Date().toISOString();
  const record: CustomCreationRequest = {
    ...payload,
    id: `req_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    referenceNumber,
    createdAt: now,
    updatedAt: now,
    status: 'NEW',
    adminNotes: '',
    estimatedPrice: null,
    finalQuotedPrice: null,
  };
  store.requests.unshift(record);
  writeLocalDevStore(store);
  return record;
}

export async function listCustomRequestsWithSignedUrls(): Promise<
  CustomCreationRequest[]
> {
  const sb = getSupabaseAdmin();
  let rows: CustomCreationRequest[] = [];

  if (sb) {
    const { data, error } = await sb
      .from('customization_requests')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    rows = (data || []).map((row) => ({
      id: row.id,
      referenceNumber: row.reference_number,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      status: row.status as RequestStatus,
      adminNotes: row.admin_notes || '',
      customerUpdateNote: row.customer_update_note || '',
      estimatedPrice: row.estimated_price ?? null,
      finalQuotedPrice: row.final_quoted_price ?? null,
      materials: row.material_types || [],
      customMaterial: row.custom_material || '',
      productType: row.product_category,
      customization: {
        colourPreference: row.colour_preference || '',
        colourHex: '#0E4456',
        designStyle: row.design_style || '',
        pattern: row.pattern || '',
        size: row.size || '',
        personalText: row.personalization_text || '',
        logoPath: row.logo_path || undefined,
        specialInstructions: row.special_instructions || '',
      },
      uploadedImagePaths: row.uploaded_image_paths || [],
      uploadedImages: (row.uploaded_image_paths || []).map(
        (p: string, idx: number) => ({
          id: `img_${idx}`,
          name: path.basename(p),
          size: 0,
          storagePath: p,
        })
      ),
      customer: {
        fullName: row.customer_name,
        email: row.email,
        phone: row.phone,
        city: row.city,
        deliveryAddress: row.address || '',
        preferredContact: row.preferred_contact || 'WhatsApp',
      },
    }));
  } else {
    rows = readLocalDevStore().requests;
  }

  return Promise.all(
    rows.map(async (r) => {
      const signedImages = await Promise.all(
        (r.uploadedImages || []).map(async (img) => {
          if (img.storagePath) {
            const signedUrl = await createSignedAdminUrl(img.storagePath);
            return { ...img, signedUrl };
          }
          return img;
        })
      );
      const logoSignedUrl = r.customization.logoPath
        ? await createSignedAdminUrl(r.customization.logoPath)
        : undefined;
      return {
        ...r,
        uploadedImages: signedImages,
        customization: { ...r.customization, logoSignedUrl },
      };
    })
  );
}

export async function trackCustomerOrder(
  referenceNumber: string,
  verification: { token: string }
): Promise<{
  referenceNumber: string;
  status: RequestStatus;
  statusLabel: string;
  productType: string;
  materials: string[];
  colourPreference: string;
  designStyle: string;
  pattern: string;
  size: string;
  personalText: string;
  estimatedPrice: number | null;
  finalQuotedPrice: number | null;
  customerUpdateNote: string;
  quotation: {
    id: string;
    version: number;
    status: string;
    basePriceInr: number;
    customizationFeeInr: number;
    materialFeeInr: number;
    discountInr: number;
    shippingFeeInr: number;
    finalTotalInr: number;
    currency: 'INR';
    validUntil: string | null;
    customerNotes: string;
    updatedAt: string;
  } | null;
  assetCount: number;
  createdAt: string;
  updatedAt: string;
} | null> {
  const normalizedRef = referenceNumber.trim().toUpperCase();
  const normalizedToken = verification.token.trim().toUpperCase();
  if (!normalizedRef || !normalizedToken) return null;

  const sb = getSupabaseAdmin();

  let row: {
    id?: string;
    reference_number: string;
    tracking_token_hash?: string | null;
    status: RequestStatus;
    product_category: string;
    material_types: string[];
    colour_preference: string;
    design_style: string;
    pattern: string;
    size: string;
    personalization_text: string;
    estimated_price: number | null;
    final_quoted_price: number | null;
    customer_update_note?: string | null;
    uploaded_image_paths: string[];
    reference_image_paths?: string[];
    logo_path?: string | null;
    created_at: string;
    updated_at: string;
  } | null = null;

  if (sb) {
    const primary = await sb
      .from('customization_requests')
      .select(
        'id, reference_number, tracking_token_hash, status, product_category, material_types, colour_preference, design_style, pattern, size, personalization_text, estimated_price, final_quoted_price, customer_update_note, uploaded_image_paths, reference_image_paths, logo_path, created_at, updated_at'
      )
      .eq('reference_number', normalizedRef)
      .maybeSingle();

    if (primary.error && primary.error.message.includes('customer_update_note')) {
      const fallback = await sb
        .from('customization_requests')
        .select(
          'id, reference_number, tracking_token_hash, status, product_category, material_types, colour_preference, design_style, pattern, size, personalization_text, estimated_price, final_quoted_price, uploaded_image_paths, reference_image_paths, logo_path, created_at, updated_at'
        )
        .eq('reference_number', normalizedRef)
        .maybeSingle();
      if (fallback.error) throw new Error(fallback.error.message);
      row = fallback.data as typeof row;
    } else if (primary.error) {
      throw new Error(primary.error.message);
    } else {
      row = primary.data as typeof row;
    }
  } else {
    const local = readLocalDevStore().requests.find(
      (r) => r.referenceNumber.toUpperCase() === normalizedRef
    );
    if (local) {
      row = {
        reference_number: local.referenceNumber,
        tracking_token_hash: local.trackingTokenHash || null,
        status: local.status,
        product_category: local.productType,
        material_types: local.materials,
        colour_preference: local.customization.colourPreference,
        design_style: local.customization.designStyle,
        pattern: local.customization.pattern,
        size: local.customization.size,
        personalization_text: local.customization.personalText,
        estimated_price: local.estimatedPrice,
        final_quoted_price: local.finalQuotedPrice,
        uploaded_image_paths: local.uploadedImagePaths || [],
        reference_image_paths: local.referenceImagePaths || [],
        logo_path: local.customization.logoPath || null,
        created_at: local.createdAt,
        updated_at: local.updatedAt,
      };
    }
  }

  if (!row || !row.tracking_token_hash) return null;

  const tokenOk = safeEqual(
    hashTrackingToken(normalizedToken),
    row.tracking_token_hash
  );
  if (!tokenOk) {
    return null;
  }

  const assetCount =
    (row.uploaded_image_paths?.length || 0) +
    (row.reference_image_paths?.length || 0) +
    (row.logo_path ? 1 : 0);

  let quotation: {
    id: string;
    version: number;
    status: string;
    basePriceInr: number;
    customizationFeeInr: number;
    materialFeeInr: number;
    discountInr: number;
    shippingFeeInr: number;
    finalTotalInr: number;
    currency: 'INR';
    validUntil: string | null;
    customerNotes: string;
    updatedAt: string;
  } | null = null;

  if (sb && row.id) {
    const qRes = await sb
      .from('quotations')
      .select(
        'id, version, status, base_price_paise, customization_fee_paise, material_fee_paise, discount_paise, shipping_fee_paise, final_total_paise, valid_until, customer_notes, updated_at'
      )
      .eq('request_id', row.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!qRes.error && qRes.data) {
      quotation = {
        id: String(qRes.data.id),
        version: Number(qRes.data.version || 1),
        status: String(qRes.data.status || 'ACTIVE'),
        basePriceInr: Number(qRes.data.base_price_paise || 0) / 100,
        customizationFeeInr: Number(qRes.data.customization_fee_paise || 0) / 100,
        materialFeeInr: Number(qRes.data.material_fee_paise || 0) / 100,
        discountInr: Number(qRes.data.discount_paise || 0) / 100,
        shippingFeeInr: Number(qRes.data.shipping_fee_paise || 0) / 100,
        finalTotalInr: Number(qRes.data.final_total_paise || 0) / 100,
        currency: 'INR',
        validUntil: qRes.data.valid_until ? String(qRes.data.valid_until) : null,
        customerNotes: String(qRes.data.customer_notes || ''),
        updatedAt: String(qRes.data.updated_at),
      };
    }
  }

  return {
    referenceNumber: row.reference_number,
    status: row.status,
    statusLabel: ORDER_STATUS_LABELS[row.status] || row.status,
    productType: row.product_category,
    materials: row.material_types || [],
    colourPreference: row.colour_preference || '',
    designStyle: row.design_style || '',
    pattern: row.pattern || '',
    size: row.size || '',
    personalText: row.personalization_text || '',
    estimatedPrice: row.estimated_price ?? null,
    finalQuotedPrice: row.final_quoted_price ?? null,
    customerUpdateNote: String(row.customer_update_note || ''),
    quotation,
    assetCount,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function updateCustomRequest(
  id: string,
  updates: {
    status?: RequestStatus;
    adminNotes?: string;
    customerUpdateNote?: string;
    estimatedPrice?: number | null;
    finalQuotedPrice?: number | null;
  }
): Promise<CustomCreationRequest | null> {
  const sb = getSupabaseAdmin();
  if (sb) {
    const patch: Record<string, unknown> = {};
    if (updates.status) patch.status = updates.status;
    if (typeof updates.adminNotes === 'string')
      patch.admin_notes = updates.adminNotes;
    if (typeof updates.customerUpdateNote === 'string')
      patch.customer_update_note = updates.customerUpdateNote;
    if (updates.estimatedPrice !== undefined)
      patch.estimated_price = updates.estimatedPrice;
    if (updates.finalQuotedPrice !== undefined)
      patch.final_quoted_price = updates.finalQuotedPrice;

    const { data, error } = await sb
      .from('customization_requests')
      .update(patch)
      .eq('id', id)
      .select('id')
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    const all = await listCustomRequestsWithSignedUrls();
    return all.find((r) => r.id === id) || null;
  }

  const store = readLocalDevStore();
  const idx = store.requests.findIndex((r) => r.id === id);
  if (idx === -1) return null;
  store.requests[idx] = {
    ...store.requests[idx],
    ...(updates.status ? { status: updates.status } : {}),
    ...(typeof updates.adminNotes === 'string'
      ? { adminNotes: updates.adminNotes }
      : {}),
    ...(updates.estimatedPrice !== undefined
      ? { estimatedPrice: updates.estimatedPrice }
      : {}),
    ...(updates.finalQuotedPrice !== undefined
      ? { finalQuotedPrice: updates.finalQuotedPrice }
      : {}),
    updatedAt: new Date().toISOString(),
  };
  writeLocalDevStore(store);
  return store.requests[idx];
}

/* ===========================
 * DECOR ENQUIRIES
 * =========================== */

export async function saveDecorEnquiry(
  payload: Omit<
    DecorEnquiry,
    'id' | 'referenceNumber' | 'createdAt' | 'updatedAt' | 'status' | 'adminNotes'
  > & { trackingTokenHash?: string },
  uploadSessionHash?: string | null
): Promise<DecorEnquiry> {
  const referenceNumber = generateReferenceNumber('WWF');
  const sb = getSupabaseAdmin();

  if (sb) {
    const safeLogoPath = isSafeStoragePath(payload.logoPath)
      ? payload.logoPath
      : null;

    // Verify asset claimability (including session ownership) BEFORE upserting customer
    if (safeLogoPath) {
      await assertClaimablePrivateAssets(sb, [safeLogoPath], uploadSessionHash);
    }

    const customerRec = await upsertCustomer(
      payload.contactName,
      payload.email,
      payload.phone,
      payload.city,
      '',
      'Email'
    );
    const customerId = customerRec.id;

    const { data, error } = await sb
      .from('decor_enquiries')
      .insert({
        reference_number: referenceNumber,
        customer_id: customerId,
        customer_name: payload.contactName,
        organization_name: payload.organizationName,
        email: payload.email,
        phone: payload.phone,
        city: payload.city,
        product_type: payload.productType,
        quantity: payload.approximateQuantity,
        logo_path: safeLogoPath,
        colour_preferences: payload.colourPreferences,
        design_preferences: payload.designPreferences,
        budget_range: payload.budgetRange,
        special_instructions: payload.specialInstructions,
        tracking_token_hash: payload.trackingTokenHash || null,
        status: 'NEW',
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);

    if (safeLogoPath) {
      const { data: linkedRows, error: linkErr } = await sb
        .from('uploaded_assets')
        .update({ decor_enquiry_id: data.id })
        .eq('storage_path', safeLogoPath)
        .eq('bucket_id', PRIVATE_BUCKET)
        .neq('folder', 'products')
        .is('request_id', null)
        .is('decor_enquiry_id', null)
        .select('storage_path');

      if (linkErr || (linkedRows?.length ?? 0) !== 1) {
        await sb.from('decor_enquiries').delete().eq('id', data.id);
        await cleanupUnreferencedCustomerIfCreated(
          sb,
          customerId,
          customerRec.created
        );
        if (linkErr) {
          throw new Error(`Failed to attach logo upload: ${linkErr.message}`);
        }
        throw new AssetOwnershipError(
          'The uploaded logo is already attached to another submission.',
          409
        );
      }
    }

    return {
      ...payload,
      id: data.id,
      referenceNumber: data.reference_number,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
      status: data.status as RequestStatus,
      adminNotes: data.admin_notes || '',
    };
  }

  const store = readLocalDevStore();
  const now = new Date().toISOString();
  const record: DecorEnquiry = {
    ...payload,
    id: `dec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    referenceNumber,
    createdAt: now,
    updatedAt: now,
    status: 'NEW',
    adminNotes: '',
  };
  store.decorEnquiries.unshift(record);
  writeLocalDevStore(store);
  return record;
}

export async function listDecorEnquiriesWithSignedUrls(): Promise<
  DecorEnquiry[]
> {
  const sb = getSupabaseAdmin();
  let rows: DecorEnquiry[] = [];

  if (sb) {
    const { data, error } = await sb
      .from('decor_enquiries')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    rows = (data || []).map((row) => ({
      id: row.id,
      referenceNumber: row.reference_number,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      status: row.status as RequestStatus,
      adminNotes: row.admin_notes || '',
      customerUpdateNote: row.customer_update_note || '',
      eventType: row.event_type || '',
      eventDate: row.event_date ? String(row.event_date) : null,
      eventLocation: row.event_location || '',
      organizationName: row.organization_name,
      productType: row.product_type,
      approximateQuantity: row.quantity,
      logoPath: row.logo_path || undefined,
      colourPreferences: row.colour_preferences || '',
      designPreferences: row.design_preferences || '',
      budgetRange: row.budget_range || '',
      specialInstructions: row.special_instructions || '',
      contactName: row.customer_name,
      email: row.email,
      phone: row.phone,
      city: row.city || '',
    }));
  } else {
    rows = readLocalDevStore().decorEnquiries;
  }

  return Promise.all(
    rows.map(async (d) => ({
      ...d,
      logoSignedUrl: d.logoPath
        ? await createSignedAdminUrl(d.logoPath)
        : undefined,
    }))
  );
}

export async function updateDecorEnquiry(
  id: string,
  updates: {
    status?: RequestStatus;
    adminNotes?: string;
    customerUpdateNote?: string;
    eventType?: string;
    eventDate?: string | null;
    eventLocation?: string;
  }
): Promise<DecorEnquiry | null> {
  const sb = getSupabaseAdmin();
  if (sb) {
    const patch: Record<string, unknown> = {};
    if (updates.status) patch.status = updates.status;
    if (typeof updates.adminNotes === 'string')
      patch.admin_notes = updates.adminNotes;
    if (typeof updates.customerUpdateNote === 'string')
      patch.customer_update_note = updates.customerUpdateNote;
    if (typeof updates.eventType === 'string')
      patch.event_type = updates.eventType;
    if (updates.eventDate !== undefined) patch.event_date = updates.eventDate;
    if (typeof updates.eventLocation === 'string')
      patch.event_location = updates.eventLocation;

    const { data, error } = await sb
      .from('decor_enquiries')
      .update(patch)
      .eq('id', id)
      .select('id')
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    const all = await listDecorEnquiriesWithSignedUrls();
    return all.find((d) => d.id === id) || null;
  }

  const store = readLocalDevStore();
  const idx = store.decorEnquiries.findIndex((r) => r.id === id);
  if (idx === -1) return null;
  store.decorEnquiries[idx] = {
    ...store.decorEnquiries[idx],
    ...(updates.status ? { status: updates.status } : {}),
    ...(typeof updates.adminNotes === 'string'
      ? { adminNotes: updates.adminNotes }
      : {}),
    updatedAt: new Date().toISOString(),
  };
  writeLocalDevStore(store);
  return store.decorEnquiries[idx];
}
