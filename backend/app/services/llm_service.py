
import json

from groq import Groq

from app.config import settings


def get_groq_client():
    return Groq(
        api_key=settings.GROQ_API_KEY
    )


def test_groq_connection():
    client = get_groq_client()

    response = client.chat.completions.create(
        model=settings.GROQ_MODEL,
        messages=[
            {
                "role": "system",
                "content": (
                    "You are a helpful AI assistant. "
                    "Return valid JSON only."
                )
            },
            {
                "role": "user",
                "content": (
                    "Return a JSON object with "
                    "status set to connected."
                )
            }
        ],
        response_format={
            "type": "json_object"
        },
        temperature=0
    )

    content = response.choices[0].message.content

    if not content:
        raise ValueError("Groq returned an empty response")

    return json.loads(content)


def evaluate_answer(
    job_role: str,
    question_text: str,
    evaluation_criteria: list,
    answer_text: str
) -> dict:
    """
    Evaluate one interview answer using the configured Groq model.

    Returns validated JSON containing a score, rubric scores,
    feedback, strengths and improvements.
    """

    if not answer_text or not answer_text.strip():
        raise ValueError("Cannot evaluate an empty answer")

    client = get_groq_client()

    system_prompt = """
You are an experienced technical campus placement interviewer
and an objective interview evaluator.

Evaluate the candidate's answer based on:
1. Technical accuracy
2. Conceptual understanding
3. Completeness
4. Relevance to the question
5. Communication quality

Important evaluation rules:
- Evaluate only the answer actually provided.
- Use the supplied evaluation criteria as the primary rubric.
- Do not expect the candidate to use exact textbook wording.
- Accept technically equivalent explanations.
- Do not reward unrelated or unnecessarily lengthy content.
- Do not assume knowledge that the candidate did not demonstrate.
- Do not penalize grammar heavily when technical meaning is clear.
- Do not evaluate programming syntax or code-writing ability.
- Be fair, objective and constructive.
- Scores must be between 0 and 100.
- A blank or irrelevant answer must receive a very low score.
- Return valid JSON only.
"""

    user_prompt = f"""
Evaluate this campus placement interview answer.

Job role:
{job_role}

Interview question:
{question_text}

Evaluation criteria:
{json.dumps(evaluation_criteria, ensure_ascii=False)}

Candidate answer:
{answer_text}

Return exactly this JSON structure:

{{
    "score": 0,
    "rubric_scores": {{
        "technical_accuracy": 0,
        "conceptual_understanding": 0,
        "completeness": 0,
        "relevance": 0,
        "communication": 0
    }},
    "feedback": "Constructive evaluation of the answer.",
    "strengths": [
        "Specific demonstrated strength"
    ],
    "improvements": [
        "Specific area that could be improved"
    ]
}}

Scoring requirements:
- Every score must be numeric and between 0 and 100.
- The overall score must reflect the quality of the answer
  against the question and its evaluation criteria.
- Feedback must explain the score.
- Strengths and improvements must refer to the actual answer.
- Do not invent claims about the candidate.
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
        temperature=0
    )

    content = response.choices[0].message.content

    if not content:
        raise ValueError("Groq returned an empty evaluation")

    try:
        result = json.loads(content)
    except json.JSONDecodeError as exc:
        raise ValueError(
            "Groq returned invalid evaluation JSON"
        ) from exc

    if not isinstance(result, dict):
        raise ValueError("Evaluation must be a JSON object")

    required_fields = {
        "score",
        "rubric_scores",
        "feedback",
        "strengths",
        "improvements"
    }

    if not required_fields.issubset(result.keys()):
        raise ValueError(
            "Evaluation response is missing required fields"
        )

    def validate_score(value, field_name):
        if isinstance(value, bool) or not isinstance(
            value, (int, float)
        ):
            raise ValueError(
                f"{field_name} must be numeric"
            )

        if not 0 <= value <= 100:
            raise ValueError(
                f"{field_name} must be between 0 and 100"
            )

        return float(value)

    result["score"] = validate_score(
        result["score"],
        "score"
    )

    rubric_fields = [
        "technical_accuracy",
        "conceptual_understanding",
        "completeness",
        "relevance",
        "communication"
    ]

    rubric_scores = result["rubric_scores"]

    if not isinstance(rubric_scores, dict):
        raise ValueError("rubric_scores must be an object")

    for field in rubric_fields:
        if field not in rubric_scores:
            raise ValueError(
                f"Missing rubric score: {field}"
            )

        rubric_scores[field] = validate_score(
            rubric_scores[field],
            field
        )

    if not isinstance(result["feedback"], str):
        raise ValueError("feedback must be text")

    if not isinstance(result["strengths"], list):
        raise ValueError("strengths must be a list")

    if not isinstance(result["improvements"], list):
        raise ValueError("improvements must be a list")

    if not all(
        isinstance(item, str)
        for item in result["strengths"]
    ):
        raise ValueError("Every strength must be text")

    if not all(
        isinstance(item, str)
        for item in result["improvements"]
    ):
        raise ValueError("Every improvement must be text")

    if not result["feedback"].strip():
        raise ValueError("Feedback cannot be empty")

    return result


def generate_report_summary(
    job_role: str,
    overall_score: float,
    answered_count: int,
    total_questions: int,
    answer_evaluations: list
) -> dict:
    """
    Generate consolidated interview feedback from saved
    individual answer evaluations.
    """

    client = get_groq_client()

    is_partial = answered_count < total_questions

    system_prompt = """
You are a senior campus placement interview assessor.

Generate an objective and constructive interview report
based only on the supplied answer evaluations.

Rules:
- Do not invent candidate skills or experience.
- Identify demonstrated strengths.
- Identify technical knowledge gaps.
- Give specific and actionable suggestions.
- Consider the job role.
- Be constructive and professional.
- Do not penalize unanswered questions as zero scores.
- Clearly distinguish partial interviews from completed interviews.
- Return valid JSON only.
"""

    user_prompt = f"""
Generate a consolidated campus placement interview report.

Job role:
{job_role}

Overall score:
{overall_score}/100

Answered questions:
{answered_count}

Total questions:
{total_questions}

Report type:
{"PARTIAL EVALUATION" if is_partial else "COMPLETED INTERVIEW"}

Saved individual answer evaluations:
{json.dumps(answer_evaluations, ensure_ascii=False)}

Return exactly this JSON structure:

{{
    "feedback": "Overall assessment of the candidate's demonstrated performance.",
    "strengths": [
        "Specific demonstrated strength"
    ],
    "weaknesses": [
        "Specific knowledge gap or weakness"
    ],
    "suggestions": [
        "Actionable recommendation for improvement"
    ]
}}

Requirements:
- Feedback must mention whether this is a partial or completed evaluation.
- Do not imply that unanswered questions were answered incorrectly.
- Base every observation on the supplied evaluations.
- Return non-empty lists for strengths, weaknesses and suggestions.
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
        temperature=0
    )

    content = response.choices[0].message.content

    if not content:
        raise ValueError("Groq returned an empty report")

    try:
        result = json.loads(content)
    except json.JSONDecodeError as exc:
        raise ValueError(
            "Groq returned invalid report JSON"
        ) from exc

    required_fields = {
        "feedback",
        "strengths",
        "weaknesses",
        "suggestions"
    }

    if not isinstance(result, dict):
        raise ValueError("Report must be a JSON object")

    if not required_fields.issubset(result.keys()):
        raise ValueError("Report is missing required fields")

    if not isinstance(result["feedback"], str) or not result["feedback"].strip():
        raise ValueError("Report feedback must be non-empty text")

    for field in ("strengths", "weaknesses", "suggestions"):
        if not isinstance(result[field], list):
            raise ValueError(f"{field} must be a list")

        if not all(
            isinstance(item, str) and item.strip()
            for item in result[field]
        ):
            raise ValueError(
                f"Every item in {field} must be non-empty text"
            )

        if not result[field]:
            raise ValueError(f"{field} cannot be empty")

    return result
