
import json

from app.config import settings
from app.services.llm_service import get_groq_client


def process_job_description(job_role, job_description):
    """
    Analyze a job description using Groq GPT-OSS 120B.

    Extracts technical skills, concepts, responsibilities,
    and importance levels directly from the supplied JD.
    """

    if not job_role or not job_role.strip():
        raise ValueError("Job role cannot be empty")

    if not job_description or not job_description.strip():
        raise ValueError("Job description cannot be empty")

    client = get_groq_client()

    system_prompt = """
You are an expert technical recruiter and job description analyst.

Analyze the complete job description and extract information
accurately.

Rules:
1. Use only information supported by the job description.
2. Do not invent technologies, skills, or responsibilities.
3. Do not confuse general soft skills with technical skills.
4. Remove duplicate skills.
5. Assign importance as high, medium, or low based on
   the emphasis and requirements in the description.
6. Keep responsibilities concise and faithful to the source.
7. Return valid JSON only.

For every skill or technology, include:
- name: the skill or technology name
- importance: high, medium, or low
- evidence: a short supporting phrase from the JD

Use this exact JSON structure:

{
    "job_role": "string",
    "summary": "string",
    "programming_languages": [
        {
            "name": "string",
            "importance": "high",
            "evidence": "string"
        }
    ],
    "frameworks_and_libraries": [
        {
            "name": "string",
            "importance": "high",
            "evidence": "string"
        }
    ],
    "tools_and_technologies": [
        {
            "name": "string",
            "importance": "high",
            "evidence": "string"
        }
    ],
    "databases": [
        {
            "name": "string",
            "importance": "high",
            "evidence": "string"
        }
    ],
    "core_concepts": [
        {
            "name": "string",
            "importance": "high",
            "evidence": "string"
        }
    ],
    "responsibilities": [
        "string"
    ]
}

Use empty arrays when a category has no matching information.
Use an empty string for summary only if the JD provides
insufficient information to summarize.
"""

    user_prompt = f"""
Job Role:
{job_role.strip()}

Complete Job Description:
{job_description.strip()}

Analyze this job description and return the required JSON.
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
        raise RuntimeError("Groq returned an empty response")

    try:
        extracted_data = json.loads(content)
    except json.JSONDecodeError as exc:
        raise RuntimeError(
            "Groq returned invalid JSON"
        ) from exc

    required_fields = [
        "job_role",
        "summary",
        "programming_languages",
        "frameworks_and_libraries",
        "tools_and_technologies",
        "databases",
        "core_concepts",
        "responsibilities"
    ]

    for field in required_fields:
        if field not in extracted_data:
            raise RuntimeError(
                f"Groq response is missing field: {field}"
            )

    # Ensure the returned role matches the submitted role.
    extracted_data["job_role"] = job_role.strip()

    # Validate category data types.
    skill_categories = [
        "programming_languages",
        "frameworks_and_libraries",
        "tools_and_technologies",
        "databases",
        "core_concepts"
    ]

    for category in skill_categories:
        if not isinstance(extracted_data[category], list):
            raise RuntimeError(
                f"Invalid response format for {category}"
            )

    if not isinstance(extracted_data["responsibilities"], list):
        raise RuntimeError(
            "Invalid response format for responsibilities"
        )

    return extracted_data
