# Chameleon — Adaptive CV Tailor

Chameleon is a client-side web app powered by the **Gemini Interactions API** (`@google/genai`) with **live Google Search grounding** that rates your CV out of 100, preserves your **original CV template**, and edits only the content to fit any job offer.

## What Chameleon Does
1. **Researches Reddit & Online Hiring Consensus Live**: Uses Gemini's Google Search tool to study `r/resumes`, role-specific subreddits, and recruiter guides for your exact target job offer, showing clickable citations.
2. **Fit Rating Out of 100 (`XX / 100`)**: Scores your CV out of 100 overall plus 4 sub-ratings (`Skills Match`, `Experience Relevance`, `ATS & Impact`, `Reddit / Role Benchmark`). If your CV is already a 90+/100 great fit, Chameleon tells you to **leave it as-is**.
3. **Preserves Your Original CV Template**:
   - **`.docx` (Word)**: Patches `word/document.xml` in-place via JSZip — keeps 100% of your original Word fonts, tables, columns, margins, and colors untouched.
   - **`.tex` (LaTeX)**: Keeps your preamble, packages, and macros intact — edits only the text inside.
   - **`.pdf`**: Visually inspects your layout, colors, columns, header alignment, typography, and exact section order so only the info changes.
   - **Pasted text / `.txt` / `.md`**: Preserves your exact original headings, section order, and formatting.
4. **Flexible Gap-Closing Modes**:
   - **Add your real achievements** (type notes or upload proof PDFs/certs/screenshots)
   - **Writing & skill highlighting only** (strict factual reframing)
   - **Smart Plausible Additions** (light, hard-to-disprove soft/adjacent skills & framing without fabricating verifiable facts like employers, job dates, degrees, or credential IDs — every subtle addition is tagged clearly for your review).

## Security & Your Gemini API Key
- Runs **100% in your browser**. Your Gemini API key is stored only in `localStorage` and is never committed to GitHub.
- Get a key at [Google AI Studio](https://aistudio.google.com/apikey). `gemini-helium` works on the Free Tier with Google Search grounding, and **Google AI Pro Student subscribers** can claim monthly developer credits in AI Studio for `gemini-4-neon` and `gemini-4-carbon`.
