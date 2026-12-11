# Guide integration — December 11, 2026

Upstream museum source: haorui04/Paeleap-Tourmate- at 12c742676ede55fc572d3b4d53c4a56a3083e7e8.
The two bilingual selector cards navigate to the same deployment: /?persona=china-travel and /?persona=little-de-rabbit. Existing /museum and exhibit QR links remain supported. Both guides link back to /.

The museum UI, robe animation, aisle routing and account-owned saved exhibits are integrated without replacing the existing travel UI, provider configuration, travel tools, authentication, or safety pipeline. Museum visitor replies are only evaluated after existing persona and safety checks.

## Required deployment configuration
Apply supabase/deshou-saved-exhibits-schema.sql in the existing project after the Deshou catalogue tables exist (only if the table has not already been installed). No browser service-role key is required. Existing Supabase and model environment variables remain unchanged.

## Acceptance checks
- Open / and check the two cards against the teammate's reference.
- Open travel and send a travel question; switch guide returns to /.
- Open museum; verify Explore, sign-in gated Tour/Ask/Saved, bilingual toggle, animated robe and exhibit navigation.
- Save one exhibit, refresh, remove it, and verify a second account cannot read it.
- Open /museum and /?persona=little-de-rabbit&artifact=DS005.
- Verify mobile layout, reduced motion, and fallback when WebGL is unavailable.

The production build and end-to-end visual comparison must be verified through CI or a configured preview before submission.
