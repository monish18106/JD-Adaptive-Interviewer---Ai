# required imports

from sqlalchemy import (
    Column,
    Integer,
    Text,
    Float,
    String,
    ForeignKey,
    DateTime
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base


class Answer(Base):
    __tablename__ = "answers"

    answer_id = Column(
        Integer,
        primary_key=True,
        index=True
    )

    question_id = Column(
        Integer,
        ForeignKey("questions.question_id"),
        unique=True,
        nullable=False
    )

    transcript = Column(Text, nullable=True)

    audio_path = Column(String(500), nullable=True)

    answer_score = Column(Float, nullable=True)

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now()
    )

    question = relationship(
        "Question",
        back_populates="answer"
    )

    evaluation = relationship(
        "AnswerEvaluation",
        back_populates="answer",
        uselist=False,
        cascade="all, delete-orphan"
    )