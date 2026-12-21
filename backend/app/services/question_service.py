
import json
import re

from app.config import settings
from app.services.llm_service import get_groq_client


QUESTION_COUNT = 5

VALID_DIFFICULTIES = {
    "easy",
    "medium",
    "hard"
}

EXPECTED_DIFFICULTY_DISTRIBUTION = {
    "easy": 2,
    "medium": 2,
    "hard": 1
}

# Reject questions that explicitly require coding or programming tasks.
# Conceptual discussions of algorithms and technologies remain allowed.
CODING_QUESTION_PATTERNS = [
    r"\bwrite\s+(?:a\s+)?(?:code|program|script|function|query)\b",
    r"\b(?:code|program|script)\s+(?:a|an|the)\b",
    r"\bwrite\s+(?:the\s+)?(?:sql|python|java|c\+\+|javascript)\b",
    r"\bimplement\s+(?:a|an|the)\b",
    r"\bcode\s+(?:this|the|a|an)\b",
    r"\bprogramming\s+exercise\b",
    r"\bcoding\s+exercise\b",
    r"\bsolve\s+(?:this\s+)?coding\s+problem\b",
    r"\bpredict\s+(?:the\s+)?output\b",
    r"\bwhat\s+(?:will|would)\s+(?:be\s+)?(?:the\s+)?output\b",
    r"\bfind\s+the\s+output\b",
    r"\bcomplete\s+(?:the\s+)?code\b",
    r"\bfill\s+in\s+the\s+code\b",
    r"\bdebug\s+(?:this\s+)?(?:code|program|script)\b",
    r"\bwrite\s+(?:an?\s+)?algorithm\b",
    r"\bconvert\s+(?:this\s+)?(?:logic|algorithm)\s+into\s+code\b",
    r"\bsyntax\s+of\b"
]


def is_coding_question(question_text: str) -> bool:
    """
    Check whether a question explicitly asks the candidate
    to perform a coding or programming task.
    """

    normalized_text = re.sub(
        r"\s+",
        " ",
        question_text.strip().lower()
    )

    return any(
        re.search(pattern, normalized_text)
        for pattern in CODING_QUESTION_PATTERNS
    )


def generate_interview_questions(
    job_role,
    job_description,
    extracted_data
):
    """
    Generate exactly 5 job-specific, non-coding interview
    questions using Groq GPT-OSS 120B.
    """

    if not job_role or not job_role.strip():
        raise ValueError("Job role cannot be empty")

    if not job_description or not job_description.strip():
        raise ValueError("Job description cannot be empty")

    client = get_groq_client()

    system_prompt = """
You are an experienced technical interviewer specializing
in campus placement interviews.

Generate exactly 5 distinct, job-specific interview questions
based on the supplied job role, complete job description,
and extracted job requirements.

IMPORTANT: THIS IS A STRICTLY NON-CODING INTERVIEW.

The candidate will answer every question verbally.

STRICTLY PROHIBITED QUESTION TYPES:

1. Asking the candidate to write code or a program.
2. Asking the candidate to implement a function, algorithm,
   data structure, or programming solution.
3. Asking the candidate to complete or debug source code.
4. Asking the candidate to predict or explain the output
   of a given code snippet.
5. Asking programming syntax or language-specific syntax
   recall questions.
6. Asking the candidate to write SQL queries or scripts.
7. Asking practical coding exercises or programming tests.

Do not include code snippets in questions.

Questions may discuss programming languages, algorithms,
data structures, databases, frameworks, and technologies
at a conceptual or practical level.

For example:

PROHIBITED:
"Write a Python program to reverse a string."

ALLOWED:
"Explain how string reversal can be approached in Python
and discuss the trade-offs between different approaches."

QUESTION DESIGN REQUIREMENTS:

1. Every question must be relevant to the supplied job role.
2. Prioritize skills and technologies explicitly mentioned
   in the job description.
3. Questions must be answerable through spoken explanations.
4. Cover technical knowledge, practical application,
   problem-solving, tools, technologies, and conceptual
   understanding.
5. Avoid generic questions unrelated to the job role.
6. Do not repeat questions or test the same concept twice.
7. Questions must be clear and suitable for campus placements.
8. Do not include answers.
9. Each question must have 2 to 4 evaluation criteria.
10. Return exactly 5 questions numbered from 1 to 5.

QUESTION CATEGORY COVERAGE:

Across the 5 questions, cover these areas:

- Core concepts and fundamentals.
- Job-description-specific technical knowledge.
- Practical scenarios and problem-solving.
- Tools, technologies, and real-world applications.
- Deeper conceptual understanding and technical decisions.

The categories can overlap naturally when relevant to the role.

DIFFICULTY DISTRIBUTION:

- 2 easy questions.
- 2 medium questions.
- 1 hard question.

Allowed difficulty values:
easy, medium, hard

Use concise category names such as:
Technical, Fundamentals, Practical, Problem Solving,
Tools and Technologies, Conceptual.

Return valid JSON only.

Return this exact JSON structure:

{
    "questions": [
        {
            "question_number": 1,
            "question_text": "Question text",
            "category": "Technical",
            "difficulty": "easy",
            "evaluation_criteria": [
                "Criterion 1",
                "Criterion 2"
            ]
        }
    ]
}
"""

    user_prompt = f"""
JOB ROLE:
{job_role.strip()}

COMPLETE JOB DESCRIPTION:
{job_description.strip()}

EXTRACTED JOB REQUIREMENTS:
{json.dumps(extracted_data, ensure_ascii=False)}

Generate exactly 5 distinct, non-coding interview questions.

All questions must be suitable for verbal answers.
Do not generate coding exercises, programming tasks,
syntax questions, or code-output prediction questions.

Follow the required difficulty distribution:
2 easy, 2 medium, and 1 hard.
"""

    response = client.chat.completions.create(
        model=settings.GROQ_MODEL,
        messages=[
            {
                "role": "system",
                "content": system_prompt
            },
            {
                "role": "user",
                "content": user_prompt
            }
        ],
        response_format={
            "type": "json_object"
        },
        temperature=0.2
    )

    content = response.choices[0].message.content

    if not content:
        raise RuntimeError(
            "Groq returned an empty question-generation response"
        )

    try:
        result = json.loads(content)
    except json.JSONDecodeError as exc:
        raise RuntimeError(
            "Groq returned invalid JSON for interview questions"
        ) from exc

    if not isinstance(result, dict):
        raise RuntimeError("Invalid question response structure")

    questions = result.get("questions")

    if not isinstance(questions, list):
        raise RuntimeError(
            "Question response must contain a questions array"
        )

    if len(questions) != QUESTION_COUNT:
        raise RuntimeError(
            f"Expected exactly {QUESTION_COUNT} questions, "
            f"but received {len(questions)}"
        )

    validated_questions = []
    seen_questions = set()

    for expected_number, question in enumerate(questions, start=1):

        if not isinstance(question, dict):
            raise RuntimeError(
                f"Question {expected_number} has an invalid format"
            )

        question_number = question.get("question_number")
        question_text = question.get("question_text")
        category = question.get("category")
        difficulty = question.get("difficulty")
        evaluation_criteria = question.get("evaluation_criteria")

        if question_number != expected_number:
            raise RuntimeError(
                "Question numbers must be sequential from 1 to 5"
            )

        if (
            not isinstance(question_text, str)
            or not question_text.strip()
        ):
            raise RuntimeError(
                f"Question {expected_number} has empty question text"
            )

        question_text = question_text.strip()

        if is_coding_question(question_text):
            raise RuntimeError(
                f"Question {expected_number} violates the "
                "non-coding interview requirement"
            )

        normalized_text = re.sub(
            r"\s+",
            " ",
            question_text.lower()
        )

        if normalized_text in seen_questions:
            raise RuntimeError(
                f"Duplicate question detected at position "
                f"{expected_number}"
            )

        seen_questions.add(normalized_text)

        if not isinstance(category, str) or not category.strip():
            raise RuntimeError(
                f"Question {expected_number} has an invalid category"
            )

        if not isinstance(difficulty, str):
            raise RuntimeError(
                f"Question {expected_number} has an invalid difficulty"
            )

        difficulty = difficulty.strip().lower()

        if difficulty not in VALID_DIFFICULTIES:
            raise RuntimeError(
                f"Question {expected_number} has unsupported difficulty"
            )

        if (
            not isinstance(evaluation_criteria, list)
            or not 2 <= len(evaluation_criteria) <= 4
            or not all(
                isinstance(item, str) and item.strip()
                for item in evaluation_criteria
            )
        ):
            raise RuntimeError(
                f"Question {expected_number} must have "
                "2 to 4 valid evaluation criteria"
            )

        validated_questions.append({
            "question_number": expected_number,
            "question_text": question_text,
            "category": category.strip(),
            "difficulty": difficulty,
            "evaluation_criteria": [
                item.strip()
                for item in evaluation_criteria
            ]
        })

    difficulty_counts = {
        difficulty: sum(
            1
            for question in validated_questions
            if question["difficulty"] == difficulty
        )
        for difficulty in VALID_DIFFICULTIES
    }

    if difficulty_counts != EXPECTED_DIFFICULTY_DISTRIBUTION:
        raise RuntimeError(
            "Generated questions do not match the required "
            "difficulty distribution. Expected 2 easy, "
            "2 medium, and 1 hard."
        )

    return validated_questions
