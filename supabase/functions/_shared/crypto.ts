import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const enc = new TextEncoder();
const dec = new TextDecoder();

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toBase64Url(bytes: Uint8Array): string {
  return toBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(b64url: string): Uint8Array {
  const b64 = b64url.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64url.length + 3) % 4);
  return fromBase64(b64);
}

async function getAesKey(purpose: string): Promise<CryptoKey> {
  const secret =
    Deno.env.get("TOKEN_ENCRYPTION_KEY") ||
    Deno.env.get("META_APP_SECRET") ||
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ||
    "";

  if (!secret) {
    throw new Error("Missing encryption secret in Edge Function environment");
  }

  const hash = await crypto.subtle.digest("SHA-256", enc.encode(`${purpose}:${secret}`));
  return crypto.subtle.importKey("raw", hash, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

export async function encryptSecret(plaintext: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await getAesKey("token_storage_v1");
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(plaintext));
  return `v1:${toBase64(iv)}:${toBase64(new Uint8Array(cipher))}`;
}

export async function decryptSecret(stored: string | null | undefined): Promise<string | null> {
  if (!stored) return null;
  if (!stored.startsWith("v1:")) {
    // Support legacy plaintext if any exists during migration
    return stored;
  }
  const parts = stored.split(":");
  if (parts.length !== 3) return null;
  const iv = fromBase64(parts[1]);
  const cipher = fromBase64(parts[2]);
  const key = await getAesKey("token_storage_v1");
  const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, cipher);
  return dec.decode(plainBuf);
}

export async function signState(payload: Record<string, unknown>): Promise<string> {
  const secret =
    Deno.env.get("OAUTH_STATE_SECRET") ||
    Deno.env.get("META_APP_SECRET") ||
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ||
    "";
  if (!secret) throw new Error("Missing state signing secret");

  const data = toBase64Url(enc.encode(JSON.stringify(payload)));
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
  return `${data}.${toBase64Url(sig)}`;
}

export async function verifyState<T = Record<string, unknown>>(token: string): Promise<T | null> {
  const secret =
    Deno.env.get("OAUTH_STATE_SECRET") ||
    Deno.env.get("META_APP_SECRET") ||
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ||
    "";
  if (!secret) return null;

  const [data, sig] = token.split(".");
  if (!data || !sig) return null;

  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"]
  );
  const ok = await crypto.subtle.verify("HMAC", key, fromBase64Url(sig), enc.encode(data));
  if (!ok) return null;

  try {
    return JSON.parse(dec.decode(fromBase64Url(data))) as T;
  } catch {
    return null;
  }
}

export async function verifyMetaSignature(
  rawBody: string,
  signatureHeader: string | null,
  appSecret: string
): Promise<boolean> {
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) return false;
  const expectedHex = signatureHeader.slice(7).trim().toLowerCase();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(appSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(rawBody)));
  const computedHex = Array.from(mac)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  if (computedHex.length !== expectedHex.length) return false;
  let diff = 0;
  for (let i = 0; i < computedHex.length; i++) {
    diff |= computedHex.charCodeAt(i) ^ expectedHex.charCodeAt(i);
  }
  return diff === 0;
}

export function getSupabaseAdmin(): SupabaseClient {
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SERVICE_ROLE_KEY");
  if (!url || !serviceKey) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  }
  return createClient(url, serviceKey, { auth: { persistSession: false } });
}

async function requireStaffProfile(req: Request, supabase: SupabaseClient) {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new Error("Missing Authorization bearer token");
  }
  const jwt = authHeader.replace("Bearer ", "").trim();
  const { data: userRes, error: authErr } = await supabase.auth.getUser(jwt);
  if (authErr || !userRes?.user) {
    throw new Error("Invalid or expired session token");
  }

  const { data: profile, error: profErr } = await supabase
    .from("profiles")
    .select("id, full_name, role, is_active, is_manager, can_do_marketing, can_do_sales, is_sales_head, branch_id")
    .eq("id", userRes.user.id)
    .single();

  if (profErr || !profile) {
    throw new Error("User profile not found");
  }
  if (profile.is_active === false) {
    throw new Error("Forbidden: Account is inactive");
  }
  return { user: userRes.user, profile };
}

export async function requireEmployeeOrAdmin(req: Request, supabase: SupabaseClient) {
  const { user, profile } = await requireStaffProfile(req, supabase);
  const allowed = profile.role === "admin" || profile.role === "employee";
  if (!allowed) {
    throw new Error("Forbidden: Staff access required");
  }
  return { user, profile };
}

export async function requireMarketingOrAdmin(req: Request, supabase: SupabaseClient) {
  const { user, profile } = await requireStaffProfile(req, supabase);
  const allowed =
    profile.role === "admin" ||
    profile.is_manager === true ||
    profile.can_do_marketing === true ||
    profile.is_sales_head === true;

  if (!allowed) {
    throw new Error("Forbidden: Admin or Marketing access required");
  }

  return { user, profile };
}
