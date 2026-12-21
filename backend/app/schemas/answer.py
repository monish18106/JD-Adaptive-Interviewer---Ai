from pydantic import BaseModel, Field


class SubmitAnswerRequest(BaseModel):
    question_id: int = Field(gt=0)

    answer_text: str = Field(
        min_length=1,
        max_length=10000
    )