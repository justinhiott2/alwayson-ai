import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const root = process.cwd();
const source = path.join(root, "money-hunter");
const output = path.join(root, "www");
const assets = path.join(root, "assets");
fs.rmSync(output, { recursive: true, force: true });
fs.cpSync(source, output, { recursive: true });
fs.copyFileSync(path.join(root, "privacy.html"), path.join(output, "privacy.html"));
fs.copyFileSync(path.join(root, "delete-account.html"), path.join(output, "delete-account.html"));
fs.mkdirSync(assets, { recursive: true });
const svg = fs.readFileSync(path.join(source, "icon.svg"));
await sharp(svg).resize(1024, 1024).png().toFile(path.join(assets, "icon-only.png"));
await sharp(svg).resize(512, 512).png().toFile(path.join(root, "google-play", "icon-512.png"));
const splash = Buffer.from('<svg width="2732" height="2732" xmlns="http://www.w3.org/2000/svg"><rect width="2732" height="2732" fill="#090d16"/><text x="50%" y="48%" text-anchor="middle" font-family="Arial,sans-serif" font-size="190" font-weight="700" fill="#e8bd58">MONEY HUNTER</text><text x="50%" y="55%" text-anchor="middle" font-family="Arial,sans-serif" font-size="90" fill="#eef3fa">Find • Verify • Organize</text></svg>');
await sharp(splash).png().toFile(path.join(assets, "splash.png"));

const indexPath = path.join(output, "index.html");
let html = fs.readFileSync(indexPath, "utf8");
html = html.replaceAll('href="../privacy.html"', 'href="./privacy.html"').replaceAll('href="../delete-account.html"', 'href="./delete-account.html"');
const nativeGuard = `
<script>
(function () {
  var isNative = !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === "function" && window.Capacitor.isNativePlatform());
  if (!isNative) return;
  var pricing = document.getElementById("pricing");
  if (pricing) pricing.innerHTML = '<div class="panel"><h2>Membership</h2><p class="muted">Premium membership is not available inside this Android preview. Google Play Billing must be integrated and approved before paid features are enabled.</p></div>';
  document.querySelector('[data-tab="pricing"]')?.remove();
  document.getElementById("memberAdminNav")?.remove();
  document.getElementById("memberAdmin")?.remove();
  document.getElementById("premiumCheckout")?.remove();
  document.getElementById("cashAppPaymentDetails")?.remove();
})();
</script>
`;
html = html.replace("</body>", nativeGuard + "</body>");
fs.writeFileSync(indexPath, html);
console.log("Prepared Money Hunter Android web bundle, privacy/deletion pages, and store icon.");
