# devjournal - the lume-app team development journal

This journal keeps humans, and secondarily agents, up to date on significant code changes and architectural decisions.

Each entry: **Date** | **Author** | **Title**, followed by at most 360 characters of description, usually one sentence. Author is the person, plus `(with <agent>)` when an agent helped. Most recent first. When a rebase conflicts here, keep both entries, in date order, with their original dates.

---

## 2026-12-08 | James (with Opus 5.5) | lume-app starts on React Router, Cloudflare and Supabase

One codebase serves the public website at lumenetwork.org and the members' app. It's React Router 8 on Cloudflare Workers, with Supabase for Postgres, sign-in and storage, similar to limicon-app (`docs/reference-limiconapp.md`).
