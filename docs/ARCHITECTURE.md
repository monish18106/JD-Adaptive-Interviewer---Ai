# System Architecture & Design

## High-Level Architecture

The **Campus Placement Interview Simulator** is a full-stack, AI-powered mock interview platform. It pairs a lightweight vanilla HTML/CSS/JavaScript single-page application (SPA) with a FastAPI backend that orchestrates:

1. **Cloud LLM Reasoning (Groq):** Job description skill extraction, non-coding question generation, interviewer turn transitions, rubric-based answer evaluation, and consolidated report summaries via the `groq` SDK and `langchain-groq` (`openai/gpt-oss-120b` by default).
2. **Stateful Interview Orchestration (LangGraph):** A `StateGraph` (`backend/app/services/interviewer_graph.py`) that enforces interview lifecycle invariants (`pending` → `in_progress` → `completed` / `closed`).
3. **Local Speech Pipeline:**
   - **Text-to-Speech (TTS):** Local Piper ONNX neural voice (`en_US-lessac-medium.onnx`) synthesizing WAV files served via FastAPI `StaticFiles`.
   - **Speech-to-Text (STT):** Local Moonshine Voice (`moonshine-medium-en`, `ModelArch.MEDIUM_STREAMING`) streaming live transcriptions over a FastAPI WebSocket.
4. **Persistence (SQLite + SQLAlchemy):** Relational storage in `backend/campus_placement.db`.

```mermaid
flowchart TB
    subgraph Client["Frontend (Vanilla JS SPA - Port 5173)"]
        UI["HTML/CSS UI (index.html, style.css)"]
        AppJS["SPA Controller (app.js)"]
        WebAudio["Web Audio API (16kHz Float32 PCM)"]
    end

    subgraph Backend["Backend (FastAPI - Port 8000)"]
        Main["FastAPI App (main.py) + CORS + /audio StaticFiles"]
        AuthR["Auth Router (/auth)"]
        DashR["Dashboard Router (/dashboard)"]
        IntR["Interviews Router (/interviews)"]
        SpeechR["Speech Router (/speech)"]

        subgraph Services["Business & AI Services"]
            JDS["JD Service (jd_service.py)"]
            QS["Question Service (question_service.py)"]
            Graph["LangGraph StateGraph (interviewer_graph.py)"]
            EvalS["Evaluation Service (evaluation_service.py)"]
            RepS["Report Service (report_service.py)"]
            LLMS["LLM Service (llm_service.py)"]
        end

        subgraph Speech["Local Speech Engines"]
            Piper["Piper TTS (piper_service.py)"]
            Moon["Moonshine STT (moonshine_service.py)"]
        end
    end

    subgraph Storage["Local Storage & Models"]
        SQLite[("SQLite DB (campus_placement.db)")]
        AudioDir["WAV Audio Directory (/audio)"]
        Voices["Piper ONNX Voice (backend/ai/voices)"]
        MoonModel["Moonshine Weights (backend/ai/moonshine)"]
    end

    subgraph External["External AI Cloud"]
        Groq["Groq API (openai/gpt-oss-120b)"]
    end

    AppJS -->|"REST JSON + JWT Bearer"| Main
    WebAudio -->|"WS Binary Float32 (ws://.../speech/stream)"| SpeechR
    Main --> AuthR & DashR & IntR & SpeechR

    IntR --> JDS & QS & Graph & EvalS & RepS
    JDS & QS & EvalS & RepS --> LLMS
    LLMS & Graph -->|"HTTPS"| Groq
    Graph & EvalS & RepS & AuthR & DashR --> SQLite

    SpeechR --> Piper & Moon
    Piper --> Voices
    Piper --> AudioDir
    Moon --> MoonModel
    Main -->|"/audio/*.wav"| AudioDir
```

---

## Component Responsibilities

### Frontend (`frontend/`)
- `index.html`: Single-page layout containing Login, Registration, Dashboard Overview, Interview Setup/Session/Completion, Interview History, and Profile sections.
- `app.js`:
  - Manages JWT token persistence in `localStorage` (`access_token`) and attaches `Authorization: Bearer <token>` via `apiRequest()`.
  - Captures microphone audio via `navigator.mediaDevices.getUserMedia`, downsamples/processes at `16000 Hz` using `AudioContext` + `ScriptProcessorNode`, and streams `Float32Array` PCM frames over `WebSocket` to `/speech/stream`.
  - Renders live `partial` and `final` transcription events into an editable `<textarea>` (`#answerText`).
  - Plays Piper-generated `.wav` files in `#interviewerAudio` and displays saved reports in a dynamically created modal (`#reportModal`).
- `style.css`: Responsive layout, sidebar navigation, interview progress cards, and report modal styling.

### Backend (`backend/app/`)
- `config.py`: `pydantic-settings` `Settings` class loading environment variables from `backend/.env`.
- `database.py`: SQLAlchemy engine, `SessionLocal`, `get_db()` dependency, and `init_db()` startup initializer.
- `utils/security.py`: Argon2 password hashing (`pwdlib.PasswordHash.recommended()`) and HS256 JWT creation/decoding (`PyJWT`).
- **Routes (`app/routes/`):**
  - `auth.py`: Registration, login, OAuth2 token endpoint, and `get_current_user` dependency.
  - `dashboard.py`: Aggregated user statistics, active interviews list, and interview history with `display_status` (`completed`, `closed`, `closed_incomplete`).
  - `interviews.py`: JD processing, interview CRUD, LangGraph turn execution (`start`, `answer`, `close`), and report retrieval/retry.
  - `speech.py`: Piper TTS synthesis endpoint and Moonshine WebSocket streaming endpoint.
- **Services (`app/services/`):**
  - `jd_service.py`: Prompts Groq to extract structured skills (`programming_languages`, `frameworks_and_libraries`, `tools_and_technologies`, `databases`, `core_concepts`) with importance levels and evidence, plus responsibilities.
  - `question_service.py`: Prompts Groq for 5 verbal-only questions (`2 easy`, `2 medium`, `1 hard`), validates JSON structure, enforces 2–4 evaluation criteria, and rejects coding questions via `CODING_QUESTION_PATTERNS` regexes.
  - `interviewer_graph.py`: Single-node LangGraph `StateGraph` (`process_interview_turn`) managing state transitions, answer persistence, and LLM transition sentences (`ChatGroq`) with static fallbacks.
  - `evaluation_service.py`: Iterates over submitted answers, skips already-evaluated answers, calls `llm_service.evaluate_answer()`, and commits each `AnswerEvaluation` independently.
  - `report_service.py`: Aggregates saved `AnswerEvaluation` records, computes the arithmetic mean `overall_score`, calls `llm_service.generate_report_summary()`, and persists `Report`.

---

## Core Workflows

### 1. Authentication Flow

```mermaid
sequenceDiagram
    actor User
    participant UI as Frontend (app.js)
    participant Auth as /auth Router
    participant Sec as security.py
    participant DB as SQLite (users)

    User->>UI: Submit Login Form
    UI->>Auth: POST /auth/login {email, password}
    Auth->>DB: Query User by lower(email)
    Auth->>Sec: verify_password(plain, password_hash)
    Sec-->>Auth: True / False
    alt Valid Credentials
        Auth->>Sec: create_access_token(user_id)
        Auth-->>UI: 200 OK {access_token, token_type, user}
        UI->>UI: Save token to localStorage
        UI->>Auth: GET /auth/me (Bearer token)
        Auth-->>UI: 200 OK UserResponse
    else Invalid
        Auth-->>UI: 401 Unauthorized
    end
```

### 2. Interview Creation & LangGraph Execution Flow

```mermaid
sequenceDiagram
    actor User
    participant UI as Frontend (app.js)
    participant API as /interviews Router
    participant JD as jd_service & question_service
    participant Graph as LangGraph (interviewer_graph.py)
    participant Groq as Groq API
    participant DB as SQLite

    User->>UI: Enter Job Role + JD
    UI->>API: POST /interviews/process-jd
    API->>JD: process_job_description()
    JD->>Groq: Extract skills & responsibilities
    Groq-->>JD: Structured JSON
    API->>JD: generate_interview_questions()
    JD->>Groq: Generate 5 non-coding questions
    Groq-->>JD: 5 validated questions (2E/2M/1H)
    API->>DB: Commit Interview (status="pending") + 5 Questions
    API-->>UI: 200 OK {interview_id, questions}

    UI->>API: POST /interviews/{id}/start
    API->>Graph: run_interview_graph(action="start")
    Graph->>DB: Update status="in_progress"
    Graph->>Groq: generate_transition()
    Graph-->>UI: {current_question: Q1, interviewer_message}

    loop For each question 1..5
        User->>UI: Speak / edit answer & Submit
        UI->>API: POST /interviews/{id}/answer {question_id, answer_text}
        API->>Graph: run_interview_graph(action="submit")
        Graph->>DB: Insert Answer
        alt More questions remain
            Graph->>Groq: generate_transition()
            Graph-->>UI: {status: "in_progress", current_question: Q_next}
        else All 5 questions answered
            Graph->>DB: Update Interview status="completed"
            Graph-->>API: {status: "completed"}
            API->>DB: evaluate_interview_answers() + generate_interview_report()
            API-->>UI: {status: "completed", report_generation}
        end
    end
```

### 3. Real-Time Speech Pipeline (TTS & STT)

```mermaid
flowchart LR
    subgraph TTS["Interviewer Speech (Piper TTS)"]
        Q["Question + Transition Text"] -->|"POST /speech/generate"| PS["piper_service.py"]
        PS -->|"en_US-lessac-medium.onnx"| WAV["/audio/speech_<uuid>.wav"]
        WAV -->|"GET /audio/..."| Player["HTML5 <audio> Element"]
    end

    subgraph STT["Candidate Speech (Moonshine STT)"]
        Mic["Browser Mic (getUserMedia)"] -->|"AudioContext 16kHz"| PCM["Float32 PCM Chunks"]
        PCM -->|"WS /speech/stream"| MS["moonshine_service.py"]
        MS -->|"MEDIUM_STREAMING + VAD"| Events["JSON: partial / final"]
        Events -->|"WebSocket onmessage"| Box["Live Transcript + Editable Textarea"]
    end
```

---

## Interview Lifecycle State Machine

```mermaid
stateDiagram-v2
    [*] --> pending: POST /interviews/process-jd
    pending --> in_progress: POST /interviews/{id}/start
    pending --> closed: POST /interviews/{id}/close
    in_progress --> in_progress: POST /interviews/{id}/answer (questions remain)
    in_progress --> completed: POST /interviews/{id}/answer (all 5 answered)
    in_progress --> closed: POST /interviews/{id}/close
    completed --> [*]
    closed --> [*]
```

- **`completed`** interviews are immutable and trigger automatic full evaluation + report generation.
- **`closed`** interviews cannot be resumed; if at least 1 answer was submitted, a `partial` report is generated without penalizing unanswered questions as zero.

---

## Deployment & Environment Notes

- **CORS:** Configured in `backend/app/main.py` for `allow_origins=["http://localhost:5173"]`. The frontend must be accessed via `http://localhost:5173` (not `127.0.0.1:5173` or `file://`) unless `allow_origins` is updated.
- **No Production Server Config:** There are currently no `Dockerfile`, `docker-compose.yml`, or CI/CD workflow files in the repository.
- **Legacy/Unused Artifacts:** `backend/data/*.csv` (ESCO taxonomy datasets), `RapidFuzz` in `requirements.txt`, and `*_backup*.py` files in `backend/app/routes/` and `backend/app/services/` are not used by the active application.
