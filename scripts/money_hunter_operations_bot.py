#!/usr/bin/env python3
"""Money Hunter Operations Bot: read-only checks of the published Wix site and billing backend."""
from __future__ import annotations
import json, os, pathlib, sys, urllib.request
from datetime import datetime, timezone

ROOT = pathlib.Path(__file__).resolve().parents[1]
REPORT = ROOT / "money-hunter" / "reports" / "operations.json"
APP_URL = os.getenv("MONEY_HUNTER_APP_URL", "https://headless-vxadtpakbxn-kinghiott0615-140d.wix-site-host.com/")
RESEARCH_URL = os.getenv("MONEY_HUNTER_RESEARCH_URL", "https://justinhiott2.github.io/alwayson-ai/")
HEALTH_URL = os.getenv("MONEY_HUNTER_BILLING_HEALTH_URL", "https://unjulxbkxnscwkxlmtbd.supabase.co/functions/v1/billing-health")
UA = "MoneyHunterOperationsBot/2.1 (read-only health checks)"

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
        checks.append(check("Published Money Hunter Wix homepage", 200 <= code < 400, "HTTP " + str(code) + ": " + APP_URL))
    except Exception as exc:
        checks.append(check("Published Money Hunter Wix homepage", False, type(exc).__name__ + ": " + str(exc)[:220]))

    for name, url in [
        ("Member account page", APP_URL + "account.html"),
        ("Account payment script", APP_URL + "account.js"),
        ("Cloud membership and workspace script", APP_URL + "cloud.js"),
    ]:
        try:
            code, body, content_type = get(url)
            checks.append(check(name, 200 <= code < 400, "HTTP " + str(code) + "; " + str(len(body)) + " bytes; " + content_type))
        except Exception as exc:
            checks.append(check(name, False, type(exc).__name__ + ": " + str(exc)[:220]))

    for name, url in [
        ("Research reports dashboard page", RESEARCH_URL + "reports.html"),
        ("Autonomous agent report page", RESEARCH_URL + "agents/index.html"),
        ("Latest published opportunity report", RESEARCH_URL + "reports/latest.json"),
        ("Source scan status file", RESEARCH_URL + "scan-status.json"),
    ]:
        try:
            code, body, content_type = get(url)
            checks.append(check(name, 200 <= code < 400, "HTTP " + str(code) + "; " + str(len(body)) + " bytes; " + content_type))
        except Exception as exc:
            checks.append(check(name, False, type(exc).__name__ + ": " + str(exc)[:220]))

    try:
        _, body, _ = get(RESEARCH_URL + "scan-status.json")
        scan = json.loads(body)
        scan_status = str(scan.get("status") or ("completed" if scan.get("checked_at") else "unknown"))
        scan_ready = bool(scan.get("checked_at")) and scan_status not in {"not_run", "failed", "blocked", "error"}
        scan_detail = str(scan.get("message") or scan.get("important") or scan.get("check_type") or "No detail supplied")
        detail = "status=" + scan_status + "; checked_at=" + str(scan.get("checked_at", "not available")) + "; " + scan_detail
        checks.append(check("Automated source scan has completed", scan_ready, detail, critical=False))
    except Exception as exc:
        checks.append(check("Automated source scan has completed", False, type(exc).__name__ + ": " + str(exc)[:220], critical=False))
        scan = {}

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
                            "Configured" if automatic_webhook is True else "Not connected; each payment must be reviewed by the owner",
                            critical=False))
    except Exception as exc:
        checks.append(check("Supabase billing health endpoint", False, type(exc).__name__ + ": " + str(exc)[:220]))

    blocked = [item for item in checks if item["status"] == "blocked"]
    attention = [item for item in checks if item["status"] == "attention"]
    report = {
        "bot": "Money Hunter Operations Bot",
        "checked_at": datetime.now(timezone.utc).isoformat(),
        "app_url": APP_URL,
        "status": "blocked" if blocked else ("attention" if attention else "healthy"),
        "summary": {"checks": len(checks), "passed": sum(item["status"] == "passed" for item in checks),
                    "blocked": len(blocked), "attention": len(attention)},
        "checks": checks,
        "research": {
            "scan_status": scan_status if scan else "unknown",
            "scan_message": scan_detail if scan else "No source scan status available",
            "published_report_date": None
        },
        "billing": {
            "provider": health.get("provider"),
            "billing_model": health.get("billing_model"),
            "payment_flow": health.get("payment_flow"),
            "counts": health.get("counts"),
            "checks": health.get("checks"),
            "next_step": health.get("next_step")
        } if health else {},
        "remaining_manual_gates": [
            "Cash App has no automatic payment webhook in this setup; the owner must independently verify the settled payment.",
            "Approve a receipt only when its exact Money Hunter reference, $19.99 amount, recipient and pending payment intent all match.",
            "The customer must sign in before creating a payment intent; Premium remains locked until the owner approves the verified receipt.",
            "Gmail-to-admin-board automatic receipt ingestion is not connected; the owner must enter the message ID and transaction details.",
            "The source monitor reports HTTP reachability only; it does not search claimant databases or prove entitlement."
        ],
        "safety": "Read-only production checks and synthetic browser tests only. No live payment, membership, claim, bid, contract, or customer-data action is performed."
    }
    try:
        report_data = json.loads(get(RESEARCH_URL + "reports/latest.json")[1])
        report["research"]["published_report_date"] = report_data.get("report_date")
    except Exception:
        pass
    REPORT.parent.mkdir(parents=True, exist_ok=True)
    REPORT.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2))
    return 1 if blocked else 0

if __name__ == "__main__":
    sys.exit(main())
