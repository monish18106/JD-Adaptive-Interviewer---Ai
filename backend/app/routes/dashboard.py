
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import func

from app.database import get_db
from app.models.interview import Interview
from app.models.report import Report
from app.routes.auth import get_current_user
from app.models.user import User

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


@router.get("/stats")
def get_dashboard_stats(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # Total interviews belonging to the logged-in student
    total_interviews = (
        db.query(func.count(Interview.interview_id))
        .filter(Interview.user_id == current_user.user_id)
        .scalar()
    ) or 0

    # Completed interviews
    completed_interviews = (
        db.query(func.count(Interview.interview_id))
        .filter(
            Interview.user_id == current_user.user_id,
            func.lower(Interview.status) == "completed"
        )
        .scalar()
    ) or 0

    # Average score from available reports
    average_score = (
        db.query(func.avg(Report.overall_score))
        .join(
            Interview,
            Report.interview_id == Interview.interview_id
        )
        .filter(Interview.user_id == current_user.user_id)
        .scalar()
    )

    return {
        "total_interviews": total_interviews,
        "completed_interviews": completed_interviews,
        "average_score": round(float(average_score), 2)
        if average_score is not None else None
    }
