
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

    return json.loads(content)
