# required imports

from sqlalchemy import (
    Column,
    Integer,
    Float,
    Text,
    JSON,
    ForeignKey,
    DateTime
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base


class AnswerEvaluation(Base):
    __tablename__ = "answer_evaluations"

    evaluation_id = Column(
        Integer,
        primary_key=True,
        index=True
    )

    answer_id = Column(
        Integer,
        ForeignKey("answers.answer_id"),
        unique=True,
        nullable=False
    )

    score = Column(Float, nullable=False)

    rubric_scores = Column(JSON, nullable=True)

    feedback = Column(Text, nullable=True)

    strengths = Column(JSON, nullable=True)

    improvements = Column(JSON, nullable=True)

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now()
    )

    answer = relationship(
        "Answer",
        back_populates="evaluation"
    )