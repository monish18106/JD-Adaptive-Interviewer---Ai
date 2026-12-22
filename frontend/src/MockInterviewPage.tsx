import { useEffect, useRef, useState } from 'react'
import { BriefcaseBusiness, Check, Mic2 } from 'lucide-react'
import { Button } from 'pixel-retroui'
import { useLocation } from 'react-router-dom'
import CampusSidebar from './CampusSidebar'
import './mock-interview.css'
import { api, type InterviewTurn, type Question } from './api'

const VOICE_ACTIVITY_THRESHOLD = 0.035
const END_OF_ANSWER_SILENCE_MS = 3000
const NO_AUDIO_PROMPTS = [
  "I couldn't hear an answer that time. Let's try the question again.",
  "I didn't catch what you said. I'll ask that one once more.",
  "It sounds like your mic was quiet. Let's give that question another try.",
  "I missed your answer there. Take your time, and I'll repeat the question.",
  "I couldn't make out a response. Let's hear the question again.",
]

function Waveform({ levels, isRecording }: { levels: number[]; isRecording: boolean }) {
  return <div className={`interview-waveform ${isRecording ? 'is-live' : ''}`} aria-label={isRecording ? 'Live microphone audio waveform' : 'Audio input waveform'} role="img">{levels.map((height, i) => <i key={i} style={{ height }} />)}</div>
}

function TranscriptDisplay({ text, isRecording }: { text: string; isRecording: boolean }) {
  const [displayedText, setDisplayedText] = useState('')
  const displayedTextRef = useRef('')

  useEffect(() => {
    let sharedLength = 0
    while (sharedLength < displayedTextRef.current.length && sharedLength < text.length && displayedTextRef.current[sharedLength] === text[sharedLength]) sharedLength += 1
    if (sharedLength !== displayedTextRef.current.length) {
      displayedTextRef.current = displayedTextRef.current.slice(0, sharedLength)
      setDisplayedText(displayedTextRef.current)
    }

    if (sharedLength >= text.length) return
    const timer = window.setInterval(() => {
      const remaining = text.slice(displayedTextRef.current.length)
      const nextWord = remaining.match(/^\s*\S+/)?.[0] || remaining[0]
      if (!nextWord) {
        window.clearInterval(timer)
        return
      }
      displayedTextRef.current += nextWord
      setDisplayedText(displayedTextRef.current)
      if (displayedTextRef.current.length >= text.length) window.clearInterval(timer)
    }, 85)
    return () => window.clearInterval(timer)
  }, [text])

  const placeholder = isRecording ? 'Listening for your answer…' : 'Your spoken text will appear here.'
  return <p className={`interview-transcript-text ${displayedText ? 'has-transcript' : 'is-placeholder'}`} aria-live="polite"><span>{displayedText || placeholder}</span><i className="interview-transcript-cursor" aria-hidden="true" /></p>
}

export default function MockInterviewPage() {
  const location = useLocation()
  const setup = location.state as { role?: string; interviewId?: number } | null
  const [question, setQuestion] = useState<Question | null>(null)
  const [interviewerMessage, setInterviewerMessage] = useState('')
  const [questionNumber, setQuestionNumber] = useState(1)
  const [totalQuestions, setTotalQuestions] = useState(0)
  const [answer, setAnswer] = useState('')
  const [apiError, setApiError] = useState('')
  const [busy, setBusy] = useState(false)
  const [finished, setFinished] = useState(false)
  const [isRecording, setIsRecording] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [recordingError, setRecordingError] = useState('')
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null)
  const [waveLevels, setWaveLevels] = useState(() => [8, 12, 7, 16, 23, 13, 28, 40, 31, 48, 24, 38, 55, 34, 23, 42, 28, 18, 31, 14, 21, 9, 16, 8, 12, 6])
  const answerRef = useRef('')
  const lastNoAudioPromptRef = useRef('')
  const autoSubmittingRef = useRef(false)
  const autoAdvanceRef = useRef<() => void>(() => {})
  const recorderRef = useRef<MediaRecorder | null>(null)
  const speechSocketRef = useRef<WebSocket | null>(null)
  const speechProcessorRef = useRef<ScriptProcessorNode | null>(null)
  const finalTranscriptRef = useRef('')
  const streamRef = useRef<MediaStream | null>(null)
  const audioContextRef = useRef<AudioContext | null>(null)
  const animationFrameRef = useRef<number | null>(null)
  const audioChunksRef = useRef<BlobPart[]>([])
  const recordedAudioUrlRef = useRef<string | null>(null)
  const currentQuestion = question?.question_text || ''
  const updateAnswer = (value: string) => { answerRef.current = value; setAnswer(value) }

  useEffect(() => {
    if (!setup?.interviewId) { setApiError('Open this page from a saved interview. Start a new interview to generate questions.'); return }
    let active = true
    api<InterviewTurn>(`/interviews/${setup.interviewId}/start`, { method: 'POST' }).then((result) => {
      if (!active) return
      setQuestion(result.current_question); setInterviewerMessage(result.interviewer_message); setQuestionNumber(result.current_question?.question_number || 1); setTotalQuestions(result.total_questions); setFinished(result.status === 'completed')
    }).catch((reason) => active && setApiError(reason instanceof Error ? reason.message : 'Could not start interview'))
    return () => { active = false }
  }, [setup?.interviewId])

  useEffect(() => {
    if (!isRecording) return
    const timer = window.setInterval(() => setSeconds((value) => value + 1), 1000)
    return () => window.clearInterval(timer)
  }, [isRecording])

  useEffect(() => () => {
    if (animationFrameRef.current !== null) window.cancelAnimationFrame(animationFrameRef.current)
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.onstop = null
      recorderRef.current.stop()
    }
    speechProcessorRef.current?.disconnect()
    speechSocketRef.current?.close()
    streamRef.current?.getTracks().forEach((track) => track.stop())
    void audioContextRef.current?.close()
    if (recordedAudioUrlRef.current) URL.revokeObjectURL(recordedAudioUrlRef.current)
  }, [])

  const stopRecording = async () => {
    if (animationFrameRef.current !== null) {
      window.cancelAnimationFrame(animationFrameRef.current)
      animationFrameRef.current = null
    }
    const recorder = recorderRef.current
    if (recorder && recorder.state !== 'inactive') recorder.stop()
    speechProcessorRef.current?.disconnect()
    speechProcessorRef.current = null
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    if (audioContextRef.current) {
      void audioContextRef.current.close()
      audioContextRef.current = null
    }
    await new Promise((resolve) => window.setTimeout(resolve, 400))
    speechSocketRef.current?.close()
    speechSocketRef.current = null
    setIsRecording(false)
  }

  const startRecording = async () => {
    setRecordingError('')
    setApiError('')
    autoSubmittingRef.current = false
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setRecordingError('This browser does not support microphone recording.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const recorder = new MediaRecorder(stream)
      streamRef.current = stream
      recorderRef.current = recorder
      audioChunksRef.current = []
      setSeconds(0)
      setWaveLevels(Array.from({ length: 26 }, () => 5))
      if (recordedAudioUrlRef.current) {
        URL.revokeObjectURL(recordedAudioUrlRef.current)
        recordedAudioUrlRef.current = null
        setRecordedAudioUrl(null)
      }
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) audioChunksRef.current.push(event.data)
      }
      recorder.onstop = () => {
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' })
        if (blob.size > 0) {
          const url = URL.createObjectURL(blob)
          recordedAudioUrlRef.current = url
          setRecordedAudioUrl(url)
        }
      }

      if (window.AudioContext) {
        const baseUrl = import.meta.env.VITE_API_URL || 'http://localhost:8000'
        const socketUrl = `${baseUrl.replace(/^http/, 'ws')}/speech/stream`
        const socket = new WebSocket(socketUrl)
        speechSocketRef.current = socket
        const ready = await new Promise<boolean>((resolve) => {
          const timeout = window.setTimeout(() => resolve(false), 30000)
          socket.onmessage = (event) => {
            let message: { type?: string; text?: string; message?: string }
            try { message = JSON.parse(String(event.data)) } catch { return }
            if (message.type === 'ready') { window.clearTimeout(timeout); resolve(true) }
            else if (message.type === 'error') { window.clearTimeout(timeout); setRecordingError(message.message || 'Speech transcription failed'); resolve(false) }
          }
          socket.onerror = () => { window.clearTimeout(timeout); resolve(false) }
          socket.onclose = () => { window.clearTimeout(timeout) }
        })
        if (!ready) throw new Error('Could not connect to live speech transcription.')
        socket.onmessage = (event) => {
          let message: { type?: string; text?: string }
          try { message = JSON.parse(String(event.data)) } catch { return }
          if (message.type === 'partial') updateAnswer(`${finalTranscriptRef.current} ${message.text || ''}`.trim())
          if (message.type === 'final' && message.text?.trim()) {
            finalTranscriptRef.current = `${finalTranscriptRef.current} ${message.text.trim()}`.trim()
            updateAnswer(finalTranscriptRef.current)
          }
        }
        finalTranscriptRef.current = ''
        updateAnswer('')
        const context = new AudioContext({ sampleRate: 16000 })
        const analyser = context.createAnalyser()
        analyser.fftSize = 128
        const source = context.createMediaStreamSource(stream)
        source.connect(analyser)
        const processor = context.createScriptProcessor(4096, 1, 1)
        processor.onaudioprocess = (event) => {
          if (socket.readyState !== WebSocket.OPEN) return
          const samples = new Float32Array(event.inputBuffer.getChannelData(0))
          socket.send(samples.buffer)
          event.outputBuffer.getChannelData(0).fill(0)
        }
        source.connect(processor)
        processor.connect(context.destination)
        speechProcessorRef.current = processor
        audioContextRef.current = context
        const frequencyData = new Uint8Array(analyser.frequencyBinCount)
        const timeData = new Uint8Array(analyser.fftSize)
        let speechDetected = false
        let lastVoiceAt = 0
        const updateWaveform = () => {
          analyser.getByteTimeDomainData(timeData)
          const rms = Math.sqrt(timeData.reduce((sum, value) => sum + ((value - 128) / 128) ** 2, 0) / timeData.length)
          const now = performance.now()
          if (rms >= VOICE_ACTIVITY_THRESHOLD) {
            speechDetected = true
            lastVoiceAt = now
          } else if (speechDetected && now - lastVoiceAt >= END_OF_ANSWER_SILENCE_MS) {
            animationFrameRef.current = null
            autoAdvanceRef.current()
            return
          }
          analyser.getByteFrequencyData(frequencyData)
          const barCount = 26
          const nextLevels = Array.from({ length: barCount }, (_, index) => {
            const start = Math.floor(index * frequencyData.length / barCount)
            const end = Math.max(start + 1, Math.floor((index + 1) * frequencyData.length / barCount))
            const average = frequencyData.slice(start, end).reduce((sum, value) => sum + value, 0) / (end - start)
            return Math.max(5, Math.round(5 + average * 0.58))
          })
          setWaveLevels(nextLevels)
          animationFrameRef.current = window.requestAnimationFrame(updateWaveform)
        }
        updateWaveform()
      }

      recorder.start(200)
      setIsRecording(true)
    } catch (error) {
      const name = error instanceof DOMException ? error.name : ''
      setRecordingError(name === 'NotAllowedError' ? 'Microphone access was blocked. Allow microphone access in your browser and try again.' : name === 'NotFoundError' ? 'No microphone was found. Connect a microphone and try again.' : 'Could not start microphone recording. Check your browser permissions and try again.')
      streamRef.current?.getTracks().forEach((track) => track.stop())
      streamRef.current = null
      speechProcessorRef.current?.disconnect()
      speechProcessorRef.current = null
      speechSocketRef.current?.close()
      speechSocketRef.current = null
      if (audioContextRef.current) {
        void audioContextRef.current.close()
        audioContextRef.current = null
      }
    }
  }

  const speakText = async (text: string) => {
    if (!text.trim()) return
    try {
      const result = await api<{ audio_url: string }>('/speech/generate', { method: 'POST', body: JSON.stringify({ text }) })
      const audio = new Audio()
      audio.crossOrigin = 'anonymous'
      audio.src = `${import.meta.env.VITE_API_URL || 'http://localhost:8000'}${result.audio_url}`
      await new Promise<void>((resolve, reject) => {
        audio.onended = () => resolve()
        audio.onerror = () => reject(new Error('Question audio could not be played'))
        void audio.play().catch(reject)
      })
    } catch {
      if ('speechSynthesis' in window) {
        await new Promise<void>((resolve) => {
          window.speechSynthesis.cancel()
          const utterance = new SpeechSynthesisUtterance(text)
          utterance.onend = () => resolve()
          utterance.onerror = () => resolve()
          window.speechSynthesis.speak(utterance)
        })
      }
    }
  }

  const replayQuestion = async () => {
    await speakText(currentQuestion)
  }

  const nextQuestion = async () => {
    const submittedAnswer = answerRef.current.trim()
    if (!setup?.interviewId || !question || !submittedAnswer) { setApiError('I did not catch a spoken answer. Please try again.'); return false }
    if (isRecording) await stopRecording()
    setBusy(true); setApiError('')
    try {
      const result = await api<InterviewTurn>(`/interviews/${setup.interviewId}/answer`, { method: 'POST', body: JSON.stringify({ question_id: question.question_id, answer_text: submittedAnswer }) })
      setQuestion(result.current_question); setInterviewerMessage(result.interviewer_message); setQuestionNumber(result.current_question?.question_number || totalQuestions); setTotalQuestions(result.total_questions); updateAnswer(''); finalTranscriptRef.current = ''; setSeconds(0); setFinished(result.status === 'completed')
      return true
    } catch (reason) { setApiError(reason instanceof Error ? reason.message : 'Could not save answer'); return false }
    finally { setBusy(false) }
  }

  autoAdvanceRef.current = () => {
    if (autoSubmittingRef.current) return
    autoSubmittingRef.current = true
    void (async () => {
      await stopRecording()
      await new Promise((resolve) => window.setTimeout(resolve, 500))
      if (!answerRef.current.trim()) {
        const alternatives = NO_AUDIO_PROMPTS.filter((prompt) => prompt !== lastNoAudioPromptRef.current)
        const prompt = alternatives[Math.floor(Math.random() * alternatives.length)]
        lastNoAudioPromptRef.current = prompt
        setApiError(prompt)
        await speakText(prompt)
        setApiError('')
        await replayQuestion()
        await startRecording()
        return
      }
      const saved = await nextQuestion()
      if (!saved && !finished) {
        await replayQuestion()
        await startRecording()
      }
    })()
  }

  useEffect(() => {
    if (!question || finished) return
    let cancelled = false
    void (async () => {
      await speakText(interviewerMessage)
      if (cancelled) return
      await replayQuestion()
      if (!cancelled) await startRecording()
    })()
    return () => { cancelled = true }
  }, [question?.question_id, finished])

  const timeLabel = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`

  return <div className="interview-page">
    <CampusSidebar active="interview" />

    <main className="interview-main">
      <header className="interview-topbar">
        <div className="interview-title"><BriefcaseBusiness size={24} /><h1>Mock Interview ({setup?.role || 'Data Scientist'})</h1></div>
        <div className="interview-progress-wrap"><span>Question {String(questionNumber).padStart(2, '0')} / {totalQuestions || '…'}</span><div className="interview-progress" style={{ gridTemplateColumns: `repeat(${Math.max(totalQuestions, 1)}, 1fr)` }} aria-label={`${questionNumber} of ${totalQuestions} questions`} role="progressbar" aria-valuemin={0} aria-valuemax={totalQuestions} aria-valuenow={questionNumber}>{Array.from({ length: totalQuestions }, (_, i) => <i className={i < questionNumber ? 'is-filled' : ''} key={i} />)}</div></div>
      </header>

      <section className="interview-question-stage" aria-label="Current interview question">
        <div className="interview-avatar-card"><div className="interview-avatar"><svg className="interview-bot-art" viewBox="0 0 180 180" role="img" aria-label="Friendly pixel art AI robot interviewer"><rect width="180" height="180" fill="#d8d3ff"/><path d="M90 7v20" stroke="#172554" strokeWidth="5"/><rect x="82" y="1" width="16" height="13" fill="#70f0a6" stroke="#172554" strokeWidth="4"/><rect x="22" y="62" width="19" height="35" fill="#c8c8eb" stroke="#172554" strokeWidth="5"/><rect x="139" y="62" width="19" height="35" fill="#c8c8eb" stroke="#172554" strokeWidth="5"/><path d="M51 31h77l14 14v58l-14 14H51l-14-14V45z" fill="#f6f4ee" stroke="#172554" strokeWidth="6" strokeLinejoin="miter"/><rect x="50" y="49" width="79" height="52" fill="#101b53" stroke="#3448a5" strokeWidth="3"/><rect x="66" y="67" width="9" height="13" fill="#5df4ef"/><rect x="104" y="67" width="9" height="13" fill="#5df4ef"/><path d="M76 87h7v5h14v-5h7" fill="none" stroke="#5df4ef" strokeWidth="5" strokeLinejoin="miter"/><path d="M58 123h65l24 20v37H34v-37z" fill="#4764c2" stroke="#172554" strokeWidth="6" strokeLinejoin="miter"/><path d="M74 124h31l13 18-28 31-28-31z" fill="#fff9ef" stroke="#172554" strokeWidth="4"/><path d="m89 142-8 8 8 18 9-18z" fill="#fa725f" stroke="#172554" strokeWidth="3"/><rect x="26" y="145" width="12" height="23" fill="#fff9ef" stroke="#172554" strokeWidth="4"/><rect x="142" y="145" width="12" height="23" fill="#fff9ef" stroke="#172554" strokeWidth="4"/></svg></div><span className="interview-avatar-label"><span className="interview-online-dot" /> AI Interviewer</span></div>
        <div className="interview-question-content"><div className="interview-question-bubble"><span className="interview-question-number">Q{String(questionNumber).padStart(2, '0')}.</span><p>{apiError || currentQuestion || (finished ? 'Interview complete. Your answers were saved and the report is being prepared.' : 'Loading your question…')}</p></div></div>
        <div className="interview-plant" aria-hidden="true"><span>✦</span><i /><b /></div>
      </section>

      <section className="interview-response" aria-label="Your response">
        <h2 className="interview-response-heading"><Mic2 size={17} /> Hands-free voice interview</h2>
        <div className="interview-voice-panel"><Waveform levels={waveLevels} isRecording={isRecording} /><div className={`interview-timer ${isRecording ? 'is-recording' : ''}`}><span />{timeLabel}</div>{recordedAudioUrl && <audio className="interview-audio-playback" controls src={recordedAudioUrl} aria-label="Recorded answer playback" />}</div>
        {!finished && <p className="interview-voice-status" role="status">{busy ? 'Saving your answer…' : isRecording ? answer ? 'Answer detected. Pause for three seconds to continue.' : 'Listening for your answer…' : 'Preparing the next question…'}</p>}
        {recordingError && <p className="interview-recording-error" role="status">{recordingError}</p>}
        {!finished && <div className="interview-transcript"><span>LIVE TRANSCRIPT</span><TranscriptDisplay text={answer} isRecording={isRecording} /></div>}
        {apiError && <p role="alert">{apiError}</p>}
        {finished && <Button bg="#70F0A6" textColor="#172554" borderColor="#172554" shadow="#172554" className="interview-next" onClick={() => window.location.href = '/history'}>View interview history <Check size={18} /></Button>}
      </section>
    </main>
  </div>
}
