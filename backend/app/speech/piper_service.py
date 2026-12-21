
from pathlib import Path
from functools import lru_cache
import wave
import uuid

from piper_tts import PiperVoice, SynthesisConfig


# Project directories
BACKEND_DIR = Path(__file__).resolve().parents[2]
PROJECT_DIR = BACKEND_DIR.parent

VOICE_MODEL_PATH = (
    BACKEND_DIR
    / "ai"
    / "voices"
    / "en_US-lessac-medium.onnx"
)

AUDIO_DIR = PROJECT_DIR / "audio"


@lru_cache(maxsize=1)
def load_piper_voice():
    """
    Load Piper voice once and reuse it.
    """

    if not VOICE_MODEL_PATH.exists():
        raise FileNotFoundError(
            f"Piper voice model not found: {VOICE_MODEL_PATH}"
        )

    return PiperVoice.load(str(VOICE_MODEL_PATH))


def generate_speech(text: str) -> dict:
    """
    Convert text into a WAV audio file using Piper TTS.
    """

    if not text or not text.strip():
        raise ValueError("Text cannot be empty")

    AUDIO_DIR.mkdir(parents=True, exist_ok=True)

    voice = load_piper_voice()

    filename = f"speech_{uuid.uuid4().hex}.wav"
    output_path = AUDIO_DIR / filename

    with wave.open(str(output_path), "wb") as wav_file:
        syn_config = SynthesisConfig(
            length_scale=1.08
        )

        voice.synthesize_wav(
            text.strip(),
            wav_file,
            syn_config=syn_config
        )

    return {
        "filename": filename,
        "audio_path": str(output_path),
        "format": "wav"
    }
