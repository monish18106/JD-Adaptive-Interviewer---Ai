
import asyncio
import contextlib
import sys
from array import array

from fastapi import (
    APIRouter,
    HTTPException,
    WebSocket,
    WebSocketDisconnect
)
from pydantic import BaseModel, Field

from app.speech.piper_service import generate_speech
from app.speech.moonshine_service import MoonshineService


router = APIRouter(
    prefix="/speech",
    tags=["Speech"]
)


class SpeechRequest(BaseModel):
    text: str = Field(
        min_length=1,
        max_length=5000
    )


@router.post("/generate")
def generate_interviewer_speech(request: SpeechRequest):

    try:
        result = generate_speech(request.text)

        return {
            "status": "success",
            "text": request.text.strip(),
            "filename": result["filename"],
            "audio_url": f"/audio/{result['filename']}",
            "format": "wav"
        }

    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail=str(error)
        )

    except FileNotFoundError as error:
        raise HTTPException(
            status_code=500,
            detail=str(error)
        )

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Speech generation failed: {str(error)}"
        )


@router.websocket("/stream")
async def speech_stream(websocket: WebSocket):

    await websocket.accept()

    service = MoonshineService()
    update_task = None

    try:
        # Load and start Moonshine.
        service.start()

        await websocket.send_json({
            "type": "ready",
            "message": "Moonshine transcription is ready.",
            "sample_rate": 16000,
            "audio_format": "float32"
        })

        async def send_transcription_updates():

            last_partial = ""
            final_count = 0

            while True:

                state = service.get_state()

                # Send newly finalized speech segments.
                final_segments = state["final_segments"]

                while final_count < len(final_segments):

                    text = final_segments[final_count]
                    final_count += 1

                    await websocket.send_json({
                        "type": "final",
                        "text": text
                    })

                # Send updated partial transcription.
                partial = state["partial_text"]

                if partial != last_partial:

                    last_partial = partial

                    await websocket.send_json({
                        "type": "partial",
                        "text": partial
                    })

                await asyncio.sleep(0.1)

        update_task = asyncio.create_task(
            send_transcription_updates()
        )

        # Receive browser audio.
        while True:

            audio_bytes = await websocket.receive_bytes()

            if len(audio_bytes) == 0:
                continue

            if len(audio_bytes) % 4 != 0:
                await websocket.send_json({
                    "type": "error",
                    "message": "Invalid float32 audio packet."
                })
                continue

            # Convert little-endian float32 bytes to Python floats.
            samples = array("f")
            samples.frombytes(audio_bytes)

            if sys.byteorder != "little":
                samples.byteswap()

            audio_data = samples.tolist()

            # Send audio to Moonshine.
            service.add_audio(
                audio_data,
                sample_rate=16000
            )

    except WebSocketDisconnect:
        print("Moonshine WebSocket disconnected.")

    except Exception as error:
        print(f"Moonshine WebSocket error: {error}")

        with contextlib.suppress(Exception):
            await websocket.send_json({
                "type": "error",
                "message": str(error)
            })

    finally:

        if update_task:
            update_task.cancel()

            with contextlib.suppress(asyncio.CancelledError):
                await update_task

        service.close()
