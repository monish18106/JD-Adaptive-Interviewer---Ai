
import time
from pathlib import Path

from moonshine_voice import MicTranscriber, ModelArch


MODEL_DIR = (
    Path(__file__).resolve().parent
    / "ai"
    / "moonshine"
    / "moonshine-medium-en"
)

print("Loading Moonshine Medium with strict VAD filtering...")

if not MODEL_DIR.exists():
    raise FileNotFoundError(f"Model not found: {MODEL_DIR}")

mic = (
    MicTranscriber()
    .models_from(str(MODEL_DIR))
    .model_arch(ModelArch.MEDIUM_STREAMING)
    .options({
        "vad_threshold": 0.75,
        "vad_window_duration": 0.6,
    })
    .on_text(
        lambda text: print(
            f"\rLive: {text}",
            end="",
            flush=True
        )
    )
    .on_line(
        lambda line: print(
            f"\nFinal Sentence: {line.text}",
            flush=True
        )
    )
)

try:
    print("Loading local model...")
    start_time = time.perf_counter()

    mic.load()

    load_time = time.perf_counter() - start_time
    print(f"Model loaded in {load_time:.2f} seconds.")

    mic.start()

    print(
        "\nListening (Strict VAD active). "
        "Speak into your microphone or stay silent to test.\n"
    )

    while True:
        time.sleep(0.1)

except KeyboardInterrupt:
    print("\nStopping transcription...")

finally:
    mic.stop()
    print("Moonshine test stopped.")
