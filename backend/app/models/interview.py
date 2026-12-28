# required imports

from sqlalchemy import Column, Integer, String, Text, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base


class Interview(Base):
    __tablename__ = "interviews"

    interview_id = Column(Integer, primary_key=True, index=True)

    user_id = Column(
        Integer,
        ForeignKey("users.user_id"),
        nullable=False
    )

    job_role = Column(String(150), nullable=True)
    job_description = Column(Text, nullable=False)

    interview_date = Column(
        DateTime(timezone=True),
        server_default=func.now()
    )

    status = Column(
        String(30),
        default="created",
        nullable=False
    )

    user = relationship("User", back_populates="interviews")

    questions = relationship(
        "Question",
        back_populates="interview",
        cascade="all, delete-orphan"
    )

    report = relationship(
        "Report",
        back_populates="interview",
        uselist=False,
        cascade="all, delete-orphan"
    )
