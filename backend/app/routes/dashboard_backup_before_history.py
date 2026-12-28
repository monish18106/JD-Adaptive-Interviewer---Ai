# required imports

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import func

from app.database import get_db
from app.models.interview import Interview
from app.models.question import Question
from app.models.answer import Answer
from app.models.report import Report
from app.routes.auth import get_current_user
from app.models.user import User


router = APIRouter(
    prefix="/dashboard",
    tags=["Dashboard"]
)


@router.get("/stats")
def get_dashboard_stats(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    user_filter = Interview.user_id == current_user.user_id

    # Total interviews
    total_interviews = (
        db.query(func.count(Interview.interview_id))
        .filter(user_filter)
        .scalar()
    ) or 0

    # Pending interviews
    pending_interviews = (
        db.query(func.count(Interview.interview_id))
        .filter(
            user_filter,
            func.lower(Interview.status) == "pending"
        )
        .scalar()
    ) or 0

    # In-progress interviews
    in_progress_interviews = (
        db.query(func.count(Interview.interview_id))
        .filter(
            user_filter,
            func.lower(Interview.status) == "in_progress"
        )
        .scalar()
    ) or 0

    # Completed interviews
    completed_interviews = (
        db.query(func.count(Interview.interview_id))
        .filter(
            user_filter,
            func.lower(Interview.status) == "completed"
        )
        .scalar()
    ) or 0

    # Closed interviews
    closed_interviews = (
        db.query(func.count(Interview.interview_id))
        .filter(
            user_filter,
            func.lower(Interview.status) == "closed"
        )
        .scalar()
    ) or 0

    # Active interviews = pending + in progress
    active_interviews = (
        pending_interviews + in_progress_interviews
    )

    # History = completed + closed
    recent_history_count = (
        completed_interviews + closed_interviews
    )

    # Average score from available reports
    average_score = (
        db.query(func.avg(Report.overall_score))
        .join(
            Interview,
            Report.interview_id == Interview.interview_id
        )
        .filter(user_filter)
        .scalar()
    )

    return {
        "total_interviews": total_interviews,
        "pending_interviews": pending_interviews,
        "in_progress_interviews": in_progress_interviews,
        "active_interviews": active_interviews,
        "completed_interviews": completed_interviews,
        "closed_interviews": closed_interviews,
        "recent_history_count": recent_history_count,
        "average_score": round(float(average_score), 2)
        if average_score is not None else None
    }


@router.get("/active-interviews")
def get_active_interviews(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    interviews = (
        db.query(Interview)
        .filter(
            Interview.user_id == current_user.user_id,
            func.lower(Interview.status).in_(
                ["pending", "in_progress"]
            )
        )
        .order_by(Interview.interview_id.desc())
        .all()
    )

    active_interviews = []

    for interview in interviews:

        # Total questions in this interview
        total_questions = (
            db.query(func.count(Question.question_id))
            .filter(
                Question.interview_id == interview.interview_id
            )
            .scalar()
        ) or 0

        # Number of saved answers
        answered_count = (
            db.query(func.count(Answer.answer_id))
            .join(
                Question,
                Answer.question_id == Question.question_id
            )
            .filter(
                Question.interview_id == interview.interview_id
            )
            .scalar()
        ) or 0

        # Calculate progress
        progress = (
            round((answered_count / total_questions) * 100)
            if total_questions > 0 else 0
        )

        active_interviews.append({
            "interview_id": interview.interview_id,
            "job_role": interview.job_role,
            "status": interview.status,
            "interview_date": interview.interview_date,
            "answered_count": answered_count,
            "total_questions": total_questions,
            "progress": progress
        })

    return {
        "count": len(active_interviews),
        "interviews": active_interviews
    }


@router.get("/interview-history")
def get_interview_history(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    interviews = (
        db.query(Interview)
        .filter(
            Interview.user_id == current_user.user_id,
            func.lower(Interview.status).in_(
                ["completed", "closed"]
            )
        )
        .order_by(Interview.interview_id.desc())
        .all()
    )

    history = []

    for interview in interviews:

        total_questions = (
            db.query(func.count(Question.question_id))
            .filter(
                Question.interview_id == interview.interview_id
            )
            .scalar()
        ) or 0

        answered_count = (
            db.query(func.count(Answer.answer_id))
            .join(
                Question,
                Answer.question_id == Question.question_id
            )
            .filter(
                Question.interview_id == interview.interview_id
            )
            .scalar()
        ) or 0

        progress = (
            round((answered_count / total_questions) * 100)
            if total_questions > 0 else 0
        )

        report = (
            db.query(Report)
            .filter(
                Report.interview_id == interview.interview_id
            )
            .first()
        )

        history.append({
            "interview_id": interview.interview_id,
            "job_role": interview.job_role,
            "status": interview.status,
            "interview_date": interview.interview_date,
            "answered_count": answered_count,
            "total_questions": total_questions,
            "progress": progress,
            "report_available": report is not None,
            "overall_score": report.overall_score
            if report is not None else None
        })

    return {
        "count": len(history),
        "interviews": history
    }

