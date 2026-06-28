# Token Burn Dashboard

A **local** dashboard that shows where your AI usage goes and helps you decide what work
to hand the computer next. It is a feedback loop, not a high-score — **high usage is never
"good" by default.**

Built across **Codex, Claude Code, ChatGPT, Claude chat, Microsoft Copilot, Gemini, and
Cursor**. The dashboard keeps three lanes strictly separate and never adds a guess to a
measured number.

## Part of the Governed Agentic Platform

This repo is the **TOKEN/cost plane** of the Open Engine platform — a read-only cost-visibility
dashboard that reads agent-harness logs (`~/.claude`, `~/.codex` jsonl) one-way; the engine is
unaware of it. Start at [the platform getting-started guide](https://github.com/Cloud-Byte-Consulting/agentic-harness/blob/main/GETTING_STARTED.md).

Sibling pillars:
- [Cachy](https://github.com/Cloud-Byte-Consulting/Cachy) and [teo](https://github.com/Cloud-Byte-Consulting/teo) — the rest of the token/cost pillar.
- [omnigent](https://github.com/Cloud-Byte-Consulting/omnigent) — the agent harness whose logs this dashboard reads.

## The three lanes (honesty rules)

| Lane | Sources | What it is |
|------|---------|------------|
| **EXACT** | `codex_tokens`, `claude_code_tokens`, `api_tokens`, `azure_openai_tokens` | Measured token logs / billing only. Summed into `exact_total`. |
| **ACTIVITY** | ChatGPT, Claude chat, Copilot, Gemini, Cursor counts (`*_conversations`, `*_messages`, `copilot_prompts`, `cursor_requests`, …) | Measured counts, **not tokens**. |
| **ESTIMATE** | `chat_tokens_low`, `chat_tokens_high`, `confidence` | Always a labeled **band**, never a single number. |

Only **Codex, Claude Code, the provider APIs, and Azure OpenAI** expose exact tokens.
ChatGPT, consumer Claude chat, Microsoft Copilot, Gemini, and Cursor expose **no token
counts** — they are measured activity plus a labeled estimate band.

Rules the dashboard never breaks:

- Never sum exact + estimate into one number and call it a total.
- Never render an estimate as a single number — always a band.
- Never call ChatGPT / Claude chat / Copilot / Gemini / Cursor usage "measured tokens."
- The fidelity label (`measured` / `floor` / `rough`) stays visible in every view.

## This configuration

- **Exact lanes:** Codex, Claude Code.
- **Activity + estimate lanes:** ChatGPT, Claude chat, Microsoft Copilot, Gemini, Cursor.
- **Azure OpenAI:** not routed → stays scaffolded but hidden (no exact Copilot/Gemini tokens).
- **Copilot data:** your own prompt counts (no M365 admin report).
- **Day boundary / timezone:** **UTC** — dates bucket directly off log timestamps.

> The data in `data/daily-burn.sample.json` is **synthetic demo data** so every lane
> renders. Replace it with your own scrubbed rows.

## Run it

```bash
npm install
npm run build      # production build / type-check
npm run dev        # http://localhost:3000
```

## Views

1. **Daily burn heatmap** — log color scale by exact tokens (quiet days still read).
2. **Weekly trend** — log-normalized exact totals by ISO week.
3. **Model distribution** — exact sources, each labeled `exact`; chat/assistant estimate kept as a separate `estimate` band.
4. **Activity surfaces** — per-tool measured counts, shown as activity, never folded into token bars.
5. **Drivers** — grouped by `driver`, sorted by exact tokens, with % share.
6. **Top days** — ranked by exact tokens with what drove each.
7. **Same-day strip** — the latest day broken down by source incl. activity counts.
8. **Decision prompt** — the "what should the computer do next?" framing.
9. **Moving-average table** — last 30 days; exact / activity / estimate columns each labeled.
10. **Fidelity legend** — persistent `measured` / `floor` / `rough`.

Use the range control (90d / 180d / 1y / all) — it drives every view.

## Collecting data — the pipeline

One command pulls every lane and writes both the private and shareable files:

```bash
npm run data
```

It does three things:

1. **EXACT** — parses your local logs automatically:
   - **Claude Code** → `~/.claude/projects/**/*.jsonl`. Counts `input + output + cache_creation`
     tokens per UTC day as the burn, and **excludes cache-read tokens** (re-fed context,
     usually 95 %+ of the raw count and heavily discounted in billing) so context re-reads
     don't dwarf everything. The excluded total is printed for transparency. Also counts
     assistant turns → `claude_code_calls`.
   - **Codex** → `~/.codex/sessions/**/*.jsonl` (best-effort; empty if you have no Codex logs).
2. **ACTIVITY** — merges `data/manual.json` and any chat exports it points to:
   - Chat exports parsed by `scripts/pull-chat-export.mjs` (counts only, never message text):
     ```bash
     node scripts/pull-chat-export.mjs --source chatgpt --file ~/Downloads/conversations.json
     node scripts/pull-chat-export.mjs --source claude  --file ./data/raw/conversations.json
     ```
   - Microsoft Copilot / Gemini / Cursor counts you enter by hand in `data/manual.json`.
     **Never paste Copilot prompt text** — it can contain mail/document content.
3. **ESTIMATE** — the labeled `chat_tokens_low` / `chat_tokens_high` band + `confidence`, also
   from `data/manual.json`. Always a band, never folded into `exact_total`.

Outputs:

| File | Contents | Git |
|------|----------|-----|
| `data/daily-burn.local.json` | full detail incl. your real evidence notes | **gitignored (private)** |
| `data/daily-burn.sample.json` | scrubbed (evidence replaced with generic per-driver text) | committed — **this is what the app imports** |

`npm run data` is **additive** — it re-reads `daily-burn.local.json` and updates owned fields,
so labels and estimates you added by hand survive re-runs. `confidence` is set to `measured`
automatically on any day with exact tokens.

### Setup for the manual lanes

```bash
cp data/manual.example.json data/manual.json   # gitignored; keep your private notes here
```

Add one object per day under `rows` with the tools you use (`copilot_prompts`,
`gemini_messages`, `cursor_requests`, …), a conservative estimate band, and a `driver` +
`evidence`. To auto-count a chat export, drop the file under `data/raw/` and list it under
`exports`. Then run `npm run data`.

### Manual / one-off edits

You can also hand-edit `data/daily-burn.sample.json` directly — it follows the normalized row
shape (see `data/daily-burn.local.example.json` for every field). `exact_total` is **computed**
by the app from the exact lane; do not store it.

## Privacy & deploy

`data/daily-burn.sample.json` is the only data the app bundles, so **only put scrubbed rows
there.** Keep raw logs, exports, prompt text, client names, project names, repo paths,
ticket IDs, emails, and secrets in the gitignored local file.

Scrubbing pattern — replace specifics with normalized work-family language:

```
Bad:  "named customer onboarding deck, ticket OPS-4821, acme export"
Good: "shipping dashboard polish and review"
```

**Deploy command (do NOT run until you've confirmed the bundled data is scrubbed):**

```bash
npx vercel deploy --prebuilt
```

(or `npx vercel` for a guided first deploy.)

## Host as a service

The dashboard ships as a Docker image. The **primary target is Kubernetes** — images
are built and stored on TrueNAS Scale (Gitea container registry), then deployed to
the cluster via kubectl / Kustomize. Two lighter-weight alternatives (Vercel, systemd)
are documented at the end of this section.

> **Data rule stays in effect for all hosted deployments:** only
> `data/daily-burn.sample.json` (the scrubbed file) is baked into the image at build
> time. Raw logs, exports, prompt text, and private evidence never leave the machine
> that runs `npm run data`.

---

### Full pipeline at a glance

```
developer machine
  └─ npm run data              # parse logs → scrubbed sample.json
  └─ git push origin main

TrueNAS Scale / Gitea
  └─ Gitea Actions runner      # deploy/runner/docker-compose.yml
       └─ .gitea/workflows/ci.yml fires on push
            └─ docker build
            └─ docker push → Gitea container registry (port 30008)
                 :<git-sha>   immutable — use this to pin cluster rollouts
                 :latest      convenience tag

cluster
  └─ kubectl apply -k deploy/k8s/
       └─ Namespace · Deployment · Service · Ingress
       └─ Deployment pulls image from Gitea registry
       └─ Ingress exposes it (Tailscale / basic-auth / TLS — see below)
```

---

### One-time setup checklist

Complete these once before the first automated deploy.

#### 1. Enable Gitea Actions and the container registry

In your Gitea instance (Site Administration → Configuration):
- **Actions:** enable `ENABLED = true` under `[actions]`
- **Packages:** the container registry is on by default — confirm at
  `http://truenas-scale-1.tail5a208d.ts.net:30008/-/admin/config`

#### 2. Add repo secrets (used by `ci.yml`)

Gitea → repo → **Settings → Actions → Secrets**:

| Secret | Value |
|--------|-------|
| `REGISTRY_USER` | your Gitea username |
| `REGISTRY_TOKEN` | a Gitea personal access token with **packages: read + write** scope |

Generate a token at **User Settings → Applications → Access tokens**.

#### 3. Start a Gitea Actions runner

The runner executes the CI workflow. A compose file is ready at
`deploy/runner/docker-compose.yml` — run it on any Docker host that can reach both
Gitea and the cluster (TrueNAS Scale itself works fine).

```bash
# Get a registration token:
#   Gitea → repo → Settings → Actions → Runners → Create new runner
#   Copy the token — shown only once.

cd deploy/runner
cp .env.example .env
# Edit .env and paste the token into GITEA_RUNNER_TOKEN

docker compose up -d

# Verify it registered:
#   Gitea → repo → Settings → Actions → Runners
#   Status: Idle  ✓
```

The runner auto-registers on first start. After that the token in `.env` is no
longer needed (the runner stores its state in the `runner-data` volume).

#### 4. Create the registry pull secret on the cluster

The cluster needs credentials to pull images from the Gitea registry:

```bash
kubectl create secret docker-registry gitea-registry \
  --namespace token-burn \
  --docker-server=truenas-scale-1.tail5a208d.ts.net:30008 \
  --docker-username=<user> \
  --docker-password=<token>
```

`deploy/k8s/deployment.yaml` already references `gitea-registry` — create the
secret once and every new pod picks it up automatically.

#### 5. Set your ingress hostname

Edit `deploy/k8s/ingress.yaml` — replace `token-burn.local` with your actual
hostname or Tailscale machine name.

---

### Deploying to the cluster

**First deploy** (creates the namespace and all resources):

```bash
kubectl apply -k deploy/k8s/
kubectl rollout status deployment/token-burn -n token-burn
```

**Rolling update** (pin to an immutable SHA tag printed by CI):

```bash
kubectl set image deployment/token-burn \
  token-burn=truenas-scale-1.tail5a208d.ts.net:30008/cloud-byte-consulting/token-dashboard:<sha> \
  -n token-burn
kubectl rollout status deployment/token-burn -n token-burn
```

**Ongoing data updates** — run `npm run data` locally, commit the updated
`data/daily-burn.sample.json`, push → CI rebuilds the image → roll out the new SHA.

---

### Ingress and access control

`deploy/k8s/ingress.yaml` ships with commented annotation blocks. Uncomment the
approach that fits:

| Approach | Annotation to uncomment |
|----------|------------------------|
| **Tailscale-only** (recommended first step) | `whitelist-source-range: 100.64.0.0/10` — no public exposure, zero extra config |
| **Basic auth** | `auth-type: basic` + `auth-secret` referencing an htpasswd Secret |
| **TLS via cert-manager** | `cert-manager.io/cluster-issuer: letsencrypt-prod` + `tls:` block |

**For self-service user registration** (teammates sign up on their own):

1. Add [NextAuth.js](https://next-auth.js.org/) with email magic-link or OAuth
   (GitHub, Google, or your Gitea instance as the provider).
2. Add a `users` table — SQLite is enough for a small team; Postgres if you have it
   on TrueNAS.
3. Protect all routes in `middleware.ts` — unauthenticated requests redirect to
   `/login`.
4. Each registered user sees the shared scrubbed data, or you add a per-user
   `sample.json` upload so everyone tracks their own burn.

---

### Alternative A — Vercel (edge-hosted, zero-ops)

```bash
npx vercel          # first deploy — guided setup, connects to git
npx vercel --prod   # promote to production
```

> **Do NOT deploy until `data/daily-burn.sample.json` contains only scrubbed rows.**
> Vercel bundles the file at build time — once deployed it is public.

Connect the Gitea repo via a webhook or mirror to GitHub and Vercel auto-deploys on
every push.

---

### Alternative B — systemd (bare-metal / VM, no cluster)

```ini
# /etc/systemd/system/token-burn.service
[Unit]
Description=Token Burn Dashboard
After=network.target

[Service]
Type=simple
WorkingDirectory=/opt/token-burn-dashboard
ExecStart=/usr/bin/node .next/standalone/server.js
Restart=on-failure
Environment=NODE_ENV=production PORT=3000

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl enable --now token-burn
```

---

## Reference

The original skill spec that this project was built from lives in `skill/` — `SKILL.md`
plus `references/` (data contract, dashboard spec, privacy rules, source notes).
