
from statistics import mean

from sqlalchemy.orm import Session

from app.models.interview import Interview
from app.models.question import Question
from app.models.answer import Answer
from app.models.answer_evaluation import AnswerEvaluation
from app.models.report import Report

from app.services.llm_service import generate_report_summary


def generate_interview_report(
    db: Session,
    interview_id: int,
    user_id: int
) -> dict:
    """
    Generate and persist one consolidated report per interview.

    Existing reports are returned unchanged.
    New reports use saved answer evaluations.
    """

    interview = (
        db.query(Interview)
        .filter(
            Interview.interview_id == interview_id,
            Interview.user_id == user_id
        )
        .first()
    )

    if interview is None:
        raise LookupError("Interview not found")

    if interview.status not in ("completed", "closed"):
        raise ValueError(
            "Reports can only be generated for completed or closed interviews"
        )

    questions = (
        db.query(Question)
        .filter(
            Question.interview_id == interview_id
        )
        .order_by(
            Question.question_number.asc()
        )
        .all()
    )

    total_questions = len(questions)

    if total_questions == 0:
        raise ValueError("Interview has no questions")

    answer_ids = [
        question.answer.answer_id
        for question in questions
        if question.answer is not None
        and question.answer.transcript
        and question.answer.transcript.strip()
    ]

    answered_count = len(answer_ids)

    if answered_count == 0:
        raise ValueError(
            "Cannot generate a report because no answers were submitted"
        )

    # Check for an existing report BEFORE calling Groq.
    existing_report = (
        db.query(Report)
        .filter(
            Report.interview_id == interview_id
        )
        .first()
    )

    if existing_report is not None:
        return {
            "report_id": existing_report.report_id,
            "interview_id": interview_id,
            "status": interview.status,
            "report_type": (
                "partial"
                if answered_count < total_questions
                else "complete"
            ),
            "answered_count": answered_count,
            "total_questions": total_questions,
            "overall_score": existing_report.overall_score,
            "feedback": existing_report.feedback,
            "strengths": existing_report.strengths,
            "weaknesses": existing_report.weaknesses,
            "suggestions": existing_report.suggestions
        }

    # Fetch saved answer evaluations.
    evaluations = (
        db.query(AnswerEvaluation)
        .filter(
            AnswerEvaluation.answer_id.in_(answer_ids)
        )
        .all()
    )

    evaluation_by_answer = {
        item.answer_id: item
        for item in evaluations
    }

    missing_evaluations = [
        answer_id
        for answer_id in answer_ids
        if answer_id not in evaluation_by_answer
    ]

    if missing_evaluations:
        raise ValueError(
            "Some submitted answers have not been evaluated. "
            "Run answer evaluation before generating the report."
        )

    ordered_evaluations = [
        evaluation_by_answer[question.answer.answer_id]
        for question in questions
        if question.answer is not None
        and question.answer.answer_id in evaluation_by_answer
    ]

    scores = [
        item.score
        for item in ordered_evaluations
    ]

    overall_score = round(mean(scores), 2)

    evaluation_details = []

    for question in questions:

        answer = question.answer

        if answer is None:
            continue

        evaluation = evaluation_by_answer.get(
            answer.answer_id
        )

        if evaluation is None:
            continue

        evaluation_details.append({
            "question_number": question.question_number,
            "question": question.question_text,
            "answer": answer.transcript,
            "score": evaluation.score,
            "rubric_scores": evaluation.rubric_scores,
            "feedback": evaluation.feedback,
            "strengths": evaluation.strengths,
            "improvements": evaluation.improvements
        })

    # Generate a summary only when no report exists.
    summary = generate_report_summary(
        job_role=interview.job_role or "General",
        overall_score=overall_score,
        answered_count=answered_count,
        total_questions=total_questions,
        answer_evaluations=evaluation_details
    )

    report = Report(
        interview_id=interview_id,
        overall_score=overall_score,
        feedback=summary["feedback"],
        strengths=summary["strengths"],
        weaknesses=summary["weaknesses"],
        suggestions=summary["suggestions"]
    )

    try:
        db.add(report)
        db.commit()
        db.refresh(report)

    except Exception:
        db.rollback()
        raise

    return {
        "report_id": report.report_id,
        "interview_id": interview_id,
        "status": interview.status,
        "report_type": (
            "partial"
            if answered_count < total_questions
            else "complete"
        ),
        "answered_count": answered_count,
        "total_questions": total_questions,
        "overall_score": report.overall_score,
        "feedback": report.feedback,
        "strengths": report.strengths,
        "weaknesses": report.weaknesses,
        "suggestions": report.suggestions
    }
