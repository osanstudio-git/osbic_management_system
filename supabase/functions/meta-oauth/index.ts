import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import {
  encryptSecret,
  decryptSecret,
  signState,
  verifyState,
  getSupabaseAdmin,
  requireMarketingOrAdmin,
} from "../_shared/crypto.ts";

const GRAPH_VERSION = "v20.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function resolveAllowedOrigin(origin?: string): string {
  const fallback = "https://connect.osbic.net";
  if (!origin) return fallback;
  try {
    const u = new URL(origin);
    const host = u.hostname.toLowerCase();
    if (
      (u.protocol === "https:" && (host === "connect.osbic.net" || host === "osbic-connect.pages.dev" || host.endsWith(".osbic-connect.pages.dev"))) ||
      (u.protocol === "http:" && (host === "localhost" || host === "127.0.0.1"))
    ) {
      return u.origin;
    }
  } catch {
    // fallback
  }
  return fallback;
}

function redirectToCallback(opts: { ok: boolean; message: string; origin?: string; count?: number }): Response {
  const base = resolveAllowedOrigin(opts.origin);
  const target = new URL(`${base}/meta-callback.html`);
  target.searchParams.set("status", opts.ok ? "ok" : "error");
  target.searchParams.set("count", String(opts.count ?? 0));
  target.searchParams.set("message", opts.message);
  return Response.redirect(target.toString(), 302);
}

async function subscribePageWebhook(pageId: string, pageAccessToken: string): Promise<{ subscribed: boolean; error?: string }> {
  // Try subscribing to both leadgen + messages first; if messages permission isn't approved yet, fall back to leadgen only
  const attempts = ["leadgen,messages", "leadgen"];
  for (const fields of attempts) {
    const res = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${pageId}/subscribed_apps?subscribed_fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(pageAccessToken)}`,
      { method: "POST", signal: AbortSignal.timeout(8000) }
    );
    const data = await res.json();
    if (res.ok && data?.success) {
      return { subscribed: true };
    }
    if (fields === "leadgen") {
      return { subscribed: false, error: data?.error?.message || "Webhook subscription failed" };
    }
  }
  return { subscribed: false, error: "Webhook subscription failed" };
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const url = new URL(req.url);
  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const redirectUri = `${supabaseUrl}/functions/v1/meta-oauth`;
  const appId = Deno.env.get("META_APP_ID") || "";
  const appSecret = Deno.env.get("META_APP_SECRET") || "";

  // ─── 1. OAuth Callback (GET ?code=...&state=...) ──────────────────────────
  if (req.method === "GET") {
    const oauthError = url.searchParams.get("error_description") || url.searchParams.get("error");
    const code = url.searchParams.get("code");
    const stateToken = url.searchParams.get("state") || "";

    const parsedState = stateToken
      ? await verifyState<{ user_id: string; branch_id: string | null; origin: string; exp: number }>(stateToken)
      : null;

    if (oauthError) {
      return redirectToCallback({ ok: false, message: oauthError, origin: parsedState?.origin });
    }

    if (!code || !parsedState || Date.now() > parsedState.exp) {
      return redirectToCallback({
        ok: false,
        message: "Invalid or expired OAuth state. Please try again from OSBIC Connect.",
        origin: parsedState?.origin,
      });
    }

    if (!appId || !appSecret) {
      return redirectToCallback({
        ok: false,
        message: "Server missing META_APP_ID or META_APP_SECRET secrets.",
        origin: parsedState.origin,
      });
    }

    try {
      const supabase = getSupabaseAdmin();

      // A. Exchange code -> Short-lived User Access Token
      const tokenUrl = new URL(`https://graph.facebook.com/${GRAPH_VERSION}/oauth/access_token`);
      tokenUrl.searchParams.set("client_id", appId);
      tokenUrl.searchParams.set("redirect_uri", redirectUri);
      tokenUrl.searchParams.set("client_secret", appSecret);
      tokenUrl.searchParams.set("code", code);

      const shortRes = await fetch(tokenUrl.toString(), { signal: AbortSignal.timeout(10000) });
      const shortData = await shortRes.json();
      if (!shortRes.ok || !shortData.access_token) {
        throw new Error(shortData?.error?.message || "Failed to exchange Meta authorization code");
      }

      // B. Exchange -> Long-Lived User Token (~60 days)
      const longUrl = new URL(`https://graph.facebook.com/${GRAPH_VERSION}/oauth/access_token`);
      longUrl.searchParams.set("grant_type", "fb_exchange_token");
      longUrl.searchParams.set("client_id", appId);
      longUrl.searchParams.set("client_secret", appSecret);
      longUrl.searchParams.set("fb_exchange_token", shortData.access_token);

      const longRes = await fetch(longUrl.toString(), { signal: AbortSignal.timeout(10000) });
      const longData = await longRes.json();
      const longUserToken = longData.access_token || shortData.access_token;
      const expiresInSecs = Number(longData.expires_in) || 60 * 24 * 3600;
      const tokenExpiresAt = new Date(Date.now() + expiresInSecs * 1000).toISOString();

      // C. Fetch granted scopes
      let scopes: string[] = [];
      try {
        const permRes = await fetch(
          `https://graph.facebook.com/${GRAPH_VERSION}/me/permissions?access_token=${encodeURIComponent(longUserToken)}`,
          { signal: AbortSignal.timeout(8000) }
        );
        const permData = await permRes.json();
        scopes = (permData?.data || [])
          .filter((p: any) => p.status === "granted")
          .map((p: any) => String(p.permission));
      } catch {
        // non-fatal
      }

      // D. Fetch Pages + linked Instagram Business Accounts
      const pagesRes = await fetch(
        `https://graph.facebook.com/${GRAPH_VERSION}/me/accounts?fields=id,name,access_token,instagram_business_account{id,username,profile_picture_url}&limit=100&access_token=${encodeURIComponent(longUserToken)}`,
        { signal: AbortSignal.timeout(10000) }
      );
      const pagesData = await pagesRes.json();
      if (!pagesRes.ok) {
        throw new Error(pagesData?.error?.message || "Failed to fetch Facebook Pages");
      }

      const pagesById = new Map<string, any>();
      for (const p of pagesData?.data || []) {
        if (p?.id && p?.access_token) pagesById.set(String(p.id), p);
      }

      // D2. Fallback: Inspect granular_scopes via debug_token (Facebook Login for Business often stores selected Page IDs here)
      const selectedTargetPageIds = new Set<string>();
      const pagesWithoutToken: string[] = [];
      try {
        const debugRes = await fetch(
          `https://graph.facebook.com/${GRAPH_VERSION}/debug_token?input_token=${encodeURIComponent(longUserToken)}&access_token=${encodeURIComponent(`${appId}|${appSecret}`)}`,
          { signal: AbortSignal.timeout(8000) }
        );
        const debugJson = await debugRes.json();
        const granular = Array.isArray(debugJson?.data?.granular_scopes) ? debugJson.data.granular_scopes : [];
        for (const gs of granular) {
          const scopeName = String(gs?.scope || "");
          if (
            (scopeName.startsWith("pages_") || scopeName === "leads_retrieval") &&
            Array.isArray(gs?.target_ids)
          ) {
            for (const tid of gs.target_ids) {
              selectedTargetPageIds.add(String(tid));
            }
          }
        }
      } catch {
        // non-fatal
      }

      for (const pageId of selectedTargetPageIds) {
        if (pagesById.has(pageId)) continue;
        try {
          const singleRes = await fetch(
            `https://graph.facebook.com/${GRAPH_VERSION}/${pageId}?fields=id,name,access_token,instagram_business_account{id,username,profile_picture_url}&access_token=${encodeURIComponent(longUserToken)}`,
            { signal: AbortSignal.timeout(8000) }
          );
          const singleData = await singleRes.json();
          if (singleRes.ok && singleData?.id && singleData?.access_token) {
            pagesById.set(String(singleData.id), singleData);
          } else if (singleRes.ok && singleData?.id) {
            pagesWithoutToken.push(`${singleData.name || pageId} (${pageId})`);
          }
        } catch {
          // ignore
        }
      }

      // D3. Fallback: If still empty and business_management granted, check Business Portfolio owned_pages / client_pages
      if (pagesById.size === 0) {
        try {
          const bizRes = await fetch(
            `https://graph.facebook.com/${GRAPH_VERSION}/me/businesses?fields=id,name&limit=10&access_token=${encodeURIComponent(longUserToken)}`,
            { signal: AbortSignal.timeout(8000) }
          );
          const bizData = await bizRes.json();
          for (const biz of bizData?.data || []) {
            for (const edge of ["owned_pages", "client_pages"]) {
              const bpRes = await fetch(
                `https://graph.facebook.com/${GRAPH_VERSION}/${biz.id}/${edge}?fields=id,name,access_token,instagram_business_account{id,username,profile_picture_url}&limit=50&access_token=${encodeURIComponent(longUserToken)}`,
                { signal: AbortSignal.timeout(8000) }
              );
              const bpData = await bpRes.json();
              for (const p of bpData?.data || []) {
                if (p?.id && p?.access_token) {
                  pagesById.set(String(p.id), p);
                } else if (p?.id && (selectedTargetPageIds.size === 0 || selectedTargetPageIds.has(String(p.id)))) {
                  pagesWithoutToken.push(`${p.name || p.id} (${p.id})`);
                }
              }
            }
          }
        } catch {
          // business_management may not be granted
        }
      }

      // E. Fetch Ad Accounts (for spend & CPL insights + Meta Pixel ID for Conversions API)
      let primaryAdAccount: { id: string; name: string; currency: string; pixelId: string | null } | null = null;
      try {
        const adAccRes = await fetch(
          `https://graph.facebook.com/${GRAPH_VERSION}/me/adaccounts?fields=id,name,currency,account_status&limit=25&access_token=${encodeURIComponent(longUserToken)}`,
          { signal: AbortSignal.timeout(8000) }
        );
        const adAccData = await adAccRes.json();
        const activeAcc = (adAccData?.data || []).find((a: any) => a.account_status === 1) || adAccData?.data?.[0];
        if (activeAcc?.id) {
          const cleanActId = String(activeAcc.id).replace(/^act_/, "");
          let detectedPixelId: string | null = null;
          try {
            const pixRes = await fetch(
              `https://graph.facebook.com/${GRAPH_VERSION}/act_${cleanActId}/adspixels?fields=id,name&limit=5&access_token=${encodeURIComponent(longUserToken)}`,
              { signal: AbortSignal.timeout(6000) }
            );
            const pixData = await pixRes.json();
            if (pixData?.data?.[0]?.id) {
              detectedPixelId = String(pixData.data[0].id);
            }
          } catch {
            // pixel lookup optional
          }
          primaryAdAccount = {
            id: cleanActId,
            name: activeAcc.name || "Meta Ad Account",
            currency: activeAcc.currency || "OMR",
            pixelId: detectedPixelId,
          };
        }
      } catch {
        // ads_read may not be granted yet
      }

      const pages = Array.from(pagesById.values());
      if (pages.length === 0) {
        const msg = pagesWithoutToken.length > 0
          ? `Meta saw Page ${Array.from(new Set(pagesWithoutToken)).join(", ")} but did not issue a Page Access Token. In Meta Business Settings → Pages → People, give your Facebook profile Full Control ("Facebook access"), not Task-only access, then retry.`
          : `No accessible Facebook Pages were returned by Meta (granted scopes: ${scopes.join(", ") || "none"}; selected targets: ${Array.from(selectedTargetPageIds).join(", ") || "none"}). Make sure your Facebook profile has Full Control on the Page in Meta Business Settings and try again.`;
        return redirectToCallback({
          ok: false,
          message: msg,
          origin: parsedState.origin,
        });
      }

      const encryptedUserToken = await encryptSecret(longUserToken);
      let connectedCount = 0;

      for (const page of pages) {
        if (!page.id || !page.access_token) continue;
        const encryptedPageToken = await encryptSecret(page.access_token);
        const subResult = await subscribePageWebhook(String(page.id), String(page.access_token));
        const ig = page.instagram_business_account || null;

        const { error: upsertErr } = await supabase
          .from("marketing_integrations")
          .upsert(
            {
              branch_id: parsedState.branch_id || null,
              provider: "meta",
              external_account_id: String(page.id),
              account_name: page.name || `Page ${page.id}`,
              instagram_account_id: ig?.id ? String(ig.id) : null,
              instagram_username: ig?.username ? String(ig.username) : null,
              instagram_avatar_url: ig?.profile_picture_url ? String(ig.profile_picture_url) : null,
              ad_account_id: primaryAdAccount?.id || null,
              ad_account_name: primaryAdAccount?.name || null,
              meta_pixel_id: primaryAdAccount?.pixelId || null,
              currency: primaryAdAccount?.currency || "OMR",
              encrypted_access_token: encryptedPageToken,
              encrypted_user_token: encryptedUserToken,
              token_expires_at: tokenExpiresAt,
              scopes,
              webhook_subscribed: subResult.subscribed,
              capture_lead_forms: true,
              status: "active",
              last_error: subResult.subscribed ? null : subResult.error || null,
              connected_by: parsedState.user_id,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "provider,external_account_id" }
          );

        if (!upsertErr) connectedCount++;
      }

      return redirectToCallback({
        ok: true,
        message: `Connected ${connectedCount} Meta / Instagram channel(s) and subscribed webhooks automatically.`,
        origin: parsedState.origin,
        count: connectedCount,
      });
    } catch (err: any) {
      console.error("Meta OAuth callback error:", err);
      return redirectToCallback({
        ok: false,
        message: err?.message || "Unexpected error connecting Meta account.",
        origin: parsedState?.origin,
      });
    }
  }

  // ─── 2. Authenticated Portal Actions (POST) ───────────────────────────────
  if (req.method === "POST") {
    try {
      const supabase = getSupabaseAdmin();
      const { user, profile } = await requireMarketingOrAdmin(req, supabase);
      const body = await req.json();
      const action = body?.action;

      if (action === "get_auth_url") {
        if (!appId || !appSecret) {
          return new Response(
            JSON.stringify({
              error: "Meta App credentials not configured on backend",
              missing_secrets: [
                ...(!appId ? ["META_APP_ID"] : []),
                ...(!appSecret ? ["META_APP_SECRET"] : []),
              ],
            }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        const state = await signState({
          user_id: user.id,
          branch_id: body.branch_id ?? profile.branch_id ?? null,
          origin: body.origin || req.headers.get("Origin") || "https://connect.osbic.net",
          exp: Date.now() + 10 * 60 * 1000,
        });

        const scopes = [
          "pages_show_list",
          "pages_read_engagement",
          "pages_manage_metadata",
          "leads_retrieval",
          "instagram_basic",
          "instagram_manage_messages",
          "ads_read",
        ].join(",");

        const authUrl = new URL(`https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth`);
        authUrl.searchParams.set("client_id", appId);
        authUrl.searchParams.set("redirect_uri", redirectUri);
        authUrl.searchParams.set("state", state);
        authUrl.searchParams.set("scope", scopes);
        authUrl.searchParams.set("response_type", "code");

        return new Response(
          JSON.stringify({ authUrl: authUrl.toString(), redirectUri }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      if (action === "resubscribe") {
        const integrationId = body?.integration_id;
        if (!integrationId) throw new Error("integration_id is required");

        const { data: integ, error: fetchErr } = await supabase
          .from("marketing_integrations")
          .select("id, external_account_id, encrypted_access_token")
          .eq("id", integrationId)
          .single();
        if (fetchErr || !integ) throw new Error("Integration not found");

        const pageToken = await decryptSecret(integ.encrypted_access_token);
        if (!pageToken) throw new Error("No access token stored — please reconnect Meta account");

        const subRes = await subscribePageWebhook(integ.external_account_id, pageToken);
        await supabase
          .from("marketing_integrations")
          .update({
            webhook_subscribed: subRes.subscribed,
            status: subRes.subscribed ? "active" : "error",
            last_error: subRes.subscribed ? null : subRes.error || null,
            updated_at: new Date().toISOString(),
          })
          .eq("id", integrationId);

        return new Response(
          JSON.stringify({ success: subRes.subscribed, error: subRes.error || null }),
          { status: subRes.subscribed ? 200 : 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      if (action === "disconnect") {
        const integrationId = body?.integration_id;
        if (!integrationId) throw new Error("integration_id is required");

        const { data: integ } = await supabase
          .from("marketing_integrations")
          .select("id, external_account_id, encrypted_access_token")
          .eq("id", integrationId)
          .maybeSingle();

        if (integ?.encrypted_access_token) {
          try {
            const pageToken = await decryptSecret(integ.encrypted_access_token);
            if (pageToken) {
              await fetch(
                `https://graph.facebook.com/${GRAPH_VERSION}/${integ.external_account_id}/subscribed_apps?access_token=${encodeURIComponent(pageToken)}`,
                { method: "DELETE", signal: AbortSignal.timeout(5000) }
              );
            }
          } catch {
            // best-effort unsubscribe
          }
        }

        const { error: updErr } = await supabase
          .from("marketing_integrations")
          .update({
            status: "disconnected",
            webhook_subscribed: false,
            encrypted_access_token: null,
            encrypted_user_token: null,
            updated_at: new Date().toISOString(),
          })
          .eq("id", integrationId);

        if (updErr) throw updErr;

        return new Response(
          JSON.stringify({ success: true }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      return new Response(
        JSON.stringify({ error: "Unsupported action" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    } catch (err: any) {
      const msg = err?.message || "Unauthorized";
      const status = msg.includes("Forbidden") ? 403 : msg.includes("Missing") || msg.includes("Invalid") ? 401 : 400;
      return new Response(
        JSON.stringify({ error: msg }),
        { status, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
  }

  return new Response("Method Not Allowed", { status: 405, headers: corsHeaders });
});
