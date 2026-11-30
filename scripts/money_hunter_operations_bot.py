#!/usr/bin/env python3
"""Money Hunter Operations Bot: safe read-only health checks; never charges or changes live billing."""
from __future__ import annotations
import json, os, pathlib, sys, urllib.request
from datetime import datetime, timezone

ROOT = pathlib.Path(__file__).resolve().parents[1]
REPORT = ROOT / "money-hunter" / "reports" / "operations.json"
APP_URL = os.getenv("MONEY_HUNTER_APP_URL", "https://justinhiott2.github.io/alwayson-ai/money-hunter/")
HEALTH_URL = os.getenv("MONEY_HUNTER_BILLING_HEALTH_URL", "https://unjulxbkxnscwkxlmtbd.supabase.co/functions/v1/billing-health")
UA = "MoneyHunterOperationsBot/2.0 (safe health checks)"

def get(url: str, timeout: int = 20):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Cache-Control": "no-cache"})
    with urllib.request.urlopen(req, timeout=timeout) as response:
        body = response.read(1_000_000).decode("utf-8", "replace")
        return response.status, body, response.headers.get("content-type", "")

def check(name, ok, detail, critical=True):
    return {"name": name, "status": "passed" if ok else ("blocked" if critical else "attention"), "detail": detail}

def main():
    checks = []
    try:
        code, _, _ = get(APP_URL)
        checks.append(check("Published Money Hunter page", 200 <= code < 400, "HTTP " + str(code) + ": " + APP_URL))
    except Exception as exc:
        checks.append(check("Published Money Hunter page", False, type(exc).__name__ + ": " + str(exc)[:220]))

    for name, url in [
        ("Cloud account integration script", APP_URL + "cloud.js"),
        ("Autonomous research report feed", APP_URL + "agents/reports/latest.json"),
        ("Claim finder report", APP_URL + "reports/latest.json"),
    ]:
        try:
            code, body, _ = get(url)
            checks.append(check(name, 200 <= code < 400, "HTTP " + str(code) + "; " + str(len(body)) + " bytes"))
        except Exception as exc:
            checks.append(check(name, False, type(exc).__name__ + ": " + str(exc)[:220]))

    health = {}
    try:
        code, body, _ = get(HEALTH_URL)
        health = json.loads(body)
        checks.append(check("Supabase billing health endpoint", code == 200 and health.get("backend") == "online",
                            "HTTP " + str(code) + "; backend=" + str(health.get("backend", "unknown"))))
        backend_checks = health.get("checks", {})
        checks.append(check("Cash App payment destination configured",
                            bool(backend_checks.get("cash_app_destination_configured")),
                            "Configured" if backend_checks.get("cash_app_destination_configured") else "Cash App destination is not configured"))
        checks.append(check("Payment database ready", bool(backend_checks.get("database_ready")),
                            "Ready" if backend_checks.get("database_ready") else "Payment tables or server configuration are not ready"))
        checks.append(check("Manual payment review is enforced",
                            backend_checks.get("receipt_verification") == "manual_admin_review_required",
                            "Manual review required before Premium activation" if backend_checks.get("receipt_verification") == "manual_admin_review_required" else "Manual verification gate is not confirmed"))
        automatic_webhook = backend_checks.get("automatic_cash_app_webhook")
        checks.append(check("Automatic Cash App webhook status", automatic_webhook is True,
                            "Configured" if automatic_webhook is True else "Not connected; owner must review receipts in the admin board",
                            critical=False))
    except Exception as exc:
        checks.append(check("Supabase billing health endpoint", False, type(exc).__name__ + ": " + str(exc)[:220]))

    blocked = [item for item in checks if item["status"] == "blocked"]
    attention = [item for item in checks if item["status"] == "attention"]
    report = {
        "bot": "Money Hunter Operations Bot",
        "checked_at": datetime.now(timezone.utc).isoformat(),
        "status": "blocked" if blocked else ("attention" if attention else "healthy"),
        "summary": {"checks": len(checks), "passed": sum(item["status"] == "passed" for item in checks),
                    "blocked": len(blocked), "attention": len(attention)},
        "checks": checks,
        "billing": {
            "provider": health.get("provider"),
            "billing_model": health.get("billing_model"),
            "payment_flow": health.get("payment_flow"),
            "counts": health.get("counts"),
            "checks": health.get("checks"),
            "next_step": health.get("next_step")
        } if health else {},
        "remaining_manual_gates": [
            "Cash App does not provide an automatic payment webhook in this setup; an owner must independently verify the settled payment.",
            "Approve a receipt only when its exact Money Hunter reference, $19.99 amount, recipient and pending payment intent all match.",
            "The customer must sign in before creating a payment intent; Premium remains locked until the owner approves the verified receipt.",
            "Gmail-to-admin-board automatic receipt ingestion is not connected; the owner must enter the message ID and transaction details."
        ],
        "safety": "Read-only production checks and synthetic browser tests only. No live payment, membership, claim, bid, contract, or customer-data action is performed."
    }
    REPORT.parent.mkdir(parents=True, exist_ok=True)
    REPORT.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2))
    return 1 if blocked else 0

if __name__ == "__main__":
    sys.exit(main())
