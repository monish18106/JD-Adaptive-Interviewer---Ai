# AI-Powered Campus Placement Interview Simulator
### JD-Adaptive Voice Interviewer | Master Project Documentation

An AI-powered campus placement preparation platform that converts a target job description into a structured, non-coding mock interview. Candidates can answer by voice or text, receive rubric-based evaluation, and review a consolidated performance report.

> **Documentation note:** This master README consolidates the project overview, architecture, API reference, and database documentation. It distinguishes the currently documented implementation from the proposed speech-model direction so that planned components are not mistaken for working code.

---

## 1. Project Overview

The system provides a complete interview-preparation workflow:

1. Candidate registers and signs in.
2. Candidate enters a target job role and job description (JD).
3. The AI extracts relevant skills, technologies, concepts, and responsibilities.
4. The system generates exactly five verbal, non-coding interview questions: **2 easy, 2 medium, and 1 hard**.
5. A stateful interview engine presents questions and manages interview progress.
6. The candidate answers through a microphone or editable text transcript.
7. Submitted answers are evaluated against a five-dimension rubric.
8. A complete or partial report summarizes the candidate's performance.

### Core capabilities

- JWT-based registration, login, and profile access.
- JD analysis with evidence-backed skill extraction and importance levels.
- Verbal question generation with coding-question rejection checks.
- Stateful interview orchestration using LangGraph.
- Local speech synthesis and streaming speech recognition.
- Per-answer scoring and consolidated feedback.
- Dashboard, interview history, resume/close controls, and report retry.

### Implementation status

| Capability | Documented status |
|---|---|
| Authentication and candidate profile | Implemented |
| JD analysis and question generation | Implemented |
| Interview lifecycle and turn management | Implemented |
| Answer evaluation and consolidated reports | Implemented |
| Dashboard and interview history | Implemented |
| Piper TTS and Moonshine streaming STT | Documented as implemented in the current code |
| Parakeet STT and MeloTTS | Proposed/selected direction; integration is not established by the supplied code documentation |
| Candidate audio-file persistence | Not implemented; `answers.audio_path` remains unused |
| Persistence of extracted JD analysis | Not implemented; interview retrieval returns `extracted_data: null` |
| Automated test suite and database migrations | Not configured |

---

## 2. Technology Stack

| Layer | Technology | Responsibility |
|---|---|---|
| Frontend | HTML5, CSS3, Vanilla JavaScript | Single-page application and interview UI |
| Browser audio | Web Audio API, WebSocket | Microphone capture and audio streaming |
| Backend | FastAPI, Uvicorn, Pydantic | REST API and WebSocket server |
| AI orchestration | LangGraph, LangChain-Groq | Interview state and LLM workflow |
| Cloud LLM | Groq API, `openai/gpt-oss-120b` by default | JD analysis, questions, transitions, evaluation, reports |
| Database | SQLite, SQLAlchemy 2.x | Persistent application data |
| Authentication | PyJWT (HS256), pwdlib (Argon2) | JWT access tokens and password hashing |
| Current documented TTS | Piper TTS, ONNX voice `en_US-lessac-medium` | Local WAV synthesis |
| Current documented STT | Moonshine Voice, `moonshine-medium-en` | Local streaming transcription |
| Proposed speech direction | NVIDIA Parakeet TDT 0.6B v2 + MeloTTS | Candidate STT and interviewer TTS; requires implementation and validation |

**Speech-stack distinction:** The supplied implementation documentation identifies Piper and Moonshine as the active engines. Parakeet TDT 0.6B v2 and MeloTTS are recorded here as the intended model direction from the project discussion, not as already integrated modules. Update the implementation status after the new models have been installed, wired into the API, and tested end-to-end.

---

## 3. System Architecture

```mermaid
flowchart TB
    Candidate["Candidate"]
    subgraph Frontend["Frontend SPA — localhost:5173"]
        UI["HTML / CSS Interface"]
        JS["Vanilla JavaScript Controller"]
        Audio["Web Audio API — microphone capture"]
    end

    subgraph Backend["FastAPI Backend — 127.0.0.1:8000"]
        API["REST API + WebSocket"]
        Auth["Authentication Router"]
        Dash["Dashboard Router"]
        Interview["Interview Router"]
        Speech["Speech Router"]
        Graph["LangGraph Interview State"]
        JD["JD Analysis Service"]
        Questions["Question Generation Service"]
        Evaluation["Answer Evaluation Service"]
        Reports["Report Service"]
    end

    LLM["Groq LLM API"]
    STT["Local STT Engine"]
    TTS["Local TTS Engine"]
    DB[("SQLite Database")]
    WAV["Generated WAV Files"]

    Candidate --> UI
    UI --> JS
    JS <-->|"REST + JWT"| API
    Audio <-->|"WebSocket audio / transcript events"| Speech
    API --> Auth
    API --> Dash
    API --> Interview
    API --> Speech
    Interview --> Graph
    Interview --> JD
    Interview --> Questions
    Interview --> Evaluation
    Interview --> Reports
    JD --> LLM
    Questions --> LLM
    Graph --> LLM
    Evaluation --> LLM
    Reports --> LLM
    Speech --> STT
    Speech --> TTS
    TTS --> WAV
    Auth --> DB
    Dash --> DB
    Interview --> DB
    Reports --> DB
```

### Component responsibilities

**Frontend — `frontend/`**
- `index.html`: Login, registration, dashboard, interview setup/session, history, and profile sections.
- `app.js`: API requests, JWT handling, interview state, microphone capture, WebSocket streaming, transcript updates, audio playback, and report display.
- `style.css`: Responsive application layout and visual styling.
- The microphone workflow captures mono audio and streams PCM frames to the backend. Live partial/final transcription is placed in an editable answer field.

**Backend — `backend/app/`**
- `main.py`: FastAPI entry point, CORS configuration, router registration, and static audio serving.
- `config.py`: Environment-based settings.
- `database.py`: SQLAlchemy engine, sessions, and startup table creation.
- `models/`: ORM entities.
- `schemas/`: Pydantic request and response models.
- `routes/`: Authentication, dashboard, interviews, and speech endpoints.
- `services/`: JD analysis, question generation, interview orchestration, evaluation, reports, and LLM integration.
- `speech/`: Local TTS and STT service adapters.
- `utils/security.py`: Password hashing and JWT utilities.

---

## 4. Main Application Workflow

### 4.1 Job-description processing

The candidate submits a role and JD. The JD service extracts:

- Programming languages
- Frameworks and libraries
- Tools and technologies
- Databases
- Core concepts
- Responsibilities

Extracted skills and concepts are assigned `high`, `medium`, or `low` importance and include supporting JD evidence. The question service then generates five verbal-friendly questions with 2–4 evaluation criteria per question. Coding or syntax-exercise questions are rejected through validation patterns.

### 4.2 Interview execution

LangGraph manages the interview lifecycle and turn transitions:

```mermaid
stateDiagram-v2
    [*] --> pending: Process JD
    pending --> in_progress: Start interview
    pending --> closed: Close interview
    in_progress --> in_progress: Submit answer; more questions remain
    in_progress --> completed: Submit fifth answer
    in_progress --> closed: Close interview
    completed --> [*]
    closed --> [*]
```

- `pending`: Questions have been generated; the interview has not started.
- `in_progress`: Candidate can answer the next unanswered question.
- `completed`: All five questions have been answered. The interview is immutable and a complete report is generated.
- `closed`: Candidate ended the interview early. Submitted answers are retained; a partial report is generated when at least one answer exists.
- Closed and completed interviews cannot be resumed.

### 4.3 Speech pipeline

**Candidate STT flow**

```mermaid
flowchart LR
    Mic["Browser microphone"] --> Capture["Audio capture / resampling"]
    Capture --> PCM["16 kHz mono Float32 PCM"]
    PCM --> WS["WebSocket /speech/stream"]
    WS --> STT["Local speech recognizer"]
    STT --> Events["partial / final events"]
    Events --> Transcript["Editable answer transcript"]
```

**Interviewer TTS flow**

```mermaid
flowchart LR
    Text["Interviewer message or question"] --> API["POST /speech/generate"]
    API --> TTS["Local TTS engine"]
    TTS --> WAV["Generated WAV file"]
    WAV --> Serve["GET /audio/{filename}"]
    Serve --> Player["Browser audio player"]
```

The current API documentation specifies Moonshine streaming input as little-endian `float32`, mono, 16,000 Hz PCM, with values in the `[-1.0, 1.0]` range. It specifies Piper-generated WAV output. If Parakeet and MeloTTS replace these engines, preserve the external API contract where practical and document any changed audio requirements.

### 4.4 Evaluation and reporting

Each non-empty submitted answer is evaluated on a 0–100 scale across five dimensions:

1. Technical accuracy
2. Conceptual understanding
3. Completeness
4. Relevance
5. Communication

The report service aggregates saved answer evaluations and calculates the overall score as the arithmetic mean of evaluated answer scores. It produces feedback, strengths, weaknesses, and actionable suggestions. A partial report is based on submitted answers; unanswered questions are not treated as zero-score answers.

---

## 5. Repository Structure

```text
JD-Adaptive-Interviewer---Ai/
├── .env.example
├── .gitignore
├── README.md                 # This consolidated master document
├── audio/                    # Runtime-generated WAV files
├── frontend/
│   ├── index.html
│   ├── app.js
│   └── style.css
└── backend/
    ├── requirements.txt
    ├── campus_placement.db
    ├── check_db.py
    ├── test_moonshine_local.py
    ├── test_moonshine_audio.py
    ├── ai/
    │   ├── voices/
    │   └── moonshine/
    └── app/
        ├── main.py
        ├── config.py
        ├── database.py
        ├── models/
        ├── schemas/
        ├── routes/
        ├── services/
        ├── speech/
        └── utils/
```

The supplied project documentation also identifies legacy ESCO CSV files, `RapidFuzz`, and backup Python files as unused by the active application.

---

## 6. Setup and Installation

### Prerequisites

- Python 3.10.x (the supplied README records verification with Python 3.10.11).
- A Groq API key.
- The local speech-model files required by the speech engine currently configured in the code.
- A modern Chromium, Firefox, or Edge browser with microphone permissions.

### 6.1 Create the Python environment

**Windows PowerShell**

```powershell
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
pip install langchain-groq langgraph moonshine-voice piper-tts
```

**Linux / macOS**

```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
pip install langchain-groq langgraph moonshine-voice piper-tts
```

> The supplied `requirements.txt` is documented as missing `langchain-groq`, `langgraph`, `moonshine-voice`, and `piper-tts`. The commands above install those packages separately for the currently documented Piper/Moonshine implementation. Revise dependencies when migrating to another speech stack.

### 6.2 Configure environment variables

Copy `.env.example` from the repository root to `backend/.env`.

**Windows PowerShell**

```powershell
Copy-Item ..\.env.example .\.env
```

**Linux / macOS**

```bash
cp ../.env.example ./.env
```

Set a strong `SECRET_KEY` and a valid `GROQ_API_KEY`. Generate a secret with:

```bash
python -c "import secrets; print(secrets.token_hex(32))"
```

### 6.3 Required local model files

For the current documented implementation:

```text
backend/
└── ai/
    ├── voices/
    │   ├── en_US-lessac-medium.onnx
    │   └── en_US-lessac-medium.onnx.json
    └── moonshine/
        └── moonshine-medium-en/
            ├── model/runtime files
            └── tokenizer.bin
```

The model files are expected to be present locally and are git-ignored. For a Parakeet + MeloTTS migration, use the model files and runtime dependencies required by their respective packages and update the service adapters and setup instructions; the exact paths are not specified in the supplied implementation documents.

### 6.4 Start the application

Use two terminals.

**Terminal 1 — Backend**

```bash
cd backend
# Activate the virtual environment first
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

**Terminal 2 — Frontend**

```bash
cd frontend
python -m http.server 5173
```

Open:

```text
http://localhost:5173
```

Use `localhost`, not `127.0.0.1`, for the frontend because the documented CORS configuration allows `http://localhost:5173`.

The backend initializes the SQLite tables on startup and ensures the audio directory exists.

---

## 7. Environment Variables

Defined through `backend/app/config.py`:

| Variable | Purpose | Default / requirement |
|---|---|---|
| `APP_NAME` | Application name | `Campus Placement Simulator` |
| `DATABASE_URL` | SQLAlchemy database URI | `sqlite:///./campus_placement.db` |
| `SECRET_KEY` | HS256 JWT signing secret | Required; use a strong random value |
| `ALGORITHM` | JWT algorithm | `HS256` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Token lifetime | `60` |
| `GROQ_API_KEY` | Groq API authentication | Required |
| `GROQ_MODEL` | Groq model identifier | `openai/gpt-oss-120b` |

Do not commit `.env`, API keys, JWT secrets, or private model credentials to source control.

---

## 8. API Reference

**Backend base URL:** `http://127.0.0.1:8000`  
**Swagger UI:** `http://127.0.0.1:8000/docs`  
**OpenAPI JSON:** `http://127.0.0.1:8000/openapi.json`

Protected endpoints use:

```http
Authorization: Bearer <access_token>
```

### 8.1 System

| Method | Endpoint | Authentication | Purpose |
|---|---|---|---|
| GET | `/` | None | API status |
| GET | `/health` | None | Health check |

### 8.2 Authentication

| Method | Endpoint | Authentication | Purpose |
|---|---|---|---|
| POST | `/auth/register` | None | Register a candidate |
| POST | `/auth/login` | None | JSON login and JWT issuance |
| POST | `/auth/token` | None | OAuth2 form login for Swagger |
| GET | `/auth/me` | Bearer JWT | Current candidate profile |

Registration fields include `name`, `email`, and `password`. The documented validation limits are name 2–100 characters and password 8–72 characters (maximum 72 UTF-8 bytes). Email is stored lowercased.

### 8.3 Dashboard

All dashboard endpoints require Bearer authentication.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/dashboard/stats` | Interview counts and average score |
| GET | `/dashboard/active-interviews` | Pending and in-progress interviews |
| GET | `/dashboard/interview-history` | Completed and closed interviews |

### 8.4 Interviews

All interview endpoints require Bearer authentication and scope interview resources to the authenticated user.

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/interviews/process-jd` | Analyze JD, generate five questions, and create interview |
| GET | `/interviews/` | List the user's interviews |
| GET | `/interviews/{interview_id}` | Retrieve interview metadata and JD |
| GET | `/interviews/{interview_id}/questions` | Retrieve ordered questions |
| POST | `/interviews/{interview_id}/start` | Start or resume an in-progress interview |
| POST | `/interviews/{interview_id}/answer` | Submit the answer to the current question |
| POST | `/interviews/{interview_id}/close` | Close an active interview |
| GET | `/interviews/{interview_id}/report` | Retrieve the saved report |
| POST | `/interviews/{interview_id}/generate-report` | Retry or trigger report generation |

**JD processing request**

```json
{
  "job_role": "Python Backend Developer",
  "job_description": "Paste the job description here..."
}
```

Documented constraints: role 2–150 characters; JD 50–30,000 characters.

**Answer submission request**

```json
{
  "question_id": 16,
  "answer_text": "The candidate's spoken or typed answer..."
}
```

The answer must be 1–10,000 characters and its `question_id` must match the current unanswered question.

### 8.5 Speech

| Method | Endpoint | Authentication | Purpose |
|---|---|---|---|
| POST | `/speech/generate` | None in current implementation | Generate interviewer WAV audio |
| WebSocket | `/speech/stream` | None in current implementation | Stream microphone PCM for transcription |
| GET | `/audio/{filename}` | None in current implementation | Retrieve generated WAV audio |

`POST /speech/generate` accepts a text field (1–5,000 characters) and returns a generated filename and audio URL.

The WebSocket sends a `ready` event, accepts binary little-endian `float32` mono PCM frames at 16 kHz, and emits `partial`, `final`, or `error` JSON events.

> **Security:** The current documentation states that the speech generation and streaming endpoints do not enforce JWT authentication. Restrict these endpoints before exposing the application beyond a trusted local development environment.

---

## 9. Database Schema

The application uses SQLAlchemy 2.x with SQLite. Tables are created at startup through `Base.metadata.create_all(bind=engine)`. Alembic or another migration tool is not currently configured.

```mermaid
erDiagram
    USERS ||--o{ INTERVIEWS : owns
    INTERVIEWS ||--o{ QUESTIONS : contains
    INTERVIEWS ||--o| REPORTS : summarized_by
    QUESTIONS ||--o| ANSWERS : answered_by
    ANSWERS ||--o| ANSWER_EVALUATIONS : evaluated_by

    USERS {
        int user_id PK
        string name
        string email UK
        string password_hash
        datetime created_at
    }
    INTERVIEWS {
        int interview_id PK
        int user_id FK
        string job_role
        text job_description
        datetime interview_date
        string status
    }
    QUESTIONS {
        int question_id PK
        int interview_id FK
        int question_number
        text question_text
        string category
        string difficulty
        json evaluation_criteria
    }
    ANSWERS {
        int answer_id PK
        int question_id FK_UK
        text transcript
        string audio_path
        float answer_score
        datetime created_at
    }
    ANSWER_EVALUATIONS {
        int evaluation_id PK
        int answer_id FK_UK
        float score
        json rubric_scores
        text feedback
        json strengths
        json improvements
        datetime created_at
    }
    REPORTS {
        int report_id PK
        int interview_id FK_UK
        float overall_score
        text feedback
        json strengths
        json weaknesses
        json suggestions
        datetime created_at
    }
```

### Tables

| Table | Purpose | Key details |
|---|---|---|
| `users` | Candidate accounts | Unique lowercased email; Argon2 password hash |
| `interviews` | JD-based interview sessions | Belongs to a user; status tracks lifecycle |
| `questions` | Generated interview questions | Unique question number per interview; evaluation criteria stored as JSON |
| `answers` | Submitted candidate transcripts | One answer per question; `audio_path` is currently unused |
| `answer_evaluations` | Per-answer evaluation | One evaluation per answer; stores score, rubric scores, feedback, strengths, and improvements |
| `reports` | Consolidated interview report | One report per interview; stores overall score and summary feedback |

### Important constraints

- `questions` has a unique `(interview_id, question_number)` constraint.
- `answers.question_id` is unique, enforcing at most one stored answer per question.
- `answer_evaluations.answer_id` is unique.
- `reports.interview_id` is unique.
- User-to-interview and interview-to-question relationships use cascading ORM relationships as documented in the data model.

---

## 10. Candidate User Guide

1. Open `http://localhost:5173` and register.
2. Log in with the registered email and password.
3. Review dashboard statistics, active interviews, and interview history.
4. Open **Start Interview**, enter the target role, and paste the JD.
5. Select **Generate Interview** and allow the AI to prepare the five questions.
6. Start the interview. Listen to the interviewer prompt or replay it using the audio control.
7. Select **Start Microphone** and grant browser microphone permission.
8. Review and edit the live transcript in the answer box, then submit it.
9. Continue until all five questions are answered, or close the interview early.
10. Open Interview History to view the complete or partial report. Use **Generate report** to retry if report generation previously failed.

Typed or edited transcripts can be submitted; the saved answer is the text submitted to the interview API.

---

## 11. Verification and Troubleshooting

### Manual verification scripts

The supplied repository does not currently include an automated pytest or linter suite. Available manual scripts include:

```bash
cd backend
python check_db.py
```

Test local Moonshine microphone recognition:

```bash
cd backend
python test_moonshine_local.py
```

Test Moonshine with a WAV file after setting `AUDIO_PATH` in `test_moonshine_audio.py`:

```bash
cd backend
python test_moonshine_audio.py
```

### Common issues

| Symptom | Likely cause | Action |
|---|---|---|
| `ModuleNotFoundError` for LangGraph, LangChain-Groq, Moonshine, or Piper | Required package missing | Install the missing packages in the active backend virtual environment |
| Browser CORS error | Frontend opened through `127.0.0.1:5173` or `file://` | Serve frontend and open `http://localhost:5173` |
| Missing `SECRET_KEY` or `GROQ_API_KEY` | Missing or incorrectly loaded `backend/.env` | Create the file and launch Uvicorn from `backend/` |
| TTS or STT model not found | Model files missing or path mismatch | Check the configured local model directory and filenames |
| Audio sample-rate error | Browser/OS audio device does not provide expected 16 kHz input | Check microphone permissions and audio-device settings; verify the resampling pipeline |
| JD/report request returns 502 | Groq key, model, network, or rate-limit issue | Verify Groq configuration and retry report generation where applicable |
| Microphone starts but transcript stays empty | Permission, WebSocket, audio framing, model loading, or VAD issue | Check browser permissions, backend logs, WebSocket events, 16 kHz mono PCM format, and the local STT test script |

---

## 12. Security, Reliability, and Known Limitations

The supplied documentation identifies the following issues:

1. **Unauthenticated speech endpoints:** `/speech/generate` and `/speech/stream` do not currently require JWT authentication.
2. **CORS restriction:** Only `http://localhost:5173` is configured. Other frontend origins will be blocked unless explicitly added.
3. **JWT storage:** The frontend stores access tokens in `localStorage`. This is exposed to JavaScript and increases the impact of an XSS vulnerability.
4. **Dependency drift:** The supplied `requirements.txt` omits several runtime packages. The README also records a version mismatch for the Groq SDK between the requirements file and local environment.
5. **Unbounded audio storage:** Generated WAV files are not automatically purged.
6. **No automated tests or migrations:** There is no configured pytest suite or Alembic migration history.
7. **JD analysis is not persisted:** The process-JD response contains extracted data, but `GET /interviews/{id}` returns `extracted_data: null`.
8. **Candidate audio is not persisted:** Live audio is transcribed in memory; `answers.audio_path` remains `NULL`.
9. **Speech-model migration is not documented as implemented:** Parakeet and MeloTTS require service integration, dependency/model setup, and end-to-end verification before they can be represented as active components.

### Recommended engineering priorities

- Add authentication and per-user authorization to speech endpoints; validate WebSocket connection ownership.
- Move toward secure, HttpOnly cookie-based token handling where appropriate and add robust XSS protections.
- Pin and consolidate runtime dependencies in a reproducible requirements or lock file.
- Add audio retention limits and cleanup jobs.
- Persist extracted JD analysis if it must be available after interview creation.
- Add automated tests for authentication, interview state transitions, speech protocol handling, evaluation, and report generation.
- Introduce Alembic migrations before schema changes become frequent.
- For the Parakeet + MeloTTS direction, benchmark latency, memory/VRAM use, transcription quality, synthesis quality, and concurrency on the target machine. Keep the selected models local if offline inference is a requirement, while noting that Groq-backed reasoning still requires network access and an API key.

---

## 13. Deployment Notes

The documented repository is a local-development application and does not include Docker, Docker Compose, or CI/CD configuration.

For a production deployment:

- Run Uvicorn without `--reload`.
- Serve the frontend through a production web server such as Nginx or Caddy.
- Configure explicit production CORS origins.
- Update frontend REST and WebSocket URLs.
- Use HTTPS and secure WebSocket transport (`wss://`).
- Protect API keys and signing secrets through deployment secrets management.
- Add authentication, rate limits, request-size limits, logging, monitoring, and retention controls.
- Configure database backups and a migration process.

---

## 14. Project Summary

The Campus Placement Interview Simulator combines JD-driven question generation, stateful interview orchestration, voice interaction, structured answer evaluation, and performance reporting in a lightweight full-stack application. Its current documented implementation uses FastAPI, LangGraph, Groq, SQLite, Piper TTS, and Moonshine STT. Parakeet TDT 0.6B v2 with MeloTTS is captured as the intended speech-model direction and should be marked as implemented only after integration and validation.

**Primary local URLs**
- Frontend: `http://localhost:5173`
- Backend: `http://127.0.0.1:8000`
- API documentation: `http://127.0.0.1:8000/docs`
