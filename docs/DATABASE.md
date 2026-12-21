# Database Schema & Data Model

The **Campus Placement Interview Simulator** uses **SQLAlchemy 2.0** (`backend/app/database.py`) with **SQLite** (`backend/campus_placement.db` by default, configurable via `DATABASE_URL`). Tables are automatically created on application startup via `init_db()` (`Base.metadata.create_all(bind=engine)`).

> **Note:** No schema migration tool (such as Alembic) is currently configured.

---

## Entity-Relationship Diagram

```mermaid
erDiagram
    USERS ||--o{ INTERVIEWS : "owns"
    INTERVIEWS ||--o{ QUESTIONS : "contains"
    INTERVIEWS ||--o| REPORTS : "summarized by"
    QUESTIONS ||--o| ANSWERS : "answered by"
    ANSWERS ||--o| ANSWER_EVALUATIONS : "evaluated by"

    USERS {
        int user_id PK
        string name "NOT NULL, max 100"
        string email "UNIQUE, INDEX, NOT NULL, max 150"
        string password_hash "NOT NULL, max 255"
        datetime created_at "server_default=now()"
    }

    INTERVIEWS {
        int interview_id PK
        int user_id FK "NOT NULL -> users.user_id"
        string job_role "NULLABLE, max 150"
        text job_description "NOT NULL"
        datetime interview_date "server_default=now()"
        string status "NOT NULL, default='created' (pending|in_progress|completed|closed)"
    }

    QUESTIONS {
        int question_id PK
        int interview_id FK "NOT NULL -> interviews.interview_id"
        int question_number "NOT NULL, UQ(interview_id, question_number)"
        text question_text "NOT NULL"
        string category "NULLABLE, max 100"
        string difficulty "NULLABLE, max 50 (easy|medium|hard)"
        json evaluation_criteria "NULLABLE"
    }

    ANSWERS {
        int answer_id PK
        int question_id FK "UNIQUE, NOT NULL -> questions.question_id"
        text transcript "NULLABLE"
        string audio_path "NULLABLE, max 500 (unused)"
        float answer_score "NULLABLE"
        datetime created_at "server_default=now()"
    }

    ANSWER_EVALUATIONS {
        int evaluation_id PK
        int answer_id FK "UNIQUE, NOT NULL -> answers.answer_id"
        float score "NOT NULL"
        json rubric_scores "NULLABLE"
        text feedback "NULLABLE"
        json strengths "NULLABLE"
        json improvements "NULLABLE"
        datetime created_at "server_default=now()"
    }

    REPORTS {
        int report_id PK
        int interview_id FK "UNIQUE, NOT NULL -> interviews.interview_id"
        float overall_score "NULLABLE"
        text feedback "NULLABLE"
        json strengths "NULLABLE"
        json weaknesses "NULLABLE"
        json suggestions "NULLABLE"
        datetime created_at "server_default=now()"
    }
```

---

## Tables Reference

### 1. `users`
Defined in `backend/app/models/user.py`. Stores registered candidate accounts.

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `user_id` | `Integer` | Primary Key, Indexed | Unique user identifier |
| `name` | `String(100)` | Not Null | Candidate's full name |
| `email` | `String(150)` | Unique, Indexed, Not Null | Lowercased login email |
| `password_hash` | `String(255)` | Not Null | Argon2 password hash via `pwdlib` |
| `created_at` | `DateTime(timezone=True)` | `server_default=func.now()` | Account creation timestamp |

- **Relationships:** One-to-many with `Interview` (`cascade="all, delete-orphan"`).

---

### 2. `interviews`
Defined in `backend/app/models/interview.py`. Represents a single mock interview session tied to a job description.

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `interview_id` | `Integer` | Primary Key, Indexed | Unique interview identifier |
| `user_id` | `Integer` | Foreign Key (`users.user_id`), Not Null | Owner user ID |
| `job_role` | `String(150)` | Nullable | Target job title |
| `job_description` | `Text` | Not Null | Full job description text |
| `interview_date` | `DateTime(timezone=True)` | `server_default=func.now()` | Interview creation timestamp |
| `status` | `String(30)` | Not Null, Default `"created"` | Lifecycle state (`pending`, `in_progress`, `completed`, `closed`) |

- **Relationships:**
  - Many-to-one with `User`.
  - One-to-many with `Question` (`cascade="all, delete-orphan"`).
  - One-to-one with `Report` (`uselist=False`, `cascade="all, delete-orphan"`).

---

### 3. `questions`
Defined in `backend/app/models/question.py`. Stores the 5 AI-generated non-coding questions per interview.

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `question_id` | `Integer` | Primary Key, Indexed | Unique question identifier |
| `interview_id` | `Integer` | Foreign Key (`interviews.interview_id`), Not Null | Parent interview ID |
| `question_number` | `Integer` | Not Null, Unique with `interview_id` (`uq_interview_question_number`) | 1-based sequence number (`1`–`5`) |
| `question_text` | `Text` | Not Null | Verbal interview question text |
| `category` | `String(100)` | Nullable | Topic category (e.g., `Technical`, `Practical`) |
| `difficulty` | `String(50)` | Nullable | Difficulty level (`easy`, `medium`, `hard`) |
| `evaluation_criteria` | `JSON` | Nullable | List of 2–4 rubric criteria strings |

- **Relationships:**
  - Many-to-one with `Interview`.
  - One-to-one with `Answer` (`uselist=False`, `cascade="all, delete-orphan"`).

---

### 4. `answers`
Defined in `backend/app/models/answer.py`. Stores a candidate's submitted transcript for a question.

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `answer_id` | `Integer` | Primary Key, Indexed | Unique answer identifier |
| `question_id` | `Integer` | Foreign Key (`questions.question_id`), Unique, Not Null | Associated question ID |
| `transcript` | `Text` | Nullable | Final submitted answer text |
| `audio_path` | `String(500)` | Nullable | Reserved for candidate audio path (currently unused / `NULL`) |
| `answer_score` | `Float` | Nullable | Cached overall score (`0`–`100`) copied after evaluation |
| `created_at` | `DateTime(timezone=True)` | `server_default=func.now()` | Submission timestamp |

- **Relationships:**
  - One-to-one with `Question`.
  - One-to-one with `AnswerEvaluation` (`uselist=False`, `cascade="all, delete-orphan"`).

---

### 5. `answer_evaluations`
Defined in `backend/app/models/answer_evaluation.py`. Stores the detailed LLM evaluation for each submitted answer.

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `evaluation_id` | `Integer` | Primary Key, Indexed | Unique evaluation identifier |
| `answer_id` | `Integer` | Foreign Key (`answers.answer_id`), Unique, Not Null | Evaluated answer ID |
| `score` | `Float` | Not Null | Overall score (`0`–`100`) |
| `rubric_scores` | `JSON` | Nullable | Object with 5 numeric dimensions: `technical_accuracy`, `conceptual_understanding`, `completeness`, `relevance`, `communication` |
| `feedback` | `Text` | Nullable | Narrative evaluation feedback |
| `strengths` | `JSON` | Nullable | List of demonstrated strengths |
| `improvements` | `JSON` | Nullable | List of suggested improvements |
| `created_at` | `DateTime(timezone=True)` | `server_default=func.now()` | Evaluation timestamp |

---

### 6. `reports`
Defined in `backend/app/models/report.py`. Stores the consolidated report for a `completed` or `closed` interview.

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `report_id` | `Integer` | Primary Key, Indexed | Unique report identifier |
| `interview_id` | `Integer` | Foreign Key (`interviews.interview_id`), Unique, Not Null | Parent interview ID |
| `overall_score` | `Float` | Nullable | Mean of evaluated answer scores (`0`–`100`) |
| `feedback` | `Text` | Nullable | Consolidated overall assessment |
| `strengths` | `JSON` | Nullable | List of overall strengths |
| `weaknesses` | `JSON` | Nullable | List of knowledge gaps / weaknesses |
| `suggestions` | `JSON` | Nullable | List of actionable recommendations |
| `created_at` | `DateTime(timezone=True)` | `server_default=func.now()` | Report creation timestamp |
