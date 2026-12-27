# Chameleon

> **Try it live:** [chameleon-jobs.vercel.app](https://chameleon-jobs.vercel.app)

**Chameleon** is an AI-powered web application that researches live hiring expectations across the web for any job offer, rates how well your CV fits out of 100, and tailors your CV while preserving your exact original template — with zero data stored.

---

## Key Features

- **Live Web Hiring Research** — Researches real-time hiring insights, recruiter expectations, and community resume consensus for your target role with clickable web sources.
- **100-Point Fit Rating** — Evaluates your CV out of 100 across four pillars (*Skills Match*, *Experience Relevance*, *ATS & Impact*, and *Role Benchmark*), advising you to leave your CV untouched when it is already a strong match.
- **Original Template Preservation** — Edits only the information inside your CV without replacing your layout:
  - `.docx` — In-place OpenXML patching preserving fonts, tables, columns, colors, and margins
  - `.tex` — Preserves LaTeX preambles, packages, and macros
  - `.pdf` — Visually analyzes and replicates your layout, colors, and section order
  - `.txt` / `.md` — Keeps your original headings and structure intact
- **Flexible Gap Tailoring** — Lets you upload supporting achievements or proof files, optimize through writing & skill highlighting, or apply light, reviewable additions.
- **Stateless & Private** — No accounts, no history, and no CV storage. Includes Before → After diffs, inline editing, and one-click `.docx`, `.pdf`, `.tex`, and text exports.

## Tech Stack

- **Frontend:** React, TypeScript, Vite, Tailwind CSS
- **Backend:** Vercel Serverless Functions (`/api/gemini`)
- **AI Engine:** Google Gemini Interactions API (`@google/genai`) with Google Search grounding & multimodal PDF understanding
- **Document Engine:** `JSZip`, `mammoth`, `docx`

---

Created by **[Farouk Aziz](https://github.com/FaroukAziz2020)** · Try the live app at **[chameleon-jobs.vercel.app](https://chameleon-jobs.vercel.app)**
