# RecallFlow

**RecallFlow** is a Carousel-style classroom retrieval practice web application built with **Node.js 22**, native **SQLite (`node:sqlite`)**, and a bespoke **Sapphire Indigo & Terracotta Coral** interface.

---

## Key Features

- **Teacher Dashboard**: Live classroom overview with pending moderation counts, flagged self-marks, class recall trends, and quick-launch controls.
- **Whiteboard Mode**: Full-screen classroom Do-Now projector with countdown timer, adjustable text scale (`A-`/`A+`), Sapphire Dark & Warm Light themes, individual/all answer reveal, topic filtering, keyboard shortcuts, and a built-in **Cold-Call Student Picker**.
- **Question Banks + CSV / Excel Upload**: Create topic-organised question banks or drag-and-drop `.xlsx`, `.xls`, and `.csv` spreadsheets with automatic column detection, live row preview, downloadable templates, and CSV export.
- **Study Packs**: Share zero-login revision packs (e.g. `BIO-101`) with a Knowledge Organiser (including Cover-Answers self-test mode) and interactive **3D Flashcards**.
- **3D Flashcards**: Flip cards with keyboard shortcuts (`Space` to flip, `1`/`2`/`3` confidence ratings) and a Leitner-style automatic retry loop for missed cards.
- **Quiz + Self-Marking**: Generate shareable quiz codes (e.g. `RF-1042`) with optional Flashcard warm-up, auto-saved drafts, and side-by-side Student Self-Marking with smart similarity guidance.
- **Marking Moderation**: Rapid Question-by-Question, Auto-Flagged Discrepancies, and Student-by-Student moderation views with one-click overrides, teacher comments, and bulk approval.
- **Whole Class Feedback (WCF)**: Topic mastery breakdown, hardest-first Question & Misconception analysis, RAG student tiers, missing-submission tracking, editable WCF notes, CSV export, print stylesheet, and an **Anonymised Classroom Presentation Slide** mode.

---

## Quick Start (Local)

Requires **Node.js 22+**.

```bash
npm install
npm start
```

Open `http://localhost:3000`.

### Pre-Seeded Demo Classroom

On a fresh database, RecallFlow automatically seeds a demo classroom so you can explore every workflow immediately:

- **Demo Teacher Login**: `ms.clarke@recallflow.edu` / `recallflow123` (or click **Launch Demo Classroom**)
- **Sample Student Quiz Codes**: `RF-1042` (GCSE Biology with pre-seeded submissions for Moderation & WCF), `RF-2088` (GCSE History)
- **Sample Study Pack Codes**: `BIO-101`, `HIS-204`

### Run Automated Tests

```bash
npm test
```

---

## CSV / Excel Upload Format

Upload any `.xlsx`, `.xls`, or `.csv` file containing columns such as:

| Topic | Question | Answer | Hint *(optional)* |
| --- | --- | --- | --- |
| Cell Structure | What is the function of ribosomes? | Site of protein synthesis | Makes polypeptides |
| Transport in Cells | Define diffusion. | Net movement of particles from higher to lower concentration | Passive process |

Download ready-made templates directly inside **Question Banks → Upload CSV / Excel**.

---

## Deployment

### Deploy to Render

This repository includes a ready-to-use [`render.yaml`](render.yaml) Blueprint with Node 22, `/api/health` health checks, auto-generated `SESSION_SECRET`, and a persistent disk mounted at `/var/data` for SQLite (`DATABASE_PATH=/var/data/recallflow.db`).

1. In Render, click **New → Blueprint** and connect this repository.
2. Render automatically provisions the web service and persistent SQLite disk.

### Deploy to Railway

This repository includes [`railway.json`](railway.json), [`railway.toml`](railway.toml), and a production [`Dockerfile`](Dockerfile) based on `node:22-slim`.

1. In Railway, create a new project from this GitHub repository.
2. Attach a persistent **Volume** mounted at `/data`.
3. Set environment variables:
   - `DATABASE_PATH=/data/recallflow.db`
   - `NODE_ENV=production`
   - `SESSION_SECRET=<random-secret>`

---

## Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3000` | HTTP server port |
| `DATABASE_PATH` | `./data/recallflow.db` | Path to SQLite database file |
| `NODE_ENV` | `development` | Set to `production` in cloud deployments |
| `SKIP_SEED` | `false` | Set to `true` to start with an empty database |
