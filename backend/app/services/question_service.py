
import json
import re

from app.config import settings
from app.services.llm_service import get_groq_client


QUESTION_COUNT = 15

VALID_DIFFICULTIES = {
    "easy",
    "medium",
    "hard"
}


def generate_interview_questions(
    job_role,
    job_description,
    extracted_data
):
    """
    Generate exactly 15 job-specific interview questions
    using Groq GPT-OSS 120B.
    """

    if not job_role or not job_role.strip():
        raise ValueError("Job role cannot be empty")

    if not job_description or not job_description.strip():
        raise ValueError("Job description cannot be empty")

    client = get_groq_client()

    system_prompt = """
You are an experienced technical interviewer specializing
in campus placement interviews.

Generate exactly 15 distinct interview questions based on
the supplied job role, complete job description, and
extracted job requirements.

Question design requirements:

1. Every question must be relevant to the supplied job role.
2. Prioritize skills and technologies explicitly mentioned
   in the job description.
3. Cover technical knowledge, practical application,
   problem-solving, and behavioral competencies where
   relevant to the role.
4. Avoid generic questions that are unrelated to the role.
5. Do not repeat questions or ask the same concept in
   slightly different wording.
6. Questions must be clear and suitable for a campus
   placement interview.
7. Use a balanced difficulty distribution:
   - 5 easy questions
   - 6 medium questions
   - 4 hard questions
8. Do not include answers.
9. Each question must have 2 to 4 evaluation criteria.
10. Return exactly 15 questions, numbered from 1 to 15.
11. Return valid JSON only.

Allowed difficulty values:
easy, medium, hard

Use concise category names such as:
Technical, Fundamentals, Practical, Problem Solving,
Behavioral.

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

Generate exactly 15 distinct interview questions using
the requirements above.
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
                "Question numbers must be sequential from 1 to 15"
            )

        if not isinstance(question_text, str) or not question_text.strip():
            raise RuntimeError(
                f"Question {expected_number} has empty question text"
            )

        normalized_text = re.sub(
            r"\s+",
            " ",
            question_text.strip().lower()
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
            "question_text": question_text.strip(),
            "category": category.strip(),
            "difficulty": difficulty,
            "evaluation_criteria": [
                item.strip()
                for item in evaluation_criteria
            ]
        })

    difficulty_counts = {
        difficulty: sum(
            1 for question in validated_questions
            if question["difficulty"] == difficulty
        )
        for difficulty in VALID_DIFFICULTIES
    }

    expected_distribution = {
        "easy": 5,
        "medium": 6,
        "hard": 4
    }

    if difficulty_counts != expected_distribution:
        raise RuntimeError(
            "Generated questions do not match the required "
            "difficulty distribution"
        )

    return validated_questions
