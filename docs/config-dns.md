# DNS

lumenetwork.org's DNS records. The domain is registered at Dynadot, and its DNS is hosted on Cloudflare, in the Lume Network account ([`config-cloudflare.md`](config-cloudflare.md)), so the app can serve the domain: a Worker can attach only to a zone that's active on Cloudflare. The zone's nameservers are `kyrie.ns.cloudflare.com` and `sydney.ns.cloudflare.com`.

DNS records are public by design, so nothing here is secret.

DNS changes are made in Cloudflare, under DNS → Records. When the records change, change the table below and [`config-cloudflare-dns-backup-bind.txt`](config-cloudflare-dns-backup-bind.txt) to match. That file is a BIND zone file Cloudflare can import (DNS → Records → **Import and Export**), so it doubles as a backup of the zone; its `cf_tags=cf-proxied:false` comments keep imported CNAME records DNS only. It leaves out the website's two records, which come back by attaching the Custom Domains again.

## Records

TTL is Auto throughout. The website's two records belong to the Worker's Custom Domains ([`config-cloudflare.md`](config-cloudflare.md) → Domain): Cloudflare created them, proxies them and shows them read-only, and removing a Custom Domain removes its record. Every other record is DNS only (grey cloud); the DKIM and Return-Path CNAMEs must never be proxied.

| Name | Type | Value | What it's for |
|---|---|---|---|
| `lumenetwork.org` | MX | `0 aspmx.l.google.com` | Google Workspace email |
| `lumenetwork.org` | MX | `5 alt1.aspmx.l.google.com` | Google Workspace email |
| `lumenetwork.org` | MX | `5 alt2.aspmx.l.google.com` | Google Workspace email |
| `lumenetwork.org` | MX | `10 alt3.aspmx.l.google.com` | Google Workspace email |
| `lumenetwork.org` | MX | `10 alt4.aspmx.l.google.com` | Google Workspace email |
| `lumenetwork.org` | AAAA | `100::`, proxied | The app, through the Worker's Custom Domain |
| `www.lumenetwork.org` | AAAA | `100::`, proxied | The app, which redirects `www` to `lumenetwork.org` |
| `lumenetwork.org` | TXT | `google-site-verification=5SAjH9bX730j0C5N8libZhWD9mZ-sauiKgIforjkrJc` | Proves domain ownership to Google |
| `lumenetwork.org` | TXT | SPF, below | Which servers may send email as lumenetwork.org |
| `_dmarc.lumenetwork.org` | TXT | `v=DMARC1; p=none;` | DMARC policy: monitor only, no reports |
| `k2._domainkey.lumenetwork.org` | CNAME | `dkim2.mcsv.net` | Mailchimp's DKIM signing key (`mcsv.net` is Mailchimp's) |
| `k3._domainkey.lumenetwork.org` | CNAME | `dkim3.mcsv.net` | Mailchimp's DKIM signing key |
| `pm-bounces.lumenetwork.org` | CNAME | `pm.mtasv.net` | Postmark's Return-Path domain, which receives bounces (`mtasv.net` is Postmark's) |
| `20261216190926pm._domainkey.lumenetwork.org` | TXT | DKIM key, below | Postmark's DKIM signing key |
| `default._domainkey.lumenetwork.org` | TXT | DKIM key, below | DKIM key under cPanel's default selector, probably for mail the old web host sent |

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

The registrar transfer to Dynadot completed on 2026-12-14, and the zone became Active on Cloudflare the same day. It took over from the old web host's nameservers, `ns1.syd6.hostyourservices.net` and `ns2.syd6.hostyourservices.net`. Lume has no access to the host's control panel, cPanel, so the host's own copy of the zone is out of reach and no longer matters. Cloudflare's zone was imported from the backup file, which leaves out these records the old zone had:

- `localhost` A and AAAA records (`127.0.0.1`, `::1`): web host defaults with no use.
- `_cpanel-dcv-test-record` and `_acme-challenge` TXT records: values cPanel writes to validate certificates through DNS, which it can do only while it hosts the zone.

DNSSEC was off before the move and is still off: there's no DS record for the domain.

### Checks after the move

- Email reaches a lumenetwork.org Google Workspace inbox from an outside address, and a reply from Workspace arrives without landing in spam.
- Mailchimp's domain authentication page still shows lumenetwork.org as verified.

## The old WordPress site

The app has served lumenetwork.org since 2026-12-19. The old site stays on its host while the hosting plan is paid, at `110.232.143.72` (IPv6 `2400:b800:8::72`). The host picks the site by the name requested, so the bare IP shows a cPanel page. To reach the old site, ask for lumenetwork.org at that IP: `curl --resolve lumenetwork.org:443:110.232.143.72 https://lumenetwork.org/about`, or for a browser, a line `110.232.143.72 lumenetwork.org www.lumenetwork.org` in your computer's hosts file, removed afterwards. WordPress admin is at `/wp_192cc/wp-admin`. Its certificate is valid until 2027-01-30.

To put the old site back, remove both Custom Domains from the Worker (Workers & Pages → `lume-app` → Domains), then add these records, all DNS only: `lumenetwork.org` A `110.232.143.72`, `lumenetwork.org` AAAA `2400:b800:8::72`, and `www.lumenetwork.org` CNAME `lumenetwork.org`.

## Still to do

- **Cancel the old hosting**, which also ends the way back above.
- **SPF.** The old host's addresses, `+a`, `include:mail-filtering.hosting-service.net.au` and `include:spf.hostyourservices.net` matter only while the old host sends mail. Remove them when the hosting is cancelled, along with `default._domainkey`. SPF allows at most 10 DNS lookups, and the nested includes may be close to it; check the record with an SPF checker after any change.
- **DKIM for Google Workspace.** There's no `google._domainkey` record, so mail sent through Workspace isn't DKIM-signed as lumenetwork.org. Workspace's admin console generates the key to add.
- **DMARC** is `p=none` with no reporting address. Once SPF and DKIM pass for every sender, a reporting address (`rua=`) and a stricter policy protect the domain from spoofing.
- **DNSSEC.** Turn it on in Cloudflare (DNS → Settings), then add the DS record Cloudflare shows at Dynadot.
