# Majilis Hostel Cloud · V7 RC23

Private code review snapshot. Open **web/index.html** in an editor to trace the dashboard scripts. For an offline database review, start with **database/test.mjs**. The test runs in a new in-memory PGlite instance with synthetic accounts and no production access.

## Run the database checks

Use Node.js 22 or newer from the repository root.

    npm install --ignore-scripts
    npm test

A successful run finishes with test23 and an exit code of zero. The runner exercises the upgrade sequence, roles, guardian links, fee calculations and reminder queues. It does not send messages or establish actual device delivery.

## Review map

| Area | Files |
| --- | --- |
| Dashboard and sign-in | web/index.html, web/app.js |
| QR and manual attendance | web/hc-v7-identity-attendance.js |
| Hostel fees, instalments, monthly edits and mess fees | web/hc-v7-fees.js, database/RC23.sql |
| Smart reminders and settings | web/hc-bulk.js, web/hc15.js |
| Email, WhatsApp and push | supabase/functions/ |
| Simulated student and parent reminder tests | database/test23.sql |

## Scope and limitations

This snapshot includes the RC23 static site with replacement settings, the available upgrade scripts and the local notification function sources. The database scripts build on an existing Hostel Cloud installation. The fixture directory models that environment for tests. Never apply the fixtures, test scripts or the entire SQL directory to a hosted project.

The WhatsApp and email source files are local versions and may differ from deployed functions, including personalized templates and delivery tracking. The AI source is from the V6.2.1 conversational setup archive. The private Meta approval job, credentials, real records and live project settings are excluded. Review the queue contracts against deployed versions before any release.

## Safe review

Use a separate checkout and disposable Supabase and Firebase projects for interactive testing. Replace the example settings in web/supabase-config.js and web/firebase-config.js locally only. Never commit your configured copies. The recovery and reminder links use hostel.example.invalid. Keep outgoing jobs disabled in test environments. Do not put server-side secrets in web/. Only web/ is a static site root.

Please report findings with the affected file, role, reproduction steps using fictitious data and expected behaviour. Check access across unrelated families, repeated payment requests and reminder retries. Keep review materials private.

