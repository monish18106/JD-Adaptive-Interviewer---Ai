# required imports

from sqlalchemy import (
    Column,
    Integer,
    String,
    Text,
    ForeignKey,
    JSON,
    UniqueConstraint
)
from sqlalchemy.orm import relationship

from app.database import Base


class Question(Base):
    __tablename__ = "questions"

    __table_args__ = (
        UniqueConstraint(
            "interview_id",
            "question_number",
            name="uq_interview_question_number"
        ),
    )

    question_id = Column(
        Integer,
        primary_key=True,
        index=True
    )

    interview_id = Column(
        Integer,
        ForeignKey("interviews.interview_id"),
        nullable=False
    )

    question_number = Column(
        Integer,
        nullable=False
    )

    question_text = Column(
        Text,
        nullable=False
    )

    category = Column(String(100))

    difficulty = Column(String(50))

    evaluation_criteria = Column(
        JSON,
        nullable=True
    )

    interview = relationship(
        "Interview",
        back_populates="questions"
    )

    answer = relationship(
        "Answer",
        back_populates="question",
        uselist=False,
        cascade="all, delete-orphan"
    )
