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

  const candidates = [trimmed];
  if (trimmed.startsWith('documents/')) {
    candidates.push(trimmed.slice('documents/'.length));
  } else {
    candidates.push(`documents/${trimmed}`);
  }

  for (const pathCandidate of candidates) {
    try {
      const { data, error } = await supabase.storage.from('documents').createSignedUrl(pathCandidate, 3600);
      if (!error && data?.signedUrl) {
        return data.signedUrl;
      }
    } catch (err) {
      console.warn('createSignedUrl failed for candidate:', pathCandidate, err);
    }
  }

  const { data: pubData } = supabase.storage.from('documents').getPublicUrl(trimmed);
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
