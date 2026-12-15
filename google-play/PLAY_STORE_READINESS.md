# Google Play readiness — Money Hunter AI

## Android build scaffold

- Capacitor Android project is generated during CI from the existing `money-hunter/` web app.
- Proposed package ID: `com.moneyhunterai.app`. This is provisional. Confirm availability and ownership before the first Play Console upload because package names are permanent.
- Capacitor 8.7.1 is pinned to Android API 36.
- CI produces a debug APK and an **unsigned** release AAB for technical review.
- A signed upload AAB still requires a persistent upload keystore and GitHub Actions secrets:
  - `ANDROID_KEYSTORE_BASE64`
  - `ANDROID_KEYSTORE_PASSWORD`
  - `ANDROID_KEY_ALIAS`
  - `ANDROID_KEY_PASSWORD`
- Do not commit the keystore or passwords to the repository.

## Blocking items before Play submission

1. **Billing policy:** The current website membership code displays Cash App manual billing, while the Stripe checkout function in Supabase is explicitly retired. For digital premium functionality distributed through Google Play, implement Google Play Billing or confirm eligibility and enroll in an allowed alternative billing program. Do not expose Cash App or ordinary Stripe web checkout as an in-app workaround.
2. **Account deletion:** Account creation exists. Implement and test deletion of the authenticated account and associated personal data, plus a public web deletion request URL. The current app does not yet provide a verified end-to-end account deletion flow.
3. **Privacy contact:** Replace the contact placeholder in the privacy policy with a monitored support email or working contact mechanism.
4. **Data safety:** Audit all Supabase functions, analytics, local storage, third-party SDKs, and any payment processing. Complete Play Console Data safety answers from actual behavior, not assumptions.
5. **Native app validation:** Run Android emulator/device tests, including sign-up, login, offline behavior, links, backups, accessibility, and account deletion.
6. **Store assets:** Produce the 512 × 512 icon, 1024 × 500 feature graphic, and genuine Android phone screenshots.
7. **Play Console:** Confirm developer account type, verify the package name, complete app-content declarations, content rating, app access instructions, and testing track requirements.
8. **Signing:** Configure a persistent upload keystore securely and produce a signed release AAB.

## Known app behavior to disclose

- Supabase Auth is used for account creation and sign-in.
- The app sends analytics events (page view, signup, login, checkout start) with a browser-generated visitor identifier, page path, referrer host, and device type.
- User profile display name is stored in Supabase when saved; other research records and profile data are also described in the app as browser-local. Confirm exact storage paths in the final audit.
- Public source links open third-party agency and search websites.
- Payment features are not ready for Play distribution and must remain disabled in the Android build until compliant billing is implemented.

## Submission status

**Prepared scaffold only. Not approved for Google Play submission.** A successful Android build does not mean Google Play policy review has passed.
