
from typing import TypedDict

from typing_extensions import NotRequired
from sqlalchemy.orm import Session

from langchain_groq import ChatGroq
from langgraph.graph import StateGraph, START, END

from app.config import settings
from app.models.interview import Interview
from app.models.question import Question
from app.models.answer import Answer


class InterviewState(TypedDict):
    db: Session
    interview_id: int
    user_id: int
    action: str
    question_id: NotRequired[int | None]
    answer_text: NotRequired[str | None]
    result: NotRequired[dict]


def generate_transition(
    job_role: str,
    question_number: int,
    category: str,
    action: str
) -> str:
    """
    Generate a short interviewer transition.
    The LLM must not generate or modify interview questions.
    """

    fallback = (
        "Let's begin the interview."
        if action == "start"
        else "Thank you for your answer. Let's continue."
    )

    try:
        llm = ChatGroq(
            model=settings.GROQ_MODEL,
            api_key=settings.GROQ_API_KEY,
            temperature=0
        )

        response = llm.invoke(
            [
                (
                    "system",
                    "You are a professional campus placement interviewer. "
                    "Generate one short, natural transition sentence. "
                    "Do not ask a question. Do not generate interview questions. "
                    "Do not evaluate or comment on the candidate's answer. "
                    "Return only the transition sentence."
                ),
                (
                    "human",
                    f"Job role: {job_role}\n"
                    f"Question number: {question_number}\n"
                    f"Question category: {category}\n"
                    f"Action: {action}\n"
                    "Generate a brief interviewer transition."
                )
            ]
        )

        message = response.content

        if isinstance(message, str) and message.strip():
            return message.strip()

    except Exception:
        pass

    return fallback


def process_interview_turn(
    state: InterviewState
) -> InterviewState:

    db = state["db"]
    interview_id = state["interview_id"]
    user_id = state["user_id"]
    action = state["action"]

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

    questions = (
        db.query(Question)
        .filter(
            Question.interview_id == interview_id
        )
        .order_by(Question.question_number.asc())
        .all()
    )

    total_questions = len(questions)

    if total_questions == 0:
        raise ValueError(
            "This interview does not contain any questions"
        )

    answers = (
        db.query(Answer)
        .join(
            Question,
            Answer.question_id == Question.question_id
        )
        .filter(
            Question.interview_id == interview_id
        )
        .all()
    )

    answered_question_ids = {
        answer.question_id for answer in answers
    }

    # Find the first unanswered question.
    next_question = next(
        (
            question
            for question in questions
            if question.question_id not in answered_question_ids
        ),
        None
    )

    # Process a submitted answer.
    if action == "submit":

        if next_question is None:
            raise ValueError("This interview is already completed")

        submitted_question_id = state.get("question_id")
        answer_text = (state.get("answer_text") or "").strip()

        if submitted_question_id != next_question.question_id:
            raise ValueError(
                "Answer must be submitted for the current unanswered question"
            )

        if not answer_text:
            raise ValueError("Answer cannot be empty")

        answer = Answer(
            question_id=next_question.question_id,
            transcript=answer_text
        )

        try:
            db.add(answer)
            db.flush()
            db.commit()
        except Exception:
            db.rollback()
            raise

        answered_question_ids.add(next_question.question_id)

        # Find the next unanswered question after saving.
        next_question = next(
            (
                question
                for question in questions
                if question.question_id not in answered_question_ids
            ),
            None
        )

    # Reject unsupported actions.
    elif action != "start":
        raise ValueError("Unsupported interview action")

    answered_count = len(answered_question_ids)

    # Complete the interview when all questions are answered.
    if next_question is None:

        interview.status = "completed"
        db.commit()

        state["result"] = {
            "interview_id": interview_id,
            "status": "completed",
            "answered_count": answered_count,
            "total_questions": total_questions,
            "progress": 100,
            "interviewer_message": (
                f"You have completed all {total_questions} "
                "interview questions."
            ),
            "current_question": None
        }

        return state

    interview.status = "in_progress"
    db.commit()

    # Generate a transition, not a replacement question.
    transition = generate_transition(
        job_role=interview.job_role or "the selected job role",
        question_number=next_question.question_number,
        category=next_question.category or "General",
        action=action
    )

    progress = round(
        (answered_count / total_questions) * 100,
        2
    )

    state["result"] = {
        "interview_id": interview_id,
        "status": "in_progress",
        "answered_count": answered_count,
        "total_questions": total_questions,
        "progress": progress,
        "interviewer_message": transition,
        "current_question": {
            "question_id": next_question.question_id,
            "question_number": next_question.question_number,
            "question_text": next_question.question_text,
            "category": next_question.category,
            "difficulty": next_question.difficulty
        }
    }

    return state


def build_interview_graph():

    workflow = StateGraph(InterviewState)

    workflow.add_node(
        "process_interview_turn",
        process_interview_turn
    )

    workflow.add_edge(START, "process_interview_turn")
    workflow.add_edge("process_interview_turn", END)

    return workflow.compile()


interview_graph = build_interview_graph()


def run_interview_graph(
    db: Session,
    interview_id: int,
    user_id: int,
    action: str,
    question_id: int | None = None,
    answer_text: str | None = None
) -> dict:

    result = interview_graph.invoke(
        {
            "db": db,
            "interview_id": interview_id,
            "user_id": user_id,
            "action": action,
            "question_id": question_id,
            "answer_text": answer_text
        }
    )

    return result["result"]
