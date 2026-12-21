
import time
import wave
from array import array

from app.speech.moonshine_service import MoonshineService


AUDIO_PATH = r"D:\inno2\audio\speech_450744edd87844a298f45e239be6a27f.wav"

CHUNK_DURATION = 0.1


def main():
    service = MoonshineService()

    try:
        with wave.open(AUDIO_PATH, "rb") as wav:
            channels = wav.getnchannels()
            sample_width = wav.getsampwidth()
            sample_rate = wav.getframerate()

            if channels != 1:
                raise ValueError("Audio must be mono.")

            if sample_width != 2:
                raise ValueError("Audio must use 16-bit PCM.")

            frames_per_chunk = int(sample_rate * CHUNK_DURATION)

            print("Starting Moonshine...")
            service.start()

            print("Processing audio...")

            while True:
                raw_data = wav.readframes(frames_per_chunk)

                if not raw_data:
                    break

                samples = array("h")
                samples.frombytes(raw_data)

                audio_data = [
                    sample / 32768.0
                    for sample in samples
                ]

                service.add_audio(audio_data, sample_rate)

                time.sleep(len(audio_data) / sample_rate)

        # Give the streaming model time to process the final audio.
        time.sleep(1.5)

        print("\nStopping transcription...")
        service.stop()

        result = service.get_state()

        print("\n========== TRANSCRIPTION ==========")

        for segment in result["final_segments"]:
            print(segment)

        if result["partial_text"]:
            print("Remaining partial:", result["partial_text"])

        if not result["final_segments"] and not result["partial_text"]:
            print("No transcript received.")

        print("===================================")

    finally:
        service.close()


if __name__ == "__main__":
    main()
