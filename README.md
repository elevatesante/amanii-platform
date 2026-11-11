# Amanii — sexual & reproductive health support for young people, on WhatsApp

Amanii is a digital health platform built in Côte d'Ivoire. Young people write to Amanii on WhatsApp. An AI assistant answers their first questions without judgement, and connects them to a state-certified midwife who calls them back. The midwife can refer them to a youth-friendly health centre if needed.

This repository contains the complete platform:

| Part | Folder | What it does |
|---|---|---|
| **WhatsApp AI assistant** | `api/whatsapp/`, `api/_lib/systemPrompt.ts` | Claude-powered chatbot (via Twilio WhatsApp). It welcomes the young person, answers SRH questions, proposes a consultation, sends a mobile-money (Wave) payment link, and creates the request for the team. Also includes a menstrual-cycle companion and post-consultation follow-up messages. |
| **Amanii Pro: midwives' app** | `src/features/sf/` | Mobile PWA. Midwives receive requests (push notifications), accept them, call the patient, fill a structured 3-step consultation report (patient, reason/symptoms/conclusion/follow-up, referral), and refer patients to one of 3,500+ listed health facilities, including the national SSSU-SAJ youth centres. |
| **Coordination & admin** | `src/features/coordination/`, `src/features/admin/` | Request queue and dispatch to available midwives, follow-ups, payments, quality feedback, statistics, health-centre directory. |
| **Database** | `supabase/migrations/` | PostgreSQL (Supabase) schema, row-level security policies and server-side functions. Sensitive patient data (phone numbers) is only reachable through restricted functions. |

## Patient journey

1. A young person writes to Amanii on WhatsApp. The conversation is anonymous.
2. The AI assistant asks a few questions to understand the need and proposes a consultation with a midwife.
3. After mobile-money payment, the request reaches the coordination team, who assign it to an available midwife.
4. The midwife accepts it in Amanii Pro and calls the patient back.
5. She records the key information (age, city, reason, symptoms, conclusion, follow-up need) and can refer the patient to a health facility.
6. The patient receives the referral and follow-up messages on WhatsApp.

## Tech stack

- Front end: React + TypeScript + Vite + Tailwind, installable PWA, works offline (reports are queued offline)
- Back end: Supabase (PostgreSQL, Auth, Realtime), self-hosted
- Serverless API: Vercel functions (`api/`)
- AI: Anthropic Claude API
- Messaging: Twilio WhatsApp Business API
- Payments: Wave (mobile money), MoMo for Cameroon

## Running locally

```bash
npm install
cp .env.example .env.local   # fill in your own Supabase / Twilio / Anthropic / Wave keys
npm run dev
```

Apply the SQL files in `supabase/migrations/` in order to a Supabase/PostgreSQL instance. Run the tests with `npx vitest`.

## Privacy

No patient data is included in this repository. All secrets are read from environment variables. Example names and numbers in the tests are fictitious.

## License

MIT, see [LICENSE](LICENSE).

---

**Amanii**: https://amanii.chat
