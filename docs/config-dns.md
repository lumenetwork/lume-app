# DNS

lumenetwork.org's DNS records. The domain is registered at Dynadot, and its DNS is hosted on Cloudflare, in the Lume Network account ([`config-cloudflare.md`](config-cloudflare.md)), so the app can serve the domain: a Worker can attach only to a zone that's active on Cloudflare. The zone's nameservers are `kyrie.ns.cloudflare.com` and `sydney.ns.cloudflare.com`.

DNS records are public by design, so nothing here is secret.

DNS changes are made in Cloudflare, under DNS → Records. When the records change, change the table below and [`config-cloudflare-dns-backup-bind.txt`](config-cloudflare-dns-backup-bind.txt) to match. That file is a BIND zone file Cloudflare can import (DNS → Records → **Import and Export**), so it doubles as a backup of the zone; its `cf_tags=cf-proxied:false` comments keep imported A, AAAA and CNAME records DNS only.

## Records

Every record is DNS only (grey cloud), with TTL Auto. The DKIM and Return-Path CNAMEs must never be proxied. The website records stay DNS only so the current host keeps serving its own certificate; proxying them is a separate decision. Cloudflare's "not fully protected" warning about having no proxied records is expected.

| Name | Type | Value | What it's for |
|---|---|---|---|
| `lumenetwork.org` | MX | `0 aspmx.l.google.com` | Google Workspace email |
| `lumenetwork.org` | MX | `5 alt1.aspmx.l.google.com` | Google Workspace email |
| `lumenetwork.org` | MX | `5 alt2.aspmx.l.google.com` | Google Workspace email |
| `lumenetwork.org` | MX | `10 alt3.aspmx.l.google.com` | Google Workspace email |
| `lumenetwork.org` | MX | `10 alt4.aspmx.l.google.com` | Google Workspace email |
| `lumenetwork.org` | A | `110.232.143.72` | The current website, on the current host, until the app replaces it |
| `lumenetwork.org` | AAAA | `2400:b800:8::72` | The current website, on the current host, until the app replaces it |
| `www.lumenetwork.org` | CNAME | `lumenetwork.org` | `www` serves the same site |
| `lumenetwork.org` | TXT | `google-site-verification=5SAjH9bX730j0C5N8libZhWD9mZ-sauiKgIforjkrJc` | Proves domain ownership to Google |
| `lumenetwork.org` | TXT | SPF, below | Which servers may send email as lumenetwork.org |
| `_dmarc.lumenetwork.org` | TXT | `v=DMARC1; p=none;` | DMARC policy: monitor only, no reports |
| `k2._domainkey.lumenetwork.org` | CNAME | `dkim2.mcsv.net` | Mailchimp's DKIM signing key (`mcsv.net` is Mailchimp's) |
| `k3._domainkey.lumenetwork.org` | CNAME | `dkim3.mcsv.net` | Mailchimp's DKIM signing key |
| `pm-bounces.lumenetwork.org` | CNAME | `pm.mtasv.net` | Postmark's Return-Path domain, which receives bounces (`mtasv.net` is Postmark's) |
| `20261216190926pm._domainkey.lumenetwork.org` | TXT | DKIM key, below | Postmark's DKIM signing key |
| `default._domainkey.lumenetwork.org` | TXT | DKIM key, below | DKIM key under cPanel's default selector, probably for mail the current host sends |

Postmark sends the app's sign-in email. Its mail uses `pm-bounces.lumenetwork.org` as the envelope sender, which carries Postmark's own SPF record through the CNAME, so the SPF record below doesn't need to list Postmark.

The SPF record:

```
v=spf1 ip4:110.232.143.72 ip4:103.18.109.181 +a +mx +ip4:103.18.109.130 +include:_spf.google.com +include:mail-filtering.hosting-service.net.au include:spf.hostyourservices.net ~all
```

`default._domainkey`'s value, in the two quoted strings DNS stores it as:

```
"v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAr2bAb/KmeYjYa7WPycuBJXOVOpSAqg6O//5Pvrlu9zyl7ZjEWSTOZZPIE3RynYUWlfEn0CNdY+Fyi6TSO/XhwOygIQdqG6y84nUCzuMgljSaLOkwaGj89xJIc76c501WP7WgoiOreuSNO1DLLes8ptlNKINgRrngMgkRS2FAVh2fNVLwo88lRjuB6ob9qwYr/" "ZRzUXLKitr3xzk0HYbBn2K4Es7SGMrmYP+dF5Fn9ZhRn+RX27RDMWotkzN9JWkYoi3WtK7fwKvUVD4d+x8hkjLXPJCdV2QFM4sKm4lupOPqtzaMjXyn5IFjb4VpV6NddMQgn4FghHS2l3qY8anWGQIDAQAB;"
```

`20261216190926pm._domainkey`'s value:

```
k=rsa;p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQCFUfObM63euoKPr+6Sw0rPAzvcB+P4j7ynFB8CehLfpKlnW8b6KwvJG+qFPdXSK+2DymUfOEX0fivuPBlfu8cwz5b8bBuod+Nx+yQ5KlH07q/MXdWhmqVG3jaft8GFNiKHf/6exLYKiCMHtc3Nu3w5PkzOHgTD6Hs6fCzAb/RMmwIDAQAB
```

## The move to Cloudflare

The registrar transfer to Dynadot completed on 2026-12-14, and the zone became Active on Cloudflare the same day. It took over from the current web host's nameservers, `ns1.syd6.hostyourservices.net` and `ns2.syd6.hostyourservices.net`. Lume has no access to the host's control panel, cPanel, so the host's own copy of the zone is out of reach and no longer matters. Cloudflare's zone was imported from the backup file, which leaves out these records the old zone had:

- `localhost` A and AAAA records (`127.0.0.1`, `::1`): web host defaults with no use.
- `_cpanel-dcv-test-record` and `_acme-challenge` TXT records: values cPanel writes to validate certificates through DNS, which it can do only while it hosts the zone.

DNSSEC was off before the move and is still off: there's no DS record for the domain.

Nothing on the host or in WordPress needed changing: the domain and the site's addresses are the same. If the site is ever proxied through Cloudflare, keep SSL mode on **Full** (**Flexible** makes WordPress redirect in a loop), and set any WordPress security plugin to read visitors' addresses from Cloudflare's headers.

### Checks after the move

- Email reaches a lumenetwork.org Google Workspace inbox from an outside address, and a reply from Workspace arrives without landing in spam.
- Mailchimp's domain authentication page still shows lumenetwork.org as verified.
- https://lumenetwork.org and https://www.lumenetwork.org still load the current site.
- The site's certificate gets renewed. The host renews it on its own schedule. The current one is a Let's Encrypt wildcard (`*.lumenetwork.org` and `lumenetwork.org`), valid until 2027-01-30. Let's Encrypt issues wildcards only through DNS validation, which the host can no longer do now that Cloudflare serves the zone. The host's renewal may fall back to a certificate for `lumenetwork.org` and `www` validated over HTTP, but that's unconfirmed. Check the certificate https://lumenetwork.org serves (the browser's padlock shows its expiry date). If it still expires on 2027-01-30 a week before then, proxy `lumenetwork.org` and `www` through Cloudflare (orange cloud) with SSL mode **Full**, so visitors get Cloudflare's certificate. **Full** keeps accepting the host's certificate after it expires.

## Still to do

- **The app replaces the site** by attaching the Worker to `lumenetwork.org` and `www` as Custom Domains, which take the place of the A, AAAA and `www` records. The current hosting plan stays until then. Search engines can list the app's pages on those two addresses with no further change ([`config-cloudflare.md`](config-cloudflare.md) → The Worker). At the same time, set Supabase's Site URL to `https://lumenetwork.org` ([`config-supabase.md`](config-supabase.md) → Sign-in email) and point Postmark's three suppression webhooks at lumenetwork.org ([`config-postmark.md`](config-postmark.md)); the redirect URLs and the Turnstile widget already include it.
- **SPF.** The host's addresses, `+a`, `include:mail-filtering.hosting-service.net.au` and `include:spf.hostyourservices.net` matter only while the current host sends mail. Remove them when it stops, along with `default._domainkey`. SPF allows at most 10 DNS lookups, and the nested includes may be close to it; check the record with an SPF checker after any change.
- **DKIM for Google Workspace.** There's no `google._domainkey` record, so mail sent through Workspace isn't DKIM-signed as lumenetwork.org. Workspace's admin console generates the key to add.
- **DMARC** is `p=none` with no reporting address. Once SPF and DKIM pass for every sender, a reporting address (`rua=`) and a stricter policy protect the domain from spoofing.
- **DNSSEC.** Turn it on in Cloudflare (DNS → Settings), then add the DS record Cloudflare shows at Dynadot.
