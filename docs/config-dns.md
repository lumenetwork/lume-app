# DNS

lumenetwork.org's DNS records, and the plan to move them to Cloudflare. The domain's registration is moving to Dynadot; its nameservers will move to Cloudflare, in the Lume Network account ([`config-cloudflare.md`](config-cloudflare.md)), so the app can serve the domain: a Worker can attach only to a zone that's active on Cloudflare.

DNS records are public by design, so nothing here is secret.

Status: records exported from the current host on 2026-12-09. Steps 3 to 6 below were done on 2026-12-14: the zone is on Cloudflare and Pending, with nameservers `kyrie.ns.cloudflare.com` and `sydney.ns.cloudflare.com`. If it's still Pending on 2027-01-11, Cloudflare deletes it.

## Current records

Served by the current web host's nameservers, `ns1.syd6.hostyourservices.net` and `ns2.syd6.hostyourservices.net`, every record with a TTL of 14400 (4 hours). The **At the move** column says what happens to each when the zone moves to Cloudflare.

| Name | Type | Value | What it's for | At the move |
|---|---|---|---|---|
| `lumenetwork.org` | MX | `0 aspmx.l.google.com` | Google Workspace email | Keep |
| `lumenetwork.org` | MX | `5 alt1.aspmx.l.google.com` | Google Workspace email | Keep |
| `lumenetwork.org` | MX | `5 alt2.aspmx.l.google.com` | Google Workspace email | Keep |
| `lumenetwork.org` | MX | `10 alt3.aspmx.l.google.com` | Google Workspace email | Keep |
| `lumenetwork.org` | MX | `10 alt4.aspmx.l.google.com` | Google Workspace email | Keep |
| `lumenetwork.org` | A | `110.232.143.72` | The current website, on the current host | Keep, DNS only, until the app replaces the site |
| `lumenetwork.org` | AAAA | `2400:b800:8::72` | The current website, on the current host | Keep, DNS only, until the app replaces the site |
| `www.lumenetwork.org` | CNAME | `lumenetwork.org` | `www` serves the same site | Keep, DNS only |
| `localhost.lumenetwork.org` | A | `127.0.0.1` | A web host default with no use | Drop |
| `localhost.lumenetwork.org` | AAAA | `::1` | A web host default with no use | Drop |
| `lumenetwork.org` | TXT | `google-site-verification=5SAjH9bX730j0C5N8libZhWD9mZ-sauiKgIforjkrJc` | Proves domain ownership to Google | Keep |
| `lumenetwork.org` | TXT | SPF, below | Which servers may send email as lumenetwork.org | Keep as is; tidy after the move |
| `_dmarc.lumenetwork.org` | TXT | `v=DMARC1; p=none;` | DMARC policy: monitor only, no reports | Keep |
| `k2._domainkey.lumenetwork.org` | CNAME | `dkim2.mcsv.net` | Mailchimp's DKIM signing key (`mcsv.net` is Mailchimp's) | Keep, DNS only |
| `k3._domainkey.lumenetwork.org` | CNAME | `dkim3.mcsv.net` | Mailchimp's DKIM signing key | Keep, DNS only |
| `default._domainkey.lumenetwork.org` | TXT | DKIM key, below | DKIM key under cPanel's default selector, probably for mail the current host sends | Keep while the current host sends mail |
| `_cpanel-dcv-test-record.lumenetwork.org` | TXT | `_cpanel-dcv-test-record=vGqNPn2I629f1RAVOwKD8D6EH2V3RrpDQpBcCqS2aMQ5ie9CWwOe3MZ5Ed2EpwnY` | cPanel's test of whether it can validate certificates through DNS; it writes a fresh value each time | Drop |
| `_acme-challenge.lumenetwork.org` | TXT | `FIlHCf_DxGRJ8cBI4d6jsD5iJgb8iwNU25-PzEAsveo` | The token from the host's last certificate issuance; each renewal writes a new one | Drop |
| `lumenetwork.org` | NS | `ns1.syd6.hostyourservices.net`, `ns2.syd6.hostyourservices.net` (TTL 21600) | The current nameservers | Replaced by Cloudflare's |
| `lumenetwork.org` | SOA | `ns1.syd6.hostyourservices.net. root.syn03ae.syd6.hostyourservices.net.` | Zone metadata | Replaced by Cloudflare's |

The SPF record:

```
v=spf1 ip4:110.232.143.72 ip4:103.18.109.181 +a +mx +ip4:103.18.109.130 +include:_spf.google.com +include:mail-filtering.hosting-service.net.au include:spf.hostyourservices.net ~all
```

`default._domainkey`'s value, in the two quoted strings DNS stores it as:

```
"v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAr2bAb/KmeYjYa7WPycuBJXOVOpSAqg6O//5Pvrlu9zyl7ZjEWSTOZZPIE3RynYUWlfEn0CNdY+Fyi6TSO/XhwOygIQdqG6y84nUCzuMgljSaLOkwaGj89xJIc76c501WP7WgoiOreuSNO1DLLes8ptlNKINgRrngMgkRS2FAVh2fNVLwo88lRjuB6ob9qwYr/" "ZRzUXLKitr3xzk0HYbBn2K4Es7SGMrmYP+dF5Fn9ZhRn+RX27RDMWotkzN9JWkYoi3WtK7fwKvUVD4d+x8hkjLXPJCdV2QFM4sKm4lupOPqtzaMjXyn5IFjb4VpV6NddMQgn4FghHS2l3qY8anWGQIDAQAB;"
```

## Moving the nameservers to Cloudflare

The records stay the same at both providers, so visitors and mail see no change while the switch spreads. The risk is a record left behind, which mostly means email.

Steps 3 to 6 can run before or during the transfer, but a Free-plan zone left Pending for 28 days is deleted, and adding it again assigns different nameservers. Start them only when the nameserver change in step 7 is under four weeks away.

1. **Finish the registrar transfer to Dynadot.** A transfer keeps the current nameservers, so nothing changes yet. Nameservers can't change while the transfer is in progress; change them once, at Dynadot, after it completes.
2. **Check DNSSEC.** `Resolve-DnsName lumenetwork.org -Type DS` (or `dig DS lumenetwork.org`). If it returns a DS record, turn DNSSEC off at the registrar and wait a day before changing nameservers, or the domain stops resolving. Cloudflare can turn DNSSEC on afterwards. On 2026-12-09 there was no DS record: DNSSEC is off. Check again after the transfer, in case Dynadot turns it on.
3. **Add the zone in Cloudflare:** in the Lume Network account, Domains → **Onboard a domain**, enter `lumenetwork.org`, and choose the Free plan. The AI crawler and bot settings on that page act only on proxied traffic; the defaults are fine. **Share site and page insights** can be turned off.
4. **Import the records** from a BIND zone file, which carries the long DKIM value across intact: on the onboarding page, **Import DNS records** → **Change** → **Upload a DNS zone file**, or later from DNS → Records → **Import and Export**. Upload [`config-cloudflare-dns-backup-bind.txt`](config-cloudflare-dns-backup-bind.txt): the current host's export without the rows marked Drop or the NS and SOA records, with TTL `1` (Auto) and a `cf_tags=cf-proxied:false` comment on each A, AAAA and CNAME record. When the zone's records change, change the file to match, so it stays a backup of the zone.
5. **Check every record is DNS only** (grey cloud), with TTL Auto. Without the file's `cf-proxied:false` tags, the onboarding upload proxies the A, AAAA and `www` records. The DKIM CNAMEs must never be proxied. The website records stay DNS only so the current host keeps serving its own certificate; proxying them is a separate decision. Cloudflare's "not fully protected" warning about having no proxied records is expected.
6. **Compare** each record in the table with Cloudflare's list, then query Cloudflare's assigned nameservers directly, which answer for the zone while it's pending: `Resolve-DnsName lumenetwork.org -Type MX -Server <cloudflare nameserver>`, and the same for each name and type.
7. **Change the nameservers at Dynadot** to the two Cloudflare assigns to the zone, listed under Status above. Adding the zone again assigns different ones; update Status if that happens.
8. **Keep the current host's DNS in place** until Cloudflare shows the zone as Active and the checks below pass. Resolvers can keep the old nameservers cached for up to a day or two. From then on, cPanel's Zone Editor no longer changes anything: DNS changes are made in Cloudflare.

Nothing in cPanel or WordPress needs changing for the move: the domain and the site's addresses stay the same. If the site ends up proxied through Cloudflare, keep SSL mode on **Full** (**Flexible** makes WordPress redirect in a loop), and set any WordPress security plugin to read visitors' addresses from Cloudflare's headers.

### Checks after the switch

- Email reaches a lumenetwork.org Google Workspace inbox from an outside address, and a reply from Workspace arrives without landing in spam.
- Mailchimp's domain authentication page still shows lumenetwork.org as verified.
- https://lumenetwork.org and https://www.lumenetwork.org still load the current site.
- The host can still renew the site's certificate. The current one is a Let's Encrypt wildcard (`*.lumenetwork.org` and `lumenetwork.org`), valid until 2027-01-30. Let's Encrypt issues wildcards only through DNS validation, which cPanel can do only while it hosts the zone; that's what the dropped `_cpanel-dcv-test-record` and `_acme-challenge` records were for. After the switch, run AutoSSL from cPanel's **SSL/TLS Status** page and check that the site serves a new certificate covering `lumenetwork.org` and `www`, validated over HTTP. If AutoSSL can't issue one, proxy those two records through Cloudflare (orange cloud) with SSL mode **Full**, so visitors get Cloudflare's certificate.

## After the move

- **The app replaces the site** by attaching the Worker to `lumenetwork.org` and `www` as Custom Domains, which take the place of the A, AAAA and `www` records. The current hosting plan stays until then. Search engines can list the app's pages on those two addresses with no further change ([`config-cloudflare.md`](config-cloudflare.md) → The Worker).
- **SPF.** The host's addresses, `+a`, `include:mail-filtering.hosting-service.net.au` and `include:spf.hostyourservices.net` matter only while the current host sends mail. Remove them when it stops, along with `default._domainkey`. SPF allows at most 10 DNS lookups, and the nested includes may be close to it; check the record with an SPF checker after any change.
- **DKIM for Google Workspace.** There's no `google._domainkey` record, so mail sent through Workspace isn't DKIM-signed as lumenetwork.org. Workspace's admin console generates the key to add.
- **DMARC** is `p=none` with no reporting address. Once SPF and DKIM pass for every sender, a reporting address (`rua=`) and a stricter policy protect the domain from spoofing.
- **The email service for app sign-in** will add its own SPF and DKIM records here.
