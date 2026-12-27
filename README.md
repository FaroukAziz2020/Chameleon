# Chameleon — Adaptive CV Tailor

Chameleon is a web app powered by the **Gemini Interactions API** (`@google/genai`) with **live Google Search grounding** that rates your CV out of 100, preserves your **original CV template**, and edits only the content to fit any job offer.

## Deploy for Free on Vercel (with Hidden Gemini API Key)
1. Push this repository to your GitHub (`Chameleon`).
2. Go to [vercel.com/new](https://vercel.com/new) (Hobby plan is free), import your `Chameleon` GitHub repo.
3. Under **Environment Variables**, add:
   - **Name:** `GEMINI_API_KEY`
   - **Value:** your key from [Google AI Studio](https://aistudio.google.com/apikey)
4. Click **Deploy** — Vercel hosts both the frontend and the serverless `/api/gemini` backend, keeping your key 100% hidden from the browser and out of GitHub.

## Local Development
Create a gitignored `api_key.txt` (containing just your Gemini API key) OR `.env.local` (`GEMINI_API_KEY=...`) in the project root, then run:
```bash
npm install
npm run dev
```
