# Brainfile analytics page

The unlisted, phone-friendly dashboard is published at:

`https://mayank4853s.github.io/viralforge-site/analytics-7f3k9q2m4x8p1c5d.html`

The URL is intentionally not linked from the public home page. It is unlisted rather than access-controlled; anyone with the URL can view the aggregate channel snapshot.

## GitHub Actions secrets

Configure these repository secrets in `Mayank4853s/viralforge-site`:

- `GOOGLE_CLIENT_ID` — OAuth installed-app client ID.
- `GOOGLE_CLIENT_SECRET` — matching OAuth client secret.
- `YOUTUBE_REFRESH_TOKEN` — refresh token for the channel owner, authorized for YouTube Analytics read-only and YouTube read-only access.

The workflow exchanges the refresh token for a short-lived access token, fetches a rolling 28-day YouTube Analytics report and top videos, then obtains video titles through the YouTube Data API. Credentials are never written to the repository. Google’s current `reports.query` channel reports do not support thumbnail impression counts or CTR, so the dashboard shows CTR as `N/A`; it does not invent a value. Getting CTR requires a separate YouTube Reporting API reach report.

## Refreshing

`.github/workflows/analytics.yml` runs every Monday at 06:00 UTC. To refresh on demand, open the repository’s **Actions → Refresh Brainfile analytics → Run workflow**. A successful run commits the refreshed `analytics.json`; the static page reads it from the same GitHub Pages origin.

If Google responds with `accessNotConfigured`, enable the **YouTube Analytics API** in Cloud project `viralforge-youtube-516700`. The workflow fails before replacing the existing snapshot.
