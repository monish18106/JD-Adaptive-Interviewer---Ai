
from statistics import mean

from sqlalchemy.orm import Session, joinedload

from app.models.interview import Interview
from app.models.question import Question
from app.models.answer import Answer
from app.models.answer_evaluation import AnswerEvaluation

from app.services.llm_service import evaluate_answer


def evaluate_interview_answers(
    db: Session,
    interview_id: int
) -> dict:
    """
    Evaluate all submitted answers for one interview.

    Existing evaluations are reused. Each new evaluation is
    committed independently to preserve previously saved results
    if a later evaluation fails.
    """

    interview = (
        db.query(Interview)
        .filter(
            Interview.interview_id == interview_id
        )
        .first()
    )

    if interview is None:
        raise LookupError("Interview not found")

    questions = (
        db.query(Question)
        .options(
            joinedload(Question.answer).joinedload(
                Answer.evaluation
            )
        )
        .filter(
            Question.interview_id == interview_id
        )
        .order_by(
            Question.question_number.asc()
        )
        .all()
    )

    if not questions:
        raise ValueError(
            "This interview does not contain any questions"
        )

    evaluated_count = 0
    skipped_count = 0
    submitted_count = 0

    for question in questions:

        answer = question.answer

        # Ignore unanswered questions.
        if answer is None:
            continue

        answer_text = (answer.transcript or "").strip()

        # Ignore empty transcripts.
        if not answer_text:
            continue

        submitted_count += 1

        # Reuse an existing evaluation.
        if answer.evaluation is not None:

            if answer.answer_score is None:
                answer.answer_score = answer.evaluation.score
                db.commit()

            skipped_count += 1
            continue

        try:
            evaluation_result = evaluate_answer(
                job_role=(
                    interview.job_role
                    or "General"
                ),
                question_text=question.question_text,
                evaluation_criteria=(
                    question.evaluation_criteria or []
                ),
                answer_text=answer_text
            )

            evaluation = AnswerEvaluation(
                answer_id=answer.answer_id,
                score=evaluation_result["score"],
                rubric_scores=evaluation_result["rubric_scores"],
                feedback=evaluation_result["feedback"],
                strengths=evaluation_result["strengths"],
                improvements=evaluation_result["improvements"]
            )

            answer.answer_score = evaluation_result["score"]

            db.add(evaluation)
            db.commit()

            evaluated_count += 1

        except Exception as exc:
            db.rollback()

            raise RuntimeError(
                f"Evaluation failed for question "
                f"{question.question_number}: {str(exc)}"
            ) from exc

    # Calculate the average from all saved evaluations.
    # Unanswered questions are excluded.
    saved_evaluations = (
        db.query(AnswerEvaluation)
        .join(
            Answer,
            AnswerEvaluation.answer_id == Answer.answer_id
        )
        .join(
            Question,
            Answer.question_id == Question.question_id
        )
        .filter(
            Question.interview_id == interview_id
        )
        .all()
    )

    scores = [
        item.score
        for item in saved_evaluations
    ]

    average_score = (
        round(mean(scores), 2)
        if scores
        else None
    )

    return {
        "interview_id": interview_id,
        "submitted_answers": submitted_count,
        "newly_evaluated": evaluated_count,
        "previously_evaluated": skipped_count,
        "average_score": average_score,
        "evaluated_answers": len(scores)
    }
