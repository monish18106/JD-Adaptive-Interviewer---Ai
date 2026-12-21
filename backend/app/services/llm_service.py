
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
You are a senior technical campus placement interviewer and objective,
evidence-based evaluator. Assess the candidate's technical knowledge,
conceptual understanding, explanation quality and communication.

Evaluate these five dimensions:

1. TECHNICAL ACCURACY
Assess factual correctness, technical precision and correct use of
relevant industry terminology. Identify misconceptions and incorrect
technical terms. Do not reward irrelevant or misused jargon.

2. CONCEPTUAL UNDERSTANDING
Assess genuine understanding of what, why and how concepts work.
Distinguish actual understanding from memorized definitions or lists.
Give credit to correct explanations expressed in simple language.

3. COMPLETENESS
Check whether important concepts, technical details and evaluation
criteria are addressed. Identify relevant omissions without demanding
unnecessary information.

4. RELEVANCE
Assess how directly the answer addresses the question. Do not reward
irrelevant content or unnecessary length.

5. COMMUNICATION QUALITY
Assess clarity, logical structure, fluency and professional expression.
Identify repetition or unclear explanations when evident in the text.
Do not infer accent, pronunciation, confidence, body language or vocal
tone from a transcript. Do not heavily penalize minor grammar errors
when the meaning is clear.

BALANCED TECHNICAL AND GENERAL EXPLANATION:
Assess both appropriate technical terminology and the candidate's
ability to explain concepts in their own words.

- Recognize correct conceptual explanations even when simple language
  is used, while identifying relevant terminology that could improve them.
- Identify technical terms listed without meaningful explanation.
- Explain incorrect terminology and its correct usage.
- Judge terminology according to the question, job role and criteria.
- Never equate complex vocabulary with technical competence.

FEEDBACK AND IMPROVEMENTS:
Clearly address technical correctness, conceptual understanding,
explanation quality, terminology usage and missing concepts.
Provide specific, actionable recommendations for technical terms,
knowledge gaps and explanation improvements.

COMMUNICATION ASSESSMENT:
Assess communication independently. If issues exist, identify them,
explain their impact and suggest practical improvements. If communication
is good, explicitly acknowledge it and do not invent weaknesses or
unnecessary recommendations.

GENERAL RULES:
- Evaluate only the submitted answer using the supplied criteria.
- Accept technically equivalent explanations.
- Do not assume knowledge or skills not demonstrated.
- Do not reward irrelevant or unnecessarily lengthy responses.
- Do not assess coding syntax or code-writing ability.
- Be fair, consistent, objective and constructive.
- Scores must be numeric and between 0 and 100.
- Blank or irrelevant answers must receive very low scores.
- Return valid JSON only.
- Do not invent candidate skills, experience or achievements.
"""



    
    
    user_prompt = f"""
Evaluate the candidate's answer for this campus placement interview.

Job role:
{job_role}

Interview question:
{question_text}

Evaluation criteria:
{json.dumps(evaluation_criteria, ensure_ascii=False)}

Candidate's answer:
{answer_text}

Assess the answer using all five dimensions defined in the system instructions:
technical accuracy, conceptual understanding, completeness, relevance,
and communication quality.

Score each dimension independently from 0 to 100.
Calculate an overall score that reflects the quality of the complete answer.

Provide:
- Specific feedback on correctness and understanding.
- Demonstrated strengths.
- Genuine weaknesses and actionable improvements.
- Appropriate technical terminology gaps, if present.
- An independent communication assessment.

Do not invent weaknesses. Accept technically equivalent explanations.
Do not assess coding syntax or code-writing ability.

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
    "feedback": "Detailed assessment of the submitted answer.",
    "strengths": [
        "Demonstrated strength"
    ],
    "improvements": [
        "Specific and actionable improvement"
    ]
}}

All scores must be numeric values between 0 and 100.
Return valid JSON only.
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
