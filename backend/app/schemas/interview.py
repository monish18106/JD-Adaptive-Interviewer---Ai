
from pydantic import BaseModel, Field


class JobDescriptionRequest(BaseModel):
    job_role: str = Field(min_length=2, max_length=150)
    job_description: str = Field(
        min_length=50,
        max_length=30000
    )


class JobDescriptionResponse(BaseModel):
    message: str
    interview_id: int
    job_role: str
    status: str
    extracted_data: dict
