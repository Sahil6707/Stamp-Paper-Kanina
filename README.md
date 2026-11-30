# Stamp Paper Kanina

The static bilingual site is in `site/`. It uses the existing Mumbai Supabase project. Its public key can be used in the browser. Customer records and PDFs stay in Supabase.

## Release dependencies

- Configure Supabase Auth email templates for both signup and magic-link messages with `{{ .Token }}` only. Set an OTP expiry and server rate limits, configure a verified SMTP sender, and test a new and returning mailbox. The browser imposes a 60-second resend interval.
- Enable Google in Supabase with the private OAuth client credentials, configure the Supabase callback in Google, and allow the production and explicitly selected preview return URLs. Keep email verification enabled.
- Apply `db/kanina.sql` once. The immutable final product is stored separately from supporting documents. History search checks the database under the caller's permissions.
- Deploy `functions/mail-worker.ts` as kanina-mail, with platform JWT verification disabled for this worker only; the handler requires its own bearer secret. Set KANINA_WORKER_SECRET, RESEND_API_KEY, and KANINA_FROM_EMAIL securely. Configure the matching Vault secret, pg_cron and pg_net before applying `db/schedule-mail.sql`. Failed jobs retry for up to 23 hours after the first attempt. Beyond that window, inspect the provider receipt before taking any action. Customer downloads do not enqueue email.
- PDF publication is immutable. Verify the document and recipient before publication. The email uses the authenticated customer's verified address. Payment processing is deferred.
- Configure a backup and retention plan for BOTH database records and Storage objects before making long-term retention commitments. Add the actual Search Console property verification value using the owner's Google account.
- For a clean browser test install Playwright Chromium and run tests/interface.py. Run node tests/auth.cjs for isolated auth checks. Run tests/fulfillment.sql only in a clean test transaction with the migration, then roll back.
