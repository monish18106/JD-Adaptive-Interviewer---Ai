# API Reference

**Base URL:** `http://127.0.0.1:8000`  
**Interactive Docs (Swagger UI):** `http://127.0.0.1:8000/docs`  
**OpenAPI Schema:** `http://127.0.0.1:8000/openapi.json`

## Authentication

Protected endpoints require a JWT Bearer token in the `Authorization` header:

```http
Authorization: Bearer <access_token>
```

Tokens are issued by `POST /auth/login` (JSON) or `POST /auth/token` (OAuth2 form data for Swagger UI) and expire after `ACCESS_TOKEN_EXPIRE_MINUTES` (default: `60` minutes).

---

## System & Health

### `GET /`
Root status check.
- **Auth:** None
- **Response (`200 OK`):**
```json
{
  "message": "Campus Placement Simulator API is running"
}
```

### `GET /health`
Health check endpoint.
- **Auth:** None
- **Response (`200 OK`):**
```json
{
  "status": "healthy"
}
```

---

## Authentication (`/auth`)

Defined in `backend/app/routes/auth.py`.

### `POST /auth/register`
Register a new candidate account.
- **Auth:** None
- **Request Body:**
```json
{
  "name": "Jane Doe",
  "email": "jane@example.com",
  "password": "securepassword123"
}
```
  - `name`: 2–100 chars
  - `email`: valid email address (stored lowercased)
  - `password`: 8–72 chars (max 72 UTF-8 bytes)
- **Response (`201 Created`):**
```json
{
  "user_id": 1,
  "name": "Jane Doe",
  "email": "jane@example.com"
}
```
- **Errors:** `409 Conflict` (`"Email already registered"`), `422 Unprocessable Entity` (validation error).

### `POST /auth/login`
Authenticate and receive a JWT access token.
- **Auth:** None
- **Request Body:**
```json
{
  "email": "jane@example.com",
  "password": "securepassword123"
}
```
- **Response (`200 OK`):**
```json
{
  "access_token": "<jwt-token>",
  "token_type": "bearer",
  "user": {
    "user_id": 1,
    "name": "Jane Doe",
    "email": "jane@example.com"
  }
}
```
- **Errors:** `401 Unauthorized` (`"Invalid email or password"`).

### `POST /auth/token`
OAuth2 password-flow endpoint for Swagger UI authorization (`username` = email, `password` = password).
- **Auth:** None (`application/x-www-form-urlencoded`)
- **Response (`200 OK`):**
```json
{
  "access_token": "<jwt-token>",
  "token_type": "bearer"
}
```

### `GET /auth/me`
Return the currently authenticated user's profile.
- **Auth:** Bearer Token
- **Response (`200 OK`):**
```json
{
  "user_id": 1,
  "name": "Jane Doe",
  "email": "jane@example.com"
}
```
- **Errors:** `401 Unauthorized`.

---

## Dashboard (`/dashboard`)

Defined in `backend/app/routes/dashboard.py`. All endpoints require Bearer authentication.

### `GET /dashboard/stats`
Retrieve interview counts and average score for the authenticated user.
- **Response (`200 OK`):**
```json
{
  "total_interviews": 3,
  "pending_interviews": 1,
  "in_progress_interviews": 0,
  "active_interviews": 1,
  "completed_interviews": 1,
  "closed_interviews": 1,
  "recent_history_count": 2,
  "average_score": 82.5
}
```

### `GET /dashboard/active-interviews`
List interviews with status `pending` or `in_progress`, ordered newest first.
- **Response (`200 OK`):**
```json
{
  "count": 1,
  "interviews": [
    {
      "interview_id": 3,
      "job_role": "Python Backend Developer",
      "status": "in_progress",
      "interview_date": "2026-04-01T10:15:00",
      "answered_count": 2,
      "total_questions": 5,
      "progress": 40
    }
  ]
}
```

### `GET /dashboard/interview-history`
List interviews with status `completed` or `closed`, ordered newest first.
- **Response (`200 OK`):**
```json
{
  "count": 1,
  "interviews": [
    {
      "interview_id": 2,
      "job_role": "Python Backend Developer",
      "status": "completed",
      "display_status": "completed",
      "interview_date": "2026-03-30T14:20:00",
      "answered_count": 5,
      "total_questions": 5,
      "progress": 100,
      "has_report": true,
      "overall_score": 84.0
    }
  ]
}
```

---

## Interviews (`/interviews`)

Defined in `backend/app/routes/interviews.py`. All endpoints require Bearer authentication and scope resources to `current_user.user_id`.

### `POST /interviews/process-jd`
Analyze a job description using Groq LLM, generate 5 non-coding interview questions (2 easy, 2 medium, 1 hard), and persist the interview with status `"pending"`.
- **Request Body:**
```json
{
  "job_role": "Python Backend Developer",
  "job_description": "Full job description text (50 to 30,000 characters)..."
}
```
- **Response (`200 OK`):**
```json
{
  "message": "Job description processed and interview questions generated successfully",
  "interview_id": 4,
  "job_role": "Python Backend Developer",
  "status": "pending",
  "extracted_data": {
    "job_role": "Python Backend Developer",
    "summary": "...",
    "programming_languages": [],
    "frameworks_and_libraries": [],
    "tools_and_technologies": [],
    "databases": [],
    "core_concepts": [],
    "responsibilities": []
  },
  "question_count": 5,
  "questions": [
    {
      "question_id": 16,
      "question_number": 1,
      "question_text": "...",
      "category": "Fundamentals",
      "difficulty": "easy",
      "evaluation_criteria": ["Criterion 1", "Criterion 2"]
    }
  ]
}
```
- **Errors:** `422 Unprocessable Entity` (validation), `502 Bad Gateway` (Groq JD analysis or question generation failure), `500 Internal Server Error` (DB failure).

### `GET /interviews/`
List all interviews owned by the current user, ordered newest first.

### `GET /interviews/{interview_id}`
Get metadata and full `job_description` for a specific interview. Note: `extracted_data` is returned as `null` because it is not persisted in the database.
- **Errors:** `404 Not Found`.

### `GET /interviews/{interview_id}/questions`
Get all ordered questions for an interview.
- **Errors:** `404 Not Found`.

### `POST /interviews/{interview_id}/start`
Start a `pending` interview or resume an `in_progress` interview via the LangGraph state machine (`interviewer_graph.py`). Transitions status to `in_progress` and returns the next unanswered question with an LLM-generated transition message.
- **Response (`200 OK`):**
```json
{
  "interview_id": 4,
  "status": "in_progress",
  "answered_count": 0,
  "total_questions": 5,
  "progress": 0.0,
  "interviewer_message": "Welcome! Let's start with your first question on Python fundamentals.",
  "current_question": {
    "question_id": 16,
    "question_number": 1,
    "question_text": "...",
    "category": "Fundamentals",
    "difficulty": "easy"
  }
}
```
- **Errors:** `404 Not Found`, `400 Bad Request` (e.g., interview is `closed` or has no questions).

### `POST /interviews/{interview_id}/answer`
Submit an answer for the current unanswered question. If all 5 questions are now answered, the interview transitions to `completed` and automatically runs `evaluate_interview_answers` + `generate_interview_report` (attached under `report_generation`).
- **Request Body:**
```json
{
  "question_id": 16,
  "answer_text": "Your spoken or typed answer transcript..."
}
```
  - `question_id`: `> 0`, must match the current unanswered question.
  - `answer_text`: 1–10,000 chars.
- **Errors:** `404 Not Found`, `400 Bad Request` (wrong `question_id`, empty answer, or closed/completed interview).

### `POST /interviews/{interview_id}/close`
Close a `pending` or `in_progress` interview early. Existing answers are preserved. If at least one answer was submitted, generates a `partial` evaluation report under `report_generation`.
- **Errors:** `404 Not Found`, `400 Bad Request` (already `completed`).

### `GET /interviews/{interview_id}/report`
Retrieve the saved evaluation report for an interview.
- **Response (`200 OK`):**
```json
{
  "report_id": 2,
  "interview_id": 4,
  "job_role": "Python Backend Developer",
  "interview_status": "completed",
  "report_type": "complete",
  "answered_count": 5,
  "total_questions": 5,
  "overall_score": 84.0,
  "feedback": "...",
  "strengths": ["..."],
  "weaknesses": ["..."],
  "suggestions": ["..."],
  "created_at": "2026-04-01T10:45:00"
}
```
- **Errors:** `404 Not Found` (interview or report not found).

### `POST /interviews/{interview_id}/generate-report`
Retry or trigger answer evaluation and report generation for a `completed` or `closed` interview that has at least one submitted answer.
- **Errors:** `404 Not Found`, `400 Bad Request` (interview not `completed`/`closed`, or 0 answers submitted), `502 Bad Gateway` (evaluation/report generation failed).

---

## Speech (`/speech` & `/audio`)

Defined in `backend/app/routes/speech.py` and mounted in `backend/app/main.py`.

> **Security Note:** Currently, `/speech/generate` and `/speech/stream` do not enforce JWT authentication.

### `POST /speech/generate`
Synthesize interviewer speech into a `.wav` file using Piper TTS (`en_US-lessac-medium.onnx`).
- **Request Body:**
```json
{
  "text": "Let's begin the interview. Can you explain..."
}
```
  - `text`: 1–5,000 chars.
- **Response (`200 OK`):**
```json
{
  "status": "success",
  "text": "Let's begin the interview. Can you explain...",
  "filename": "speech_<uuid>.wav",
  "audio_url": "/audio/speech_<uuid>.wav",
  "format": "wav"
}
```
- **Audio Retrieval:** `GET /audio/{filename}` serves the generated WAV file via FastAPI `StaticFiles`.

### `WS /speech/stream`
Real-time Speech-to-Text WebSocket backed by local Moonshine Voice (`moonshine-medium-en`, `ModelArch.MEDIUM_STREAMING`).
- **Server -> Client (`ready`):**
```json
{
  "type": "ready",
  "message": "Moonshine transcription is ready.",
  "sample_rate": 16000,
  "audio_format": "float32"
}
```
- **Client -> Server:** Binary WebSocket frames containing little-endian `float32` mono PCM samples at `16000` Hz (range `[-1.0, 1.0]`, byte length divisible by 4).
- **Server -> Client (`partial` / `final` / `error`):**
```json
{ "type": "partial", "text": "in-progress phrase..." }
{ "type": "final", "text": "Completed sentence." }
{ "type": "error", "message": "Invalid float32 audio packet." }
```
