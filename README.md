# Chameleon — Adaptive CV Tailor

Chameleon is a privacy-first, client-side web app powered by the **Gemini Interactions API** (`@google/genai`) with **live Google Search grounding** that adapts your CV to any job offer without inventing a single word.

## What Chameleon Does
1. **Researches Reddit & Online Hiring Consensus Live**: Uses Gemini's Google Search tool to study `r/resumes`, role-specific subreddits, and recruiter guides for your exact target job offer, showing clickable citations.
2. **Honest Fit Audit (Leave It If It's Perfect)**: Reads your PDF, DOCX, or pasted CV natively. If your CV is already a 90%+ match, Chameleon advises you to **leave it as-is** instead of over-editing.
3. **Interactive Achievement Check**: When gaps exist, Chameleon asks whether you have real achievements, projects, or proof to support them:
   - **Yes**: Upload certificates, project PDFs, screenshots, or type your achievements so Chameleon weaves verified proof directly into your CV.
   - **No**: Engages **Honesty Lock** — zero fabrication; instead sharpens action verbs, mirrors ATS terminology, and brings your best matching existing skills to the top so they shine.
4. **ATS-Ready Export Studio**: Switch between 3 ATS-safe templates (`Classic ATS`, `Modern Editorial`, `Compact Tech`), edit inline, inspect every Before → After diff, and export cleanly to **PDF (Print)**, **Word (`.docx`)**, or **Markdown (`.md`)**.

## Security & Your Gemini API Key
- Chameleon runs **100% in your browser**. Your Gemini API key is stored only in your browser's `localStorage` and is **never** committed to GitHub or sent to any intermediate server.
- Create your key at [Google AI Studio](https://aistudio.google.com/apikey). `gemini-helium` works on the Free Tier with Google Search grounding, and **Google AI Pro Student subscribers** can also claim monthly developer credits in AI Studio for `gemini-4-neon` and `gemini-4-carbon`.

## Local Development
```bash
npm install
npm run dev
```
