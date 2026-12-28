# required imports
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.routes.dashboard import router as dashboard_router
from app.routes.auth import router as auth_router
from app.routes.interviews import router as interviews_router
from app.routes.speech import router as speech_router

from app.database import init_db
from app.speech.piper_service import AUDIO_DIR


# Create audio directory if it does not exist
AUDIO_DIR.mkdir(parents=True, exist_ok=True)


app = FastAPI(
    title="Campus Placement Interview Simulator",
    description="AI-powered campus placement preparation system",
    version="1.0.0"
)


# API routers
app.include_router(dashboard_router)
app.include_router(interviews_router)
app.include_router(auth_router)
app.include_router(speech_router)


# Serve generated audio files
app.mount(
    "/audio",
    StaticFiles(directory=str(AUDIO_DIR)),
    name="audio"
)


# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def startup():
    init_db()


@app.get("/")
def root():
    return {
        "message": "Campus Placement Simulator API is running"
    }


@app.get("/health")
def health_check():
    return {
        "status": "healthy"
    }
