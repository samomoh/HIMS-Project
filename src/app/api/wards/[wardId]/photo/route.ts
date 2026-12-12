import { db } from '@/db';
import { wardPhotos } from '@/db/schema';
import { requireUser } from '@/lib/auth';
import { eq } from 'drizzle-orm';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: Promise<{ wardId: string }> }) {
  await requireUser();
  const wardId = Number((await params).wardId);
  if (!Number.isSafeInteger(wardId) || wardId < 1) return new Response('Not found', { status: 404 });
  const [photo] = await db.select({ data: wardPhotos.photoData, mimeType: wardPhotos.photoMimeType })
    .from(wardPhotos).where(eq(wardPhotos.wardId, wardId)).limit(1);
  if (!photo) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(photo.data), {
    headers: { 'Content-Type': photo.mimeType, 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' },
  });
}
