# TNB GenAI Persona Evaluator

## Persona profiles

All editable audience profiles live in `src/personas/` as JSON files. The app reads every `*.json` file dynamically, so adding a profile makes it available to both the evaluator and Persona Studio without changing application code.

Use **Tune Personas → New Persona** to create a profile locally. Provide its name, master-survey code, role, work environment, core priorities, anti-patterns and at least two sample feedback examples; AI-generated suggestions are optional. Local save writes a new JSON file and makes it available to the evaluator immediately. On Vercel, export the JSON, add it to `src/personas/`, and commit/redeploy. The original four personas cannot be deleted; custom personas can be deleted while running locally.

Persona Studio can analyze de-identified `.xlsx`, `.xls`, `.csv`, `.docx`, `.pdf` and `.txt` calibration references, and extract persona policy rules from `.docx`, `.xlsx`, `.xls`, `.csv`, `.txt` and `.md` files (up to 4 MB). Review the generated rules, then save locally or export the persona JSON. Only filenames, dates, and extracted rules are stored; original files are not retained. Saved rules are included in both evaluation modes. On hosted deployments, persona mutations are read-only: export and commit JSON changes to GitHub, then redeploy.

## Configure Gemini

Create a Google AI Studio API key and set `GEMINI_API_KEY` in the Vercel project's **Settings → Environment Variables** for each environment. Redeploy after changing the server key. Never commit a real key. Users can also provide their own key in the app's API Key settings; it is stored only in their browser and sent to the server for Gemini requests.

Set a long, random `PERSONA_ADMIN_TOKEN` in Vercel before enabling Persona Studio document analysis or persona mutations. Enter it in the Studio when asked; it is sent in the `x-admin-token` header. Local development on `localhost` does not require this token unless one is configured. Do not upload employee/customer identifiers, `Sulit` / `Terhad` data, or sensitive operational details; the AI service receives uploaded document content for analysis.

Files under 4 MB are sent inline to the evaluator. Larger files first use the server-side `/api/upload` route (up to 50 MB), which uploads to Gemini and waits for the file to become active; the file is deleted after evaluation. If that route fails or the file exceeds 50 MB, the browser automatically tries Gemini's resumable upload. Vercel may reject server requests above its roughly 4.5 MB body limit before the route runs, so compress to under 4 MB on Vercel if the resumable fallback is unavailable, or run locally for server-side uploads up to 50 MB. Gemini's processing time and account limits still apply.

## Run locally

1. Install Node.js 20 or later.
2. Copy `.env.example` to `.env.local` and add a Google AI Studio key. Set an admin token if you want to require one locally.
3. Run `npm install`, then `npm run dev`. The parser dependencies are already declared; SheetJS is pinned to its patched official 0.20.3 tarball because the public npm registry's 0.18.5 release has known high-severity advisories. See the [official SheetJS Node installation notes](https://docs.sheetjs.com/docs/getting-started/installation/nodejs/).
4. Open `http://localhost:8080`. Use `npm run typecheck` and `npm run build` before submitting changes.

Finished-draft evaluations retain exact **0.1-step** persona scores. The initial result display can be set to **Exact (0.1)** or **Half-Step (0.5)**, and the Step 3 toggle switches locally without another Gemini request. Pre-design briefs are a separate, unscored response: they contain persona-specific advice and a format-matched poster layout, four-beat video storyboard, or WhatsApp/email message wireframe. Their editable draft copy can be sent to finished-draft evaluation when ready.

The evaluation route automatically retries temporary service-capacity and rate-limit errors, then tries a secondary fast multimodal model if the primary remains unavailable. If both are unavailable, the UI receives a short retry-later message rather than raw provider diagnostics.

## Evaluation history

Completed draft evaluations and pre-design briefs are saved in the current browser's IndexedDB database, `tnb_persona_sessions_db`. Sessions group related iterations into ordered rounds and retain the exact uploaded file Blob or entered text alongside persona selections, score display mode and full results. Uploaded files can be previewed and downloaded; pasted text and brief concepts are shown inline. The history sidebar can filter sessions containing evaluations or briefs, and brief-only sessions are marked with a Brief badge. Older stored brief rounds are normalized for the current unscored blueprint view when loaded. Session data remains local to the browser; clearing site data removes it.

## Tune personas in the browser

Select **Tune Personas** in the top navigation to edit a persona's category, priorities, anti-patterns, separate good/bad feedback examples, reference digests and update note. Persona lists and result cards sort naturally by survey code (for example, A9 before A10); category pills are generated from the active persona profiles.

- **Save Locally** writes the profile to `src/personas/` only when the app is running on localhost with `npm run dev`. The next evaluation reads the saved profile.
- **Export Updated JSON** downloads a ready-to-commit persona file. Use this on Vercel or another hosted/read-only deployment, replace the matching file in `src/personas/`, and commit it to GitHub so the deployment can pick up the update.
- Keep examples specific and based on real reviewer feedback. Do not include personal, Sulit or Terhad information in calibration examples.
