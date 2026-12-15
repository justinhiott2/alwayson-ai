import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.80.0";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
  "Content-Type": "application/json",
  "Cache-Control": "no-store"
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return reply({ error: "POST required" }, 405);

  const url = Deno.env.get("SUPABASE_URL") || "";
  const anon = Deno.env.get("SUPABASE_ANON_KEY") || "";
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!url || !anon || !service) return reply({ error: "Account deletion service is not configured." }, 503);

  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return reply({ error: "Sign in to delete your account." }, 401);

  const userClient = createClient(url, anon, { global: { headers: { Authorization: authorization } } });
  const { data: authData, error: authError } = await userClient.auth.getUser(authorization.slice(7));
  const user = authData?.user;
  if (authError || !user) return reply({ error: "Your session is invalid or expired. Sign in again and retry." }, 401);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return reply({ error: "A valid JSON request is required." }, 400); }
  if (body.confirmation !== "DELETE_MY_ACCOUNT") {
    return reply({ error: "Explicit account-deletion confirmation is required." }, 400);
  }

  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    const { data: intents, error: intentReadError } = await admin
      .from("manual_payment_intents").select("id").eq("user_id", user.id);
    if (intentReadError) throw intentReadError;
    const intentIds = (intents || []).map((row: { id: string }) => row.id);

    const noticeByUser = await admin.from("cash_app_notifications").delete().eq("user_id", user.id);
    if (noticeByUser.error) throw noticeByUser.error;
    if (intentIds.length) {
      const noticeByIntent = await admin.from("cash_app_notifications").delete().in("payment_intent_id", intentIds);
      if (noticeByIntent.error) throw noticeByIntent.error;
    }

    const visitorId = typeof body.visitor_id === "string" ? body.visitor_id : "";
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(visitorId)) {
      const analyticsDelete = await admin.from("money_hunter_analytics_events").delete().eq("visitor_id", visitorId);
      if (analyticsDelete.error) throw analyticsDelete.error;
    }

    const { error: deleteError } = await admin.auth.admin.deleteUser(user.id, false);
    if (deleteError) throw deleteError;

    return reply({ ok: true, message: "Your Money Hunter AI account and associated account data have been deleted." });
  } catch (error) {
    console.error("Money Hunter account deletion failed:", error);
    return reply({ error: "We could not complete account deletion. Your account was not confirmed deleted. Please retry or contact support." }, 500);
  }
});
