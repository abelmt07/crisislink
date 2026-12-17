# CrisisLink

A disaster-relief coordination platform. Requests for help are matched to available supplies by urgency and zone, and every change is recorded in an audit log. A local language model can also turn a free-text report into a request form, for a person to check before it is saved.

Built by Abel Tharakan as a portfolio project for SDG 11 (sustainable cities) and SDG 17 (partnerships). It began as a database lab project and was rebuilt end to end: the backend, the matching and lifecycle logic, the React frontend, the FastAPI layer, and the report reader and its evaluation.

**Live demo:** https://crisislink-five.vercel.app/ (read-only, sample data; the API may take about a minute to wake on the first visit)

The live copy is read-only, so saving records and reading reports are disabled there. The report reader runs locally, and the demo video shows it working.

![Command page, top](docs/screenshot-command-top.png)

![Command page, regional operations](docs/screenshot-command-bottom.png)

![Matches board, top](docs/screenshot-matches-top.png)

![Matches board, bottom](docs/screenshot-matches-bottom.png)

![Log page, field report intake](docs/screenshot-log.png)

![Records page](docs/screenshot-records.png)

## Headline result

The report reader was tested on 50 reports it had never seen, written from scenarios and labelled before the run. The reader was frozen before the test. Urgency is taken from explicit timing words in the report, not guessed by the model, which is the setting used for these results.

| Field | Accuracy |
|---|---|
| Resource type | 92% |
| Quantity | 96% |
| Urgency | 94% |
| Zone | 94% |
| All four correct | 78% |

No replies failed to parse. The full write-up, including the earlier held-out sets and the problems that were found, is in [`writeup/held-out-results.md`](writeup/held-out-results.md).

For comparison, when the model chose urgency itself on an earlier held-out set, urgency was 56% correct. That is why urgency now comes from timing words.

**Known weaknesses**

- Numbers describing people, such as "about ninety kids", are sometimes read as quantities. The labels treat them as headcounts.
- Some urgency phrases are missed by the rule, for example "getting worse" and "two days without water".
- Problem-only reports, which describe a shortage without asking for anything, are sometimes read as requests.

## Decisions

- **Two databases, on purpose.** Requests, supplies and matches live in MySQL, where allocation needs transactions, stored procedures and triggers. Field reports and the audit log live in MongoDB, because they are append-only and vary in shape.
- **Allocation is recorded, not just computed.** Every confirm, dispatch, delivery and rejection writes an audit event with the people, quantities and states involved. Rejected matches return their stock.
- **Urgency is never guessed.** If a report contains no timing words, the reader leaves urgency blank, and a person chooses it before saving. An earlier version defaulted to High, which quietly put invented priority into matching. I removed the default.
- **A quantity must be written in the report.** A number the model returns is kept only if it appears in the text, so an injected or invented value is dropped.
- **The zone must be named.** A zone is recorded only if the report names one that the database knows.
- **The reader is frozen before testing.** Rules and prompt were changed only on development data. The held-out sets were labelled before each run and were not used to tune anything.
- **One change came after the freeze.** When the model returns no resource category, a keyword fallback fills it in from the report text. It never overrides a category the model returned. It was added after the held-out results and is not measured by them.
- **Labels are written down.** Each held-out set has a notes file that records every judgement call, so disagreements can be checked.

## How it works

- **Matching:** each request is scored against available supplies. Zone match, urgency and quantity coverage set the score. Allocation runs most-urgent first and is recorded in MySQL.
- **Lifecycle:** a match moves from pending to confirmed, dispatched and completed, or is rejected. Each step writes an audit event to MongoDB.
- **Reader:** a local model (`qwen2.5:7b` through Ollama) proposes request fields from a pasted report. Its answers are checked against fixed lists, the quantity must appear in the text, and the zone must be one the database knows. Urgency comes only from explicit timing words in the report. Nothing is saved until a person checks it and presses save.

## Stack

- **Backend:** Python, FastAPI, pydantic
- **Databases:** MySQL 8 for requests, supplies and matches; MongoDB 6 for field reports and the audit log
- **Frontend:** React, Vite, TypeScript, Tailwind, TanStack Query, GSAP
- **Reader:** Ollama with `qwen2.5:7b`, or the Anthropic API as an option
- **Hosting:** Vercel (frontend), Railway (API and MySQL), MongoDB Atlas (audit log)
- **Admin tool:** Streamlit (`app.py`)

## Setup

You need Docker Desktop, Python 3.12 or later, Node.js LTS, and Ollama.

1. **Databases**

   ```powershell
   docker compose up -d
   ```

2. **Python environment**

   ```powershell
   python -m venv venv
   .\venv\Scripts\Activate.ps1
   python -m pip install -r requirements.txt
   python -m pip install -r requirements-api.txt
   ```

3. **Settings.** Create a `.env` file in the project root with your local values, following the variable names in `config.py`. Leave `INTAKE_PROVIDER=ollama` and `INTAKE_URGENCY_MODE=rule` for the results reported here.

4. **Reader model**

   ```powershell
   ollama pull qwen2.5:7b
   ```

5. **API**

   ```powershell
   uvicorn api.main:app --reload --port 8000
   ```

   Check `http://127.0.0.1:8000/api/health`. Both databases should show `"ok": true`.

6. **Frontend**

   ```powershell
   cd web
   npm install
   npm run dev
   ```

   Open `http://localhost:5173`.

## Reproducing the evaluation

From the project root, with the venv active and Ollama running:

```powershell
python eval/eval_intake.py                          # the original 50 reports
python eval/eval_intake.py eval/heldout_v6.jsonl    # a held-out set
python eval/check_heldout.py eval/heldout_v6.jsonl  # checks the labels first
```

Saved results are in `eval/results/`. Labelling rules are in `eval/LABELLING.md`, and the judgement calls for each set are in `eval/notes/`.

The development sets (`intake_messages.jsonl` and `dev_messages_30.jsonl`) were used to write the reader's rules, so their scores are not a fair test. The held-out sets are the ones to report. All of them are now public, so they can't be reused as a fresh test.

## Project layout

```
api/          FastAPI routes, services, and the report reader (intake.py)
web/          React frontend
eval/         evaluation scripts, labelled sets, notes and saved results
writeup/      results write-up
docs/         screenshots used in this README
docker/       database setup scripts
app.py        Streamlit admin tool
```

## Limitations

- The reader runs on a single laptop with an 8 GB GPU. The live copy does not run it.
- Labels were written by one person who also designed the rules, so the test reflects that reading of the guide.
- Half of the held-out set was generated by an AI assistant before it was checked by hand.
- The matching engine has no real distances or coordinates. Zones are labels.

## Licence

Portfolio project. All rights reserved unless a licence file is added.
