
const API_URL = "http://127.0.0.1:8000";

// ==========================================
// APPLICATION STATE
// ==========================================

let currentInterviewId = null;
let currentQuestionId = null;

let micStream = null;
let audioContext = null;
let audioSource = null;
let audioProcessor = null;
let micSocket = null;

let finalTranscript = "";
let microphoneRunning = false;

// ==========================================
// DOM ELEMENTS
// ==========================================

const loginSection = document.getElementById("loginSection");
const registerSection = document.getElementById("registerSection");
const dashboardSection = document.getElementById("dashboardSection");

const interviewSetup = document.getElementById("interviewSetup");
const interviewSession = document.getElementById("interviewSession");
const interviewCompleted = document.getElementById("interviewCompleted");

// ==========================================
// API HELPER
// ==========================================

async function apiRequest(path, options = {}) {
    const token = localStorage.getItem("access_token");

    const headers = {
        ...(options.headers || {})
    };

    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(`${API_URL}${path}`, {
        ...options,
        headers
    });

    let result;

    try {
        result = await response.json();
    } catch {
        result = {};
    }

    if (!response.ok) {
        throw new Error(
            result.detail ||
            result.message ||
            `Request failed (${response.status})`
        );
    }

    return result;
}

// ==========================================
// LOGIN / REGISTRATION NAVIGATION
// ==========================================

document.getElementById("showRegister").onclick = (event) => {
    event.preventDefault();

    loginSection.classList.add("hidden");
    registerSection.classList.remove("hidden");
};

document.getElementById("showLogin").onclick = (event) => {
    event.preventDefault();

    registerSection.classList.add("hidden");
    loginSection.classList.remove("hidden");
};

// ==========================================
// REGISTRATION
// ==========================================

document.getElementById("registerForm").onsubmit = async (event) => {
    event.preventDefault();

    const message = document.getElementById("registerMessage");

    const data = {
        name: document.getElementById("registerName").value.trim(),
        email: document.getElementById("registerEmail").value.trim(),
        password: document.getElementById("registerPassword").value
    };

    message.textContent = "Creating account...";

    try {
        await fetch(`${API_URL}/auth/register`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(data)
        }).then(async response => {
            const result = await response.json();

            if (!response.ok) {
                throw new Error(result.detail || "Registration failed");
            }

            return result;
        });

        message.textContent = "Registration successful. Please login.";

        document.getElementById("registerForm").reset();

    } catch (error) {
        message.textContent = error.message;
    }
};

// ==========================================
// LOGIN
// ==========================================

document.getElementById("loginForm").onsubmit = async (event) => {
    event.preventDefault();

    const message = document.getElementById("loginMessage");

    const data = {
        email: document.getElementById("loginEmail").value.trim(),
        password: document.getElementById("loginPassword").value
    };

    message.textContent = "Logging in...";

    try {
        const response = await fetch(`${API_URL}/auth/login`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(data)
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.detail || "Login failed");
        }

        localStorage.setItem("access_token", result.access_token);

        await loadProfile();

    } catch (error) {
        message.textContent = error.message;
    }
};

// ==========================================
// LOAD USER PROFILE
// ==========================================

async function loadProfile() {
    const token = localStorage.getItem("access_token");

    if (!token) {
        showLogin();
        return;
    }

    try {
        const user = await apiRequest("/auth/me");

        document.getElementById("studentName").textContent = user.name;

        document.getElementById("welcomeHeading").textContent =
            `Welcome, ${user.name}`;

        document.getElementById("profileName").textContent = user.name;
        document.getElementById("profileEmail").textContent = user.email;

        document.getElementById("userAvatar").textContent =
            user.name.charAt(0).toUpperCase();

        loginSection.classList.add("hidden");
        registerSection.classList.add("hidden");
        dashboardSection.classList.remove("hidden");

        await loadDashboardStats();

    } catch (error) {
        localStorage.removeItem("access_token");
        showLogin();
    }
}

function showLogin() {
    dashboardSection.classList.add("hidden");
    registerSection.classList.add("hidden");
    loginSection.classList.remove("hidden");
}

// ==========================================
// DASHBOARD NAVIGATION
// ==========================================

document.querySelectorAll(".sidebar nav a").forEach(link => {
    link.addEventListener("click", (event) => {
        event.preventDefault();

        const page = link.dataset.page;

        document.querySelectorAll(".sidebar nav a").forEach(item => {
            item.classList.remove("active");
        });

        link.classList.add("active");

        document.querySelectorAll(".page").forEach(section => {
            section.classList.add("hidden");
        });

        document.getElementById(`${page}Page`).classList.remove("hidden");
    });
});

document.getElementById("startInterviewButton").onclick = () => {
    document.querySelector('[data-page="interview"]').click();
};

// ==========================================
// LOGOUT
// ==========================================

document.getElementById("logoutButton").onclick = async () => {
    await stopMicrophone();

    localStorage.removeItem("access_token");

    currentInterviewId = null;
    currentQuestionId = null;

    showLogin();
};

// ==========================================
// DASHBOARD STATISTICS
// ==========================================

async function loadDashboardStats() {
    try {
        const stats = await apiRequest("/dashboard/stats");

        document.getElementById("totalInterviews").textContent =
            stats.total_interviews;

        document.getElementById("completedInterviews").textContent =
            stats.completed_interviews;

        document.getElementById("averageScore").textContent =
            stats.average_score === null
                ? "--"
                : `${stats.average_score}%`;

    } catch (error) {
        console.error("Dashboard statistics error:", error);
    }
}

// ==========================================
// RESET INTERVIEW UI
// ==========================================

function resetInterviewUI() {
    interviewSetup.classList.remove("hidden");
    interviewSession.classList.add("hidden");
    interviewCompleted.classList.add("hidden");

    document.getElementById("setupMessage").textContent = "";
    document.getElementById("answerMessage").textContent = "";
    document.getElementById("answerText").value = "";

    document.getElementById("liveTranscript").textContent =
        "Your spoken words will appear here...";

    document.getElementById("interviewerMessage").textContent =
        "Your interviewer will speak here.";

    document.getElementById("speechStatus").textContent =
        "Microphone is stopped.";

    document.getElementById("interviewerAudio").removeAttribute("src");
    document.getElementById("interviewProgress").value = 0;

    finalTranscript = "";
    currentInterviewId = null;
    currentQuestionId = null;
}

// ==========================================
// PROCESS JOB DESCRIPTION
// ==========================================

document.getElementById("processJDButton").onclick = async () => {
    const button = document.getElementById("processJDButton");
    const message = document.getElementById("setupMessage");

    const jobRole = document.getElementById("jobRole").value.trim();
    const jobDescription =
        document.getElementById("jobDescription").value.trim();

    if (jobRole.length < 2 || jobRole.length > 150) {
        message.textContent = "Job role must contain 2–150 characters.";
        return;
    }

    if (jobDescription.length < 50 || jobDescription.length > 30000) {
        message.textContent =
            "Job description must contain 50–30,000 characters.";
        return;
    }

    button.disabled = true;
    message.textContent = "Processing job description and generating questions...";

    try {
        const result = await apiRequest("/interviews/process-jd", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                job_role: jobRole,
                job_description: jobDescription
            })
        });

        currentInterviewId = result.interview_id;

        message.textContent =
            `Successfully generated ${result.question_count} interview questions. Starting interview...`;

        await startInterview();

    } catch (error) {
        message.textContent = error.message;
    } finally {
        button.disabled = false;
    }
};

// ==========================================
// START INTERVIEW USING LANGGRAPH
// ==========================================

async function startInterview() {
    if (!currentInterviewId) {
        throw new Error("Interview ID is missing.");
    }

    const result = await apiRequest(
        `/interviews/${currentInterviewId}/start`,
        {
            method: "POST"
        }
    );

    await handleInterviewResult(result);
}

// ==========================================
// HANDLE INTERVIEW RESPONSE
// ==========================================

async function handleInterviewResult(result) {
    document.getElementById("interviewProgress").value =
        result.progress;

    document.getElementById("progressPercentage").textContent =
        `${result.progress}%`;

    document.getElementById("questionProgress").textContent =
        `Question ${Math.min(result.answered_count + 1, 15)} of 15`;

    if (result.status === "completed" || !result.current_question) {
        await stopMicrophone();

        interviewSetup.classList.add("hidden");
        interviewSession.classList.add("hidden");
        interviewCompleted.classList.remove("hidden");

        document.getElementById("completionMessage").textContent =
            result.interviewer_message ||
            "You have completed all 15 questions.";

        await loadDashboardStats();

        return;
    }

    const question = result.current_question;

    currentQuestionId = question.question_id;

    interviewSetup.classList.add("hidden");
    interviewCompleted.classList.add("hidden");
    interviewSession.classList.remove("hidden");

    document.getElementById("currentQuestion").textContent =
        question.question_text;

    document.getElementById("interviewerMessage").textContent =
        result.interviewer_message || "Please answer the following question.";

    document.getElementById("answerText").value = "";
    document.getElementById("answerMessage").textContent = "";

    finalTranscript = "";

    document.getElementById("liveTranscript").textContent =
        "Your spoken words will appear here...";

    document.getElementById("questionProgress").textContent =
        `Question ${result.answered_count + 1} of 15`;

    // Generate and play interviewer speech.
    await speakCurrentQuestion();
}

// ==========================================
// PIPER TEXT-TO-SPEECH
// ==========================================

async function speakCurrentQuestion() {
    const button = document.getElementById("playQuestionButton");
    const audio = document.getElementById("interviewerAudio");

    const interviewerMessage =
        document.getElementById("interviewerMessage").textContent;

    const question =
        document.getElementById("currentQuestion").textContent;

    const text = `${interviewerMessage} ${question}`;

    button.disabled = true;

    try {
        const result = await apiRequest("/speech/generate", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                text: text
            })
        });

        audio.src = `${API_URL}${result.audio_url}`;

        await audio.play();

    } catch (error) {
        console.error("Piper TTS error:", error);
        document.getElementById("answerMessage").textContent =
            `Speech playback error: ${error.message}`;
    } finally {
        button.disabled = false;
    }
}

document.getElementById("playQuestionButton").onclick = async () => {
    await speakCurrentQuestion();
};

// ==========================================
// MOONSHINE MICROPHONE
// ==========================================

async function startMicrophone() {
    if (microphoneRunning) {
        return;
    }

    const status = document.getElementById("speechStatus");

    try {
        status.textContent = "Connecting to Moonshine...";

        micSocket = new WebSocket(
            "ws://127.0.0.1:8000/speech/stream"
        );

        micSocket.onmessage = handleSpeechMessage;

        await new Promise((resolve, reject) => {
            micSocket.onopen = resolve;

            micSocket.onerror = () => {
                reject(new Error("Unable to connect to speech server."));
            };
        });

        const readyMessage = await new Promise((resolve, reject) => {
            const timeout = setTimeout(() => {
                reject(new Error("Moonshine did not become ready."));
            }, 30000);

            const handler = (event) => {
                const data = JSON.parse(event.data);

                if (data.type === "ready") {
                    clearTimeout(timeout);
                    micSocket.removeEventListener("message", handler);
                    resolve(data);
                }

                if (data.type === "error") {
                    clearTimeout(timeout);
                    micSocket.removeEventListener("message", handler);
                    reject(new Error(data.message));
                }
            };

            micSocket.addEventListener("message", handler);
        });

        if (readyMessage.sample_rate !== 16000 ||
            readyMessage.audio_format !== "float32") {
            throw new Error("Unsupported Moonshine audio configuration.");
        }

        micStream = await navigator.mediaDevices.getUserMedia({
            audio: {
                channelCount: 1,
                echoCancellation: true,
                noiseSuppression: true
            }
        });

        audioContext = new AudioContext({
            sampleRate: 16000
        });

        if (audioContext.sampleRate !== 16000) {
            throw new Error(
                `Audio sample rate is ${audioContext.sampleRate} Hz. Expected 16000 Hz.`
            );
        }

        audioSource = audioContext.createMediaStreamSource(micStream);

        audioProcessor = audioContext.createScriptProcessor(
            4096,
            1,
            1
        );

        audioProcessor.onaudioprocess = (event) => {
            if (!micSocket || micSocket.readyState !== WebSocket.OPEN) {
                return;
            }

            const samples = event.inputBuffer.getChannelData(0);

            // Send Float32 PCM audio to Moonshine.
            const audioData = new Float32Array(samples);

            micSocket.send(audioData.buffer);
        };

        audioSource.connect(audioProcessor);
        audioProcessor.connect(audioContext.destination);

        microphoneRunning = true;

        document.getElementById("startMicButton").disabled = true;
        document.getElementById("stopMicButton").disabled = false;

        status.textContent = "Microphone is listening...";

    } catch (error) {
        console.error("Microphone error:", error);

        status.textContent = error.message;

        await stopMicrophone();
    }
}

// ==========================================
// HANDLE MOONSHINE TRANSCRIPT EVENTS
// ==========================================

function handleSpeechMessage(event) {
    let data;

    try {
        data = JSON.parse(event.data);
    } catch {
        return;
    }

    const liveTranscript =
        document.getElementById("liveTranscript");

    const answerText =
        document.getElementById("answerText");

    if (data.type === "partial") {
        liveTranscript.textContent =
            `${finalTranscript} ${data.text}`.trim();
    }

    if (data.type === "final") {
        if (data.text.trim()) {
            finalTranscript +=
                (finalTranscript ? " " : "") + data.text.trim();

            answerText.value = finalTranscript;
        }

        liveTranscript.textContent = finalTranscript;
    }

    if (data.type === "error") {
        console.error("Moonshine error:", data.message);

        document.getElementById("speechStatus").textContent =
            data.message;
    }
}

// ==========================================
// STOP MICROPHONE
// ==========================================

async function stopMicrophone() {
    microphoneRunning = false;

    if (audioProcessor) {
        audioProcessor.disconnect();
        audioProcessor.onaudioprocess = null;
        audioProcessor = null;
    }

    if (audioSource) {
        audioSource.disconnect();
        audioSource = null;
    }

    if (micStream) {
        micStream.getTracks().forEach(track => track.stop());
        micStream = null;
    }

    if (audioContext) {
        await audioContext.close().catch(() => {});
        audioContext = null;
    }

    if (micSocket) {
        if (micSocket.readyState === WebSocket.OPEN) {
            micSocket.close();
        }

        micSocket = null;
    }

    const startButton = document.getElementById("startMicButton");
    const stopButton = document.getElementById("stopMicButton");

    if (startButton) startButton.disabled = false;
    if (stopButton) stopButton.disabled = true;

    const status = document.getElementById("speechStatus");

    if (status) {
        status.textContent = "Microphone is stopped.";
    }
}

document.getElementById("startMicButton").onclick = startMicrophone;

document.getElementById("stopMicButton").onclick = stopMicrophone;

// ==========================================
// SUBMIT INTERVIEW ANSWER
// ==========================================

document.getElementById("submitAnswerButton").onclick = async () => {
    const button = document.getElementById("submitAnswerButton");
    const message = document.getElementById("answerMessage");

    const answerText =
        document.getElementById("answerText").value.trim();

    if (!currentInterviewId || !currentQuestionId) {
        message.textContent = "No active interview question.";
        return;
    }

    if (!answerText) {
        message.textContent = "Please provide an answer before submitting.";
        return;
    }

    button.disabled = true;
    message.textContent = "Submitting your answer...";

    try {
        await stopMicrophone();

        const result = await apiRequest(
            `/interviews/${currentInterviewId}/answer`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    question_id: currentQuestionId,
                    answer_text: answerText
                })
            }
        );

        message.textContent = "Answer submitted successfully.";

        await handleInterviewResult(result);

    } catch (error) {
        message.textContent = error.message;
    } finally {
        button.disabled = false;
    }
};

// ==========================================
// START ANOTHER INTERVIEW
// ==========================================

document.getElementById("newInterviewButton").onclick = () => {
    resetInterviewUI();

    document.getElementById("jobRole").value = "";
    document.getElementById("jobDescription").value = "";

    loadDashboardStats();
};

// ==========================================
// INITIALIZE APPLICATION
// ==========================================

resetInterviewUI();
loadProfile();
