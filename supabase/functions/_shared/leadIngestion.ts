import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

export function normalizePhone(rawPhone?: string | null): string | null {
  let clean = (rawPhone || "").trim().replace(/\s+/g, "").replace(/[()-]/g, "");
  if (!clean) return null;
  if (!clean.startsWith("+")) {
    if (clean.startsWith("00")) {
      clean = `+${clean.slice(2)}`;
    } else if (clean.startsWith("968") || clean.startsWith("971") || clean.startsWith("966")) {
      clean = `+${clean}`;
    } else if (clean.length === 8 && (clean.startsWith("7") || clean.startsWith("9"))) {
      clean = `+968${clean}`;
    } else {
      clean = `+${clean}`;
    }
  }
  return clean;
}

export async function resolveLeadSourceId(supabase: SupabaseClient, sourceNames: string[]): Promise<string | null> {
  for (const name of sourceNames) {
    try {
      const { data } = await supabase
        .from("lead_sources")
        .select("id")
        .ilike("name", `%${name}%`)
        .limit(1)
        .maybeSingle();
      if (data?.id) return data.id;
    } catch {
      // ignore lookup fallback
    }
  }
  return null;
}

export async function pickAssignee(
  supabase: SupabaseClient,
  strategy: "unassigned" | "round_robin" | "specific_rep" = "unassigned",
  defaultAssigneeId?: string | null,
  branchId?: string | null
): Promise<string | null> {
  if (strategy === "specific_rep" && defaultAssigneeId) {
    return defaultAssigneeId;
  }
  if (strategy !== "round_robin") {
    return null;
  }

  try {
    let staffQuery = supabase
      .from("profiles")
      .select("id, branch_id")
      .eq("is_active", true)
      .eq("can_do_sales", true);

    if (branchId) {
      staffQuery = staffQuery.eq("branch_id", branchId);
    }

    const { data: staff } = await staffQuery;
    if (!staff || staff.length === 0) return null;

    const staffIds = staff.map((s) => s.id);
    const { data: activeLeads } = await supabase
      .from("leads")
      .select("assigned_to")
      .in("assigned_to", staffIds)
      .in("status", ["new", "contacted", "interested", "on_progress", "qualified", "quoted", "negotiating"]);

    const counts = new Map<string, number>();
    for (const id of staffIds) counts.set(id, 0);
    for (const l of activeLeads || []) {
      if (l.assigned_to && counts.has(l.assigned_to)) {
        counts.set(l.assigned_to, (counts.get(l.assigned_to) || 0) + 1);
      }
    }

    let chosen = staffIds[0];
    let minLoad = Infinity;
    for (const [id, load] of counts.entries()) {
      if (load < minLoad) {
        minLoad = load;
        chosen = id;
      }
    }
    return chosen;
  } catch (err) {
    console.warn("Round-robin assignee fallback:", err);
    return null;
  }
}

export async function notifyInboundLead(
  supabase: SupabaseClient,
  opts: {
    leadId: string;
    contactName: string;
    contactSummary: string;
    platformLabel: string;
    assignedTo?: string | null;
    branchId?: string | null;
  }
) {
  try {
    let recipients: string[] = [];
    if (opts.assignedTo) {
      recipients = [opts.assignedTo];
    } else {
      let query = supabase
        .from("profiles")
        .select("id")
        .eq("is_active", true)
        .or("can_do_sales.eq.true,role.eq.admin,is_manager.eq.true");

      if (opts.branchId) {
        query = query.or(`branch_id.eq.${opts.branchId},role.eq.admin`);
      }

      const { data: staff } = await query;
      recipients = (staff || []).map((s: any) => s.id);
    }

    if (recipients.length === 0) return;

    const now = new Date().toISOString();
    await supabase.from("notifications").insert(
      recipients.map((recipientId) => ({
        recipient_id: recipientId,
        type: "alert",
        title_en: `⚡ New ${opts.platformLabel} Lead: ${opts.contactName}`,
        title_ar: `⚡ عميل محتمل جديد (${opts.platformLabel}): ${opts.contactName}`,
        body_en: `Inbound lead via ${opts.platformLabel} (${opts.contactSummary}).`,
        body_ar: `عميل وارد جديد عبر ${opts.platformLabel} (${opts.contactSummary}).`,
        action_url: "/employee/marketing",
        action_required: true,
        is_read: false,
        created_at: now,
      }))
    );
  } catch (err) {
    console.warn("Non-fatal notification dispatch failure:", err);
  }
}
