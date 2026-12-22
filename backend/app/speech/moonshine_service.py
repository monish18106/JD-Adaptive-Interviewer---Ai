
from pathlib import Path
from threading import Lock
from typing import Callable, Optional

from moonshine_voice import (
    ModelArch,
    Transcriber,
    TranscriptEventListener,
)


BACKEND_DIR = Path(__file__).resolve().parents[2]

MOONSHINE_DIR = BACKEND_DIR / "ai" / "moonshine"
MODEL_DIR = MOONSHINE_DIR / "moonshine-medium-en"


def find_model_dir() -> Path:
    """Prefer the complete model downloaded by the Moonshine CLI."""
    model_root = MOONSHINE_DIR / "download.moonshine.ai" / "model" / "medium-streaming-en"
    cached_models = sorted(model_root.glob("quantized_*"), reverse=True)
    for candidate in cached_models:
        if (candidate / "tokenizer.bin").is_file():
            return candidate
    return MODEL_DIR


class MoonshineListener(TranscriptEventListener):
    """
    Receives Moonshine streaming transcription events.
    """

    def __init__(
        self,
        on_partial: Optional[Callable] = None,
        on_final: Optional[Callable] = None,
    ):
        super().__init__()
        self.on_partial = on_partial
        self.on_final = on_final

    def on_line_started(self, event):
        pass

    def on_line_text_changed(self, event):
        if self.on_partial:
            self.on_partial(event.line.text)

    def on_line_completed(self, event):
        text = event.line.text.strip()

        if text and self.on_final:
            self.on_final(text)


class MoonshineService:
    """
    Local Moonshine Medium Streaming service.

    Accepts mono float32 PCM audio chunks from an external
    source, such as a browser microphone WebSocket.
    """

    def __init__(self):
        self.transcriber = None
        self.listener = None
        self.loaded = False
        self.running = False
        self.lock = Lock()

        self.latest_partial = ""
        self.final_segments = []

    def load(self):
        if self.loaded:
            return

        model_dir = find_model_dir()
        if not (model_dir / "tokenizer.bin").is_file():
            raise FileNotFoundError(
                f"Moonshine model is incomplete or missing: {model_dir}"
            )

        self.transcriber = Transcriber(
            model_path=str(model_dir),
            model_arch=ModelArch.MEDIUM_STREAMING,
            options={
                "vad_threshold": 0.75,
                "vad_window_duration": 0.6,
            },
        )

        self.listener = MoonshineListener(
            on_partial=self._handle_partial,
            on_final=self._handle_final,
        )

        self.transcriber.add_listener(self.listener)

        self.loaded = True

    def start(self):
        if not self.loaded:
            self.load()

        if self.running:
            return

        self.latest_partial = ""
        self.final_segments = []

        self.transcriber.start()
        self.running = True

    def add_audio(self, audio_data, sample_rate: int):
        """
        Add one mono float32 PCM audio chunk.

        audio_data values must be between -1.0 and 1.0.
        """

        if not self.running:
            raise RuntimeError(
                "Moonshine transcription is not running."
            )

        self.transcriber.add_audio(
            audio_data,
            sample_rate
        )

    def _handle_partial(self, text: str):
        with self.lock:
            self.latest_partial = text

    def _handle_final(self, text: str):
        with self.lock:
            self.final_segments.append(text)
            self.latest_partial = ""

    def get_state(self):
        with self.lock:
            return {
                "partial_text": self.latest_partial,
                "final_segments": list(self.final_segments),
            }

    def stop(self):
        if self.running:
            self.transcriber.stop()
            self.running = False

    def close(self):
        self.stop()

        if self.transcriber:
            self.transcriber.close()
            self.transcriber = None

        self.listener = None
        self.loaded = False
