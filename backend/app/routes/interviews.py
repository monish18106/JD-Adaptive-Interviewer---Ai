
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.interview import Interview
from app.models.question import Question
from app.models.user import User
from app.routes.auth import get_current_user
from app.schemas.interview import JobDescriptionRequest
from app.services.jd_service import process_job_description
from app.services.question_service import generate_interview_questions
from app.schemas.answer import SubmitAnswerRequest
from app.services.interviewer_graph import run_interview_graph

router = APIRouter(
    prefix="/interviews",
    tags=["Interviews"]
)


@router.post("/process-jd")
def process_jd(
    data: JobDescriptionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # Step 1: Analyze the job description.
    try:
        extracted_data = process_job_description(
            data.job_role,
            data.job_description
        )
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail="Could not analyze the job description using the AI service"
        ) from exc

    # Step 2: Generate exactly 15 interview questions.
    try:
        generated_questions = generate_interview_questions(
            data.job_role,
            data.job_description,
            extracted_data
        )
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Could not generate valid interview questions: {str(exc)}"
        ) from exc

    # Step 3: Save the interview and all questions
    # in a single database transaction.
    try:
        interview = Interview(
            user_id=current_user.user_id,
            job_role=data.job_role.strip(),
            job_description=data.job_description.strip(),
            interview_date=datetime.now(timezone.utc),
            status="pending"
        )

        db.add(interview)
        db.flush()

        question_records = []

        for item in generated_questions:
            question = Question(
                interview_id=interview.interview_id,
                question_number=item["question_number"],
                question_text=item["question_text"],
                category=item["category"],
                difficulty=item["difficulty"],
                evaluation_criteria=item["evaluation_criteria"]
            )

            question_records.append(question)

        db.add_all(question_records)
        db.commit()

        db.refresh(interview)

        for question in question_records:
            db.refresh(question)

    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Could not save the interview and its questions"
        ) from exc

    return {
        "message": "Job description processed and interview questions generated successfully",
        "interview_id": interview.interview_id,
        "job_role": interview.job_role,
        "status": interview.status,
        "extracted_data": extracted_data,
        "question_count": len(question_records),
        "questions": [
            {
                "question_id": question.question_id,
                "question_number": question.question_number,
                "question_text": question.question_text,
                "category": question.category,
                "difficulty": question.difficulty,
                "evaluation_criteria": question.evaluation_criteria
            }
            for question in question_records
        ]
    }


@router.get("/")
def get_interviews(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    interviews = (
        db.query(Interview)
        .filter(
            Interview.user_id == current_user.user_id
        )
        .order_by(Interview.interview_id.desc())
        .all()
    )

    return [
        {
            "interview_id": item.interview_id,
            "job_role": item.job_role,
            "status": item.status,
            "interview_date": item.interview_date
        }
        for item in interviews
    ]


@router.get("/{interview_id}/questions")
def get_interview_questions(
    interview_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    interview = (
        db.query(Interview)
        .filter(
            Interview.interview_id == interview_id,
            Interview.user_id == current_user.user_id
        )
        .first()
    )

    if interview is None:
        raise HTTPException(
            status_code=404,
            detail="Interview not found"
        )

    questions = (
        db.query(Question)
        .filter(
            Question.interview_id == interview_id
        )
        .order_by(Question.question_number.asc())
        .all()
    )

    return {
        "interview_id": interview_id,
        "job_role": interview.job_role,
        "question_count": len(questions),
        "questions": [
            {
                "question_id": question.question_id,
                "question_number": question.question_number,
                "question_text": question.question_text,
                "category": question.category,
                "difficulty": question.difficulty,
                "evaluation_criteria": question.evaluation_criteria
            }
            for question in questions
        ]
    }


@router.get("/{interview_id}")
def get_interview(
    interview_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    interview = (
        db.query(Interview)
        .filter(
            Interview.interview_id == interview_id,
            Interview.user_id == current_user.user_id
        )
        .first()
    )

    if interview is None:
        raise HTTPException(
            status_code=404,
            detail="Interview not found"
        )

    extracted_data = process_job_description(
        interview.job_role,
        interview.job_description
    )

    return {
        "interview_id": interview.interview_id,
        "job_role": interview.job_role,
        "job_description": interview.job_description,
        "status": interview.status,
        "interview_date": interview.interview_date,
        "extracted_data": extracted_data
    }

@router.post("/{interview_id}/start")
def start_interview(
    interview_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    try:
        return run_interview_graph(
            db=db,
            interview_id=interview_id,
            user_id=current_user.user_id,
            action="start"
        )

    except LookupError as exc:
        raise HTTPException(
            status_code=404,
            detail=str(exc)
        ) from exc

    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail=str(exc)
        ) from exc

    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail="Could not start the interview"
        ) from exc


@router.post("/{interview_id}/answer")
def submit_interview_answer(
    interview_id: int,
    data: SubmitAnswerRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    try:
        return run_interview_graph(
            db=db,
            interview_id=interview_id,
            user_id=current_user.user_id,
            action="submit",
            question_id=data.question_id,
            answer_text=data.answer_text
        )

    except LookupError as exc:
        raise HTTPException(
            status_code=404,
            detail=str(exc)
        ) from exc

    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail=str(exc)
        ) from exc

    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail="Could not submit the interview answer"
        ) from exc