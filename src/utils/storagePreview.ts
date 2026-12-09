import { supabase } from '../lib/supabase';

/**
 * Resolves a stored document/receipt path (relative storage key, `documents/...` prefixed key,
 * or full http(s) URL) into a usable signed or public URL.
 */
export async function resolveDocumentUrl(rawPath?: string | null): Promise<string | null> {
  if (!rawPath) return null;
  const trimmed = rawPath.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('blob:') || trimmed.startsWith('data:')) {
    return trimmed;
  }

  const cleanPath = trimmed.startsWith('documents/') ? trimmed.slice('documents/'.length) : trimmed;

  try {
    const { data, error } = await supabase.storage.from('documents').createSignedUrl(cleanPath, 3600);
    if (!error && data?.signedUrl) {
      return data.signedUrl;
    }
  } catch (err) {
    console.warn('createSignedUrl failed, falling back to public URL:', err);
  }

  const { data: pubData } = supabase.storage.from('documents').getPublicUrl(cleanPath);
  return pubData?.publicUrl || null;
}

/**
 * Checks whether a URL or path likely refers to a PDF document.
 */
export function isPdfDocument(urlOrPath?: string | null): boolean {
  if (!urlOrPath) return false;
  const clean = urlOrPath.split('?')[0].toLowerCase();
  return clean.endsWith('.pdf') || urlOrPath.startsWith('blob:');
}
