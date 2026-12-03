# AerChain Procurement Copilot

Personal, non-commercial interview prototype. All procurement data must be fictional. Do not upload confidential supplier or customer information.

## Status

The application includes an RFx draft editor, five-format fictional document fixtures, AI extraction, evidence review, deterministic normalization, and a bounded natural-language analyst. Real provider and deployment tests remain necessary. Browser storage persists the demo workspace; Supabase stores the global AI request budget. Original uploaded files are session-only. This is not a production application.

## Cost policy

No paid plan, billing account, paid fallback, marketplace add-on, or paid API. Gemini API billing must remain disabled. AI calls require an atomic global reservation in Supabase. The prototype currently caps calls at 3 per UTC minute, 20 per UTC day and 500 total; provider-side quotas may be lower. All limits are app safety limits, not promises about the provider quota. Quota rejection pauses AI. Never use an unrestricted public database or expose service credentials.

## Configuration

Server environment only: GOOGLE_GENERATIVE_AI_API_KEY, SUPABASE_URL, SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY). Never prefix secrets with NEXT_PUBLIC_ or commit them. Apply database/schema.sql once to a new dedicated project. Do not apply it again to the existing provisioned project.

## Product principles

Genuine AI drafting, extraction and analysis. Deterministic unit, currency, discount, freight and award calculations; no invented prices, quote coverage or quality qualification. Surface missing evidence and unresolved costs. No automated contract award. Simulated email is the only vendor delivery plumbing planned for the demo.

Run core tests with node --test. No npm installation needed for the core modules.

## Drafting reliability revision
The draft action uses Gemini 3.5 Flash standard free-tier API, while extraction and analysis keep Gemini 3.5 Flash-Lite. No automatic fallback or retry. Every action still reserves one unit from the same database usage budget; provider availability remains independent of the application. AI draft responses may explicitly preserve an existing item list, edit it, or generate a new list. Original vendor results remain untouched on failed drafting; successful replacement is confirmed before clearing the current local workspace. Both models require billing disabled on the Google project.
