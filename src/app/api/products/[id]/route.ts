import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedAdminIdentity } from '@/lib/adminAuth';
import { recordAdminAuditLog } from '@/lib/adminAudit';
import { SupabaseConfigError } from '@/lib/env';
import { sanitizeText } from '@/lib/rateLimit';
import { updateProduct } from '@/lib/storage';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await getAuthenticatedAdminIdentity();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const body = await req.json();

    const updated = await updateProduct(id, {
      ...(body.name !== undefined ? { name: sanitizeText(body.name, 120) } : {}),
      ...(body.shortDescription !== undefined
        ? { shortDescription: sanitizeText(body.shortDescription, 400) }
        : {}),
      ...(body.materialUsed !== undefined
        ? { materialUsed: sanitizeText(body.materialUsed, 200) }
        : {}),
      ...(body.indicativePrice !== undefined
        ? { indicativePrice: sanitizeText(body.indicativePrice, 80) }
        : {}),
      ...(body.image !== undefined
        ? { image: sanitizeText(body.image, 400) }
        : {}),
      ...(typeof body.displayOrder === 'number' && Number.isFinite(body.displayOrder)
        ? { displayOrder: Math.max(0, Math.round(body.displayOrder)) }
        : {}),
      ...(typeof body.isActive === 'boolean' ? { isActive: body.isActive } : {}),
    });

    if (!updated) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    await recordAdminAuditLog({
      actorUserId: admin.userId,
      actorEmail: admin.email,
      action:
        typeof body.isActive === 'boolean'
          ? body.isActive
            ? 'product.activated'
            : 'product.deactivated'
          : 'product.updated',
      entityType: 'product',
      entityId: updated.id,
      entityRef: updated.slug,
      metadata: { category: updated.category, isActive: updated.isActive },
    });

    return NextResponse.json({ product: updated });
  } catch (err) {
    if (err instanceof SupabaseConfigError) {
      console.error('[api/products PATCH] config error:', err.message);
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    console.error('[api/products PATCH] error:', err);
    return NextResponse.json({ error: 'Update failed' }, { status: 500 });
  }
}
