# required imports

from sqlalchemy import (
    Column, Integer, Text, Float,
    ForeignKey, DateTime, JSON
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base


class Report(Base):
    __tablename__ = "reports"

    report_id = Column(Integer, primary_key=True, index=True)

    interview_id = Column(
        Integer,
        ForeignKey("interviews.interview_id"),
        unique=True,
        nullable=False
    )

    overall_score = Column(Float, nullable=True)
    feedback = Column(Text, nullable=True)

    strengths = Column(JSON, nullable=True)
    weaknesses = Column(JSON, nullable=True)
    suggestions = Column(JSON, nullable=True)

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now()
    )

    interview = relationship(
        "Interview",
        back_populates="report"
    )
