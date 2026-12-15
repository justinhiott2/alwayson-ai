import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";

const SUPABASE_URL = "https://unjulxbkxnscwkxlmtbd.supabase.co";
const SUPABASE_KEY = "sb_publishable_F5Ix3YoQLNA3JPhbfeAoCg_oLMGfrK3";
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = (id) => document.getElementById(id);
let currentSession = null;

const analyticsUrl = SUPABASE_URL + "/functions/v1/money-hunter-analytics";
const visitorKey = "mh_analytics_visitor_v1";
let visitorId = localStorage.getItem(visitorKey);
if (!visitorId) {
  visitorId = crypto.randomUUID();
  localStorage.setItem(visitorKey, visitorId);
}

function track(eventType) {
  const ua = navigator.userAgent || "";
  const deviceType = /iPad|Tablet/i.test(ua) ? "tablet" : (/Mobi|Android|iPhone/i.test(ua) ? "mobile" : "desktop");
  let referrerHost = "";
  try { referrerHost = document.referrer ? new URL(document.referrer).hostname : ""; } catch (_) {}
  fetch(analyticsUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json", "apikey": SUPABASE_KEY },
    body: JSON.stringify({ visitor_id: visitorId, event_type: eventType, page_path: location.pathname, referrer_host: referrerHost, device_type: deviceType }),
    keepalive: true
  }).then((response) => {
    if (!response.ok) throw new Error("Analytics request failed: HTTP " + response.status);
  }).catch((error) => {
    console.warn("Money Hunter analytics event was not recorded:", error);
  });
}

// Record the page view before authentication/network initialization so a slow or
// unavailable auth request cannot silently suppress traffic measurement.
track("page_view");

function setStatus(message, isError = false) {
  const accountStatus = $("accountStatus");
  if (accountStatus) {
    accountStatus.textContent = message;
    accountStatus.style.color = isError ? "#ff9a8b" : "#a9b5c8";
  }
  const checkoutStatus = $("premiumCheckoutStatus");
  if (checkoutStatus) checkoutStatus.textContent = message;
}

async function cashAppAction(action) {
  const result = await supabase.functions.invoke("cash-app-manual-billing", { body: { action } });
  if (result.error) throw new Error(result.error.message || "Could not reach Cash App payment setup.");
  if (result.data?.error) throw new Error(result.data.error);
  return result.data;
}

async function memberAdminAction(payload) {
  const result = await supabase.functions.invoke("money-hunter-member-admin", { body: payload });
  if (result.error) throw new Error(result.error.message || "Member administration service unavailable.");
  if (result.data?.error) throw new Error(result.data.error);
  return result.data;
}

async function refreshMembership() {
  const status = $("membershipCloudStatus");
  if (!currentSession?.user) {
    if (status) status.textContent = "Sign in to connect membership to your account.";
    $("manageBilling")?.classList.add("hidden");
    return;
  }
  const result = await supabase.from("memberships")
    .select("status,current_period_end,cancel_at_period_end,billing_model,manual_status,manual_paid_through")
    .eq("user_id", currentSession.user.id).maybeSingle();
  if (result.error) {
    if (status) status.textContent = "Account connected; membership status could not be loaded.";
    return;
  }
  const membership = result.data;
  const paidThrough = membership && (membership.manual_paid_through || membership.current_period_end);
  const paidActive = Boolean(membership && membership.status === "active" &&
    (!paidThrough || new Date(paidThrough).getTime() > Date.now()));
  if (status) {
    if (paidActive) status.textContent = "Membership active through " + (paidThrough ? new Date(paidThrough).toLocaleDateString() : "the current period") + ".";
    else if (membership?.manual_status === "pending") status.textContent = "Cash App payment pending manual verification. Premium access is still locked.";
    else status.textContent = "Membership: " + (membership?.status || "Free plan") + ". Payment must be verified before Premium access.";
  }
  $("manageBilling")?.classList.toggle("hidden", !membership || !(
    membership.billing_model === "manual" || membership.manual_status === "active" || membership.manual_status === "pending"
  ));
}

async function saveProfile(user, displayName) {
  if (!user) return;
  const result = await supabase.from("profiles").upsert({ id: user.id, display_name: displayName || null });
  if (result.error) console.warn("Profile display name was not saved:", result.error.message);
}

async function signUp() {
  const email = $("accountEmailInput")?.value.trim() || "";
  const password = $("accountPassword")?.value || "";
  const name = $("accountName")?.value.trim() || "";
  if (!email || password.length < 8) return setStatus("Enter an email and a password with at least 8 characters.", true);
  const result = await supabase.auth.signUp({ email, password, options: { data: { display_name: name } } });
  if (result.error) return setStatus(result.error.message, true);
  track("signup");
  if (result.data.session) {
    currentSession = result.data.session;
    await saveProfile(result.data.user, name);
    await updateAccount();
    setStatus("Account created and signed in.");
  } else setStatus("Account created. Check your email to confirm, then sign in.");
}

async function signIn() {
  const email = $("accountEmailInput")?.value.trim() || "";
  const password = $("accountPassword")?.value || "";
  const result = await supabase.auth.signInWithPassword({ email, password });
  if (result.error) return setStatus(result.error.message, true);
  currentSession = result.data.session;
  track("login");
  await saveProfile(result.data.user, $("accountName")?.value.trim() || "");
  await updateAccount();
  setStatus("Signed in.");
}

async function signOut() {
  const result = await supabase.auth.signOut();
  if (result.error) return setStatus(result.error.message, true);
  currentSession = null;
  await updateAccount();
  setStatus("Signed out.");
}

async function updateAccount() {
  const user = currentSession?.user;
  const signedIn = Boolean(user);
  if ($("accountEmail")) $("accountEmail").textContent = signedIn ? user.email : "Not signed in";
  $("accountLogin")?.classList.toggle("hidden", signedIn);
  $("accountSignup")?.classList.toggle("hidden", signedIn);
  $("accountLogout")?.classList.toggle("hidden", !signedIn);
  if ($("accountName")) $("accountName").disabled = signedIn;
  if ($("premiumCheckout")) {
    $("premiumCheckout").disabled = !signedIn;
    $("premiumCheckout").textContent = signedIn ? "Pay with Cash App" : "Sign in to pay";
  }
  await refreshMembership();
}

function appendCell(row, value) {
  const cell = document.createElement("td");
  cell.textContent = value == null ? "" : String(value);
  row.appendChild(cell);
  return cell;
}

function makeButton(label, className, onClick) {
  const button = document.createElement("button");
  button.textContent = label;
  if (className) button.className = className;
  button.addEventListener("click", onClick);
  return button;
}

function renderAdminBoard(data) {
  const notifications = $("adminNotifications");
  const cancellations = $("adminCancellations");
  if (!notifications || !cancellations) return;
  notifications.replaceChildren();
  cancellations.replaceChildren();

  const noteRows = Array.isArray(data.notifications) ? data.notifications : [];
  if (!noteRows.length) notifications.textContent = "No Cash App notifications have been entered.";
  else {
    const table = document.createElement("table");
    const thead = document.createElement("thead");
    const head = document.createElement("tr");
    ["Received", "Sender / amount", "Recipient / reference", "Match status", "Decision"].forEach((label) => {
      const th = document.createElement("th"); th.textContent = label; head.appendChild(th);
    });
    thead.appendChild(head); table.appendChild(thead);
    const tbody = document.createElement("tbody");
    noteRows.forEach((note) => {
      const row = document.createElement("tr");
      appendCell(row, note.received_at || note.created_at || "");
      appendCell(row, (note.sender || "") + " / $" + (note.amount == null ? "" : note.amount));
      appendCell(row, (note.recipient || "") + " / " + (note.transaction_reference || ""));
      appendCell(row, note.review_status || "");
      const actionCell = document.createElement("td");
      if (["approved", "rejected"].includes(note.review_status)) actionCell.textContent = "Reviewed";
      else {
        actionCell.appendChild(makeButton("Approve", "secondary", () => reviewNotification(note.id, "approve")));
        actionCell.appendChild(makeButton("Reject", "danger", () => reviewNotification(note.id, "reject")));
      }
      row.appendChild(actionCell); tbody.appendChild(row);
    });
    table.appendChild(tbody); notifications.appendChild(table);
  }

  const cancelRows = Array.isArray(data.cancellations) ? data.cancellations : [];
  if (!cancelRows.length) cancellations.textContent = "No cancellation requests.";
  else {
    const table = document.createElement("table");
    const thead = document.createElement("thead");
    const head = document.createElement("tr");
    ["Requested", "User", "Reason", "Status", "Action"].forEach((label) => {
      const th = document.createElement("th"); th.textContent = label; head.appendChild(th);
    });
    thead.appendChild(head); table.appendChild(thead);
    const tbody = document.createElement("tbody");
    cancelRows.forEach((request) => {
      const row = document.createElement("tr");
      appendCell(row, request.requested_at || "");
      appendCell(row, request.user_id || "");
      appendCell(row, request.reason || "");
      appendCell(row, request.status || "");
      const actionCell = document.createElement("td");
      if (request.status === "requested") {
        actionCell.appendChild(makeButton("Process", "secondary", () => processCancellation(request.id, "process")));
        actionCell.appendChild(makeButton("Decline", "danger", () => processCancellation(request.id, "decline")));
      } else actionCell.textContent = "Handled";
      row.appendChild(actionCell); tbody.appendChild(row);
    });
    table.appendChild(tbody); cancellations.appendChild(table);
  }
  if ($("adminBoardStatus")) $("adminBoardStatus").textContent =
    "Board refreshed. " + noteRows.length + " notification(s), " + cancelRows.length + " cancellation request(s).";
}

async function loadMemberAdmin() {
  const nav = $("memberAdminNav");
  const section = $("memberAdmin");
  const isAdmin = Boolean(currentSession?.user &&
    (currentSession.user.email || "").toLowerCase() === "justinhiott2@gmail.com");
  if (!isAdmin) {
    nav?.classList.add("hidden");
    section?.classList.remove("active");
    return;
  }
  nav?.classList.remove("hidden");
  if ($("adminBoardStatus")) $("adminBoardStatus").textContent = "Loading member review board…";
  try { renderAdminBoard(await memberAdminAction({ action: "board" })); }
  catch (error) {
    if ($("adminBoardStatus")) $("adminBoardStatus").textContent = error.message || "Could not load member review board.";
  }
}

async function reviewNotification(id, decision) {
  if (decision === "approve" && !window.confirm("You personally verified this exact $19.99 payment in Cash App and want to activate 30 days?")) return;
  try { await memberAdminAction({ action: "review-payment", notification_id: id, decision }); await loadMemberAdmin(); }
  catch (error) { if ($("adminBoardStatus")) $("adminBoardStatus").textContent = error.message || "Payment review failed."; }
}

async function processCancellation(id, decision) {
  if (decision === "process" && !window.confirm("Process this cancellation? Any already-paid access remains until its paid-through date.")) return;
  try { await memberAdminAction({ action: "process-cancellation", request_id: id, decision }); await loadMemberAdmin(); }
  catch (error) { if ($("adminBoardStatus")) $("adminBoardStatus").textContent = error.message || "Cancellation processing failed."; }
}

$("accountSignup")?.addEventListener("click", () => signUp().catch((error) => setStatus(error.message, true)));
$("accountLogin")?.addEventListener("click", () => signIn().catch((error) => setStatus(error.message, true)));
$("accountLogout")?.addEventListener("click", () => signOut().catch((error) => setStatus(error.message, true)));

$("premiumCheckout")?.addEventListener("click", async () => {
  const button = $("premiumCheckout");
  const details = $("cashAppPaymentDetails");
  if (!currentSession?.user) return setStatus("Sign in before paying.", true);
  button.disabled = true;
  button.textContent = "Preparing Cash App payment…";
  if (details) details.replaceChildren();
  try {
    track("checkout_start");
    const result = await cashAppAction("create-payment-intent");
    const intent = result.payment_intent;
    if (!intent?.reference_code || !result.payment_url) throw new Error("Cash App payment instructions were incomplete.");
    setStatus("Payment instructions are ready. Premium remains locked until the incoming payment is independently verified.");
    if (details) {
      const heading = document.createElement("h3"); heading.textContent = "Complete Cash App payment";
      const account = document.createElement("p"); account.textContent = "Send exactly $19.99 to " + result.cashtag + ".";
      const reference = document.createElement("p"); reference.textContent = "Payment note / reference: " + intent.reference_code;
      const copy = makeButton("Copy reference", "secondary", async () => {
        try { await navigator.clipboard.writeText(intent.reference_code); copy.textContent = "Copied"; }
        catch (_) { copy.textContent = intent.reference_code; }
      });
      const link = document.createElement("a"); link.className = "btn"; link.href = result.payment_url;
      link.target = "_blank"; link.rel = "noopener"; link.textContent = "Open Cash App";
      const warning = document.createElement("p"); warning.className = "tiny muted";
      warning.textContent = "Do not send a screenshot as proof of payment. Premium activates only after the incoming payment is checked in the business account.";
      details.append(heading, account, reference, copy, link, warning);
    }
  } catch (error) { setStatus(error.message || "Cash App payment setup is not ready.", true); }
  finally { button.disabled = false; button.textContent = "Pay with Cash App"; }
});

$("manageBilling")?.addEventListener("click", async () => {
  if (!currentSession?.user) return setStatus("Sign in to manage your membership.", true);
  if (!window.confirm("Submit a cancellation request for your Money Hunter membership?")) return;
  $("manageBilling").disabled = true;
  try {
    await memberAdminAction({ action: "request-cancellation", reason: "Member requested cancellation from account page" });
    setStatus("Cancellation request submitted. It will be reviewed; paid access remains through its paid-through date.");
    await refreshMembership();
  } catch (error) { setStatus(error.message || "Could not submit cancellation request.", true); }
  finally { $("manageBilling").disabled = false; }
});

$("adminAddNotification")?.addEventListener("click", async () => {
  const status = $("adminBoardStatus");
  try {
    const receivedAt = $("adminReceivedAt")?.value;
    const result = await memberAdminAction({
      action: "ingest-notification",
      source_message_id: $("adminSourceId")?.value.trim() || "",
      sender: $("adminSender")?.value || "",
      amount: $("adminAmount")?.value ? Number($("adminAmount").value) : null,
      recipient: $("adminRecipient")?.value || "",
      transaction_reference: $("adminReference")?.value.trim() || "",
      received_at: receivedAt ? new Date(receivedAt).toISOString() : null,
      raw_content: $("adminRaw")?.value || ""
    });
    if (status) status.textContent = result.duplicate_or_existing ? "That message ID was already on the board." :
      (result.matched ? "Notification added and matched to a pending payment." : "Notification added but no exact payment reference matched.");
    await loadMemberAdmin();
  } catch (error) { if (status) status.textContent = error.message || "Could not add notification."; }
});
$("adminRefreshBoard")?.addEventListener("click", () => loadMemberAdmin());


async function deleteAccount() {
  const button = $("deleteAccount");
  if (!currentSession?.user) return setStatus("Sign in before deleting your account.", true);
  const confirmed = window.confirm("Permanently delete your Money Hunter AI account and associated cloud data? This cannot be undone. Local research records on this device will also be erased.");
  if (!confirmed) return;
  if (button) { button.disabled = true; button.textContent = "Deleting account…"; }
  try {
    const result = await supabase.functions.invoke("money-hunter-delete-account", {
      body: {
        confirmation: "DELETE_MY_ACCOUNT",
        visitor_id: localStorage.getItem(visitorKey) || ""
      }
    });
    if (result.error) throw new Error(result.error.message || "Account deletion service unavailable.");
    if (result.data?.error) throw new Error(result.data.error);
    localStorage.removeItem("mh_ai_v2");
    localStorage.removeItem(visitorKey);
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith("sb-unjulxbkxnscwkxlmtbd-")) localStorage.removeItem(key);
    }
    if (button) button.textContent = "Account deleted";
    window.alert("Your Money Hunter AI account and associated cloud data have been deleted. Local Money Hunter records on this device were erased.");
    window.location.href = "./";
  } catch (error) {
    setStatus(error.message || "Account deletion failed. Your account was not confirmed deleted.", true);
    if (button) { button.disabled = false; button.textContent = "Delete my account and data"; }
  }
}
$("deleteAccount")?.addEventListener("click", deleteAccount);

supabase.auth.onAuthStateChange((_event, session) => {
  currentSession = session;
  updateAccount().catch((error) => setStatus(error.message || "Account refresh failed.", true));
  setTimeout(() => loadMemberAdmin(), 0);
});
const sessionResult = await supabase.auth.getSession();
currentSession = sessionResult.data.session;
await updateAccount();
await loadMemberAdmin();

window.moneyHunterCloud = { supabase, refreshMembership, track };
