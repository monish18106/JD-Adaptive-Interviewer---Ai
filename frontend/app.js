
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

        await Promise.all([
            loadDashboardStats(),
            loadActiveInterviews(),
            loadInterviewHistory()
        ]);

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

        if (page === "overview") {
            loadDashboardStats();
            loadActiveInterviews();
        }

        if (page === "history") {
            loadInterviewHistory();
        }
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
// ACTIVE INTERVIEWS AND INTERVIEW HISTORY
// ==========================================

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}

function formatInterviewDate(value) {
    if (!value) return "Date unavailable";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return "Date unavailable";
    }

    return date.toLocaleString();
}

function renderActiveInterviews(interviews) {
    const container = document.getElementById("activeInterviewsContainer");

    if (!interviews || interviews.length === 0) {
        container.innerHTML = `
            <p class="empty-message">
                No active interviews. Start a new interview to begin practicing.
            </p>
        `;
        return;
    }

    container.innerHTML = interviews.map(interview => {
        const status = String(interview.status || "").toLowerCase();
        const canStart = interview.total_questions > 0;
        const startLabel = status === "in_progress" ? "Resume" : "Start";

        return `
            <div class="interview-card">
                <div class="interview-card-header">
                    <div>
                        <h3>${escapeHTML(interview.job_role || "Untitled Interview")}</h3>
                        <p class="interview-meta">
                            Interview #${interview.interview_id}
                        </p>
                        <p class="interview-meta">
                            ${escapeHTML(formatInterviewDate(interview.interview_date))}
                        </p>
                    </div>

                    <span class="interview-status status-${escapeHTML(status)}">
                        ${escapeHTML(status.replace("_", " "))}
                    </span>
                </div>

                <div class="interview-card-progress">
                    <div class="interview-card-progress-info">
                        <span>
                            ${interview.answered_count} / ${interview.total_questions} questions answered
                        </span>
                        <strong>${interview.progress}%</strong>
                    </div>
                    <progress value="${interview.progress}" max="100"></progress>
                </div>

                <div class="interview-card-actions">
                    <button
                        class="start-resume-button"
                        data-action="start"
                        data-id="${interview.interview_id}"
                        ${canStart ? "" : "disabled"}
                        title="${canStart ? "" : "This interview has no questions."}"
                    >
                        ${startLabel}
                    </button>

                    <button
                        class="close-interview-button"
                        data-action="close"
                        data-id="${interview.interview_id}"
                    >
                        Close
                    </button>
                </div>

                ${canStart ? "" : `
                    <p class="interview-meta">
                        This interview has no questions and cannot be started.
                        You can close it instead.
                    </p>
                `}
            </div>
        `;
    }).join("");
}

async function loadActiveInterviews() {
    const container = document.getElementById("activeInterviewsContainer");

    try {
        const result = await apiRequest("/dashboard/active-interviews");
        renderActiveInterviews(result.interviews || []);
    } catch (error) {
        console.error("Active interviews error:", error);
        container.innerHTML = `
            <p class="error-message">
                Unable to load active interviews: ${escapeHTML(error.message)}
            </p>
        `;
    }
}

function renderInterviewHistory(interviews) {
    const container = document.getElementById("historyInterviewsContainer");
    if (!interviews || interviews.length === 0) {
        container.innerHTML = `<p class="empty-message">No completed or closed interviews yet.</p>`;
        return;
    }
    container.innerHTML = interviews.map(interview => {
        const status = String(interview.status || "").toLowerCase();
        const hasReport = Boolean(interview.has_report ?? interview.report_available ?? interview.has_saved_report);
        const answered = Number(interview.answered_count) || 0;
        const total = Number(interview.total_questions) || 0;
        const score = interview.overall_score;
        let reportText = hasReport && score !== null && score !== undefined
            ? `Saved report · ${escapeHTML(score)}/100`
            : (status === "closed" && answered === 0 ? "Closed · Not evaluated" : (hasReport ? "Saved report available" : "Report not generated yet"));
        return `
            <div class="interview-card">
                <div class="interview-card-header"><div>
                    <h3>${escapeHTML(interview.job_role || "Untitled Interview")}</h3>
                    <p class="interview-meta">Interview #${interview.interview_id}</p>
                    <p class="interview-meta">${escapeHTML(formatInterviewDate(interview.interview_date))}</p>
                </div><span class="interview-status status-${escapeHTML(status)}">${escapeHTML(status.replace("_", " "))}</span></div>
                <div class="interview-card-progress"><div class="interview-card-progress-info">
                    <span>${answered} / ${total} questions answered</span><strong>${Number(interview.progress) || 0}%</strong>
                </div><progress value="${Number(interview.progress) || 0}" max="100"></progress></div>
                <p class="interview-score">${reportText}</p>
                <div class="interview-card-actions">
                    ${hasReport ? `<button class="report-button" data-action="view-report" data-id="${interview.interview_id}">View report</button>` : ""}
                    ${!hasReport && answered > 0 ? `<button class="report-button" data-action="generate-report" data-id="${interview.interview_id}">Generate report</button>` : ""}
                </div>
            </div>`;
    }).join("");
}

async function loadInterviewHistory() {
    const container = document.getElementById("historyInterviewsContainer");

    try {
        const result = await apiRequest("/dashboard/interview-history");
        renderInterviewHistory(result.interviews || []);
    } catch (error) {
        console.error("Interview history error:", error);
        container.innerHTML = `
            <p class="error-message">
                Unable to load interview history: ${escapeHTML(error.message)}
            </p>
        `;
    }
}

// ==========================================
// ACTIVE INTERVIEW ACTIONS
// ==========================================

document.getElementById("activeInterviewsContainer")
    .addEventListener("click", async (event) => {
        const button = event.target.closest("button[data-action]");

        if (!button || button.disabled) {
            return;
        }

        const interviewId = Number(button.dataset.id);
        const action = button.dataset.action;

        if (!Number.isInteger(interviewId) || interviewId <= 0) {
            return;
        }

        if (action === "start") {
            currentInterviewId = interviewId;

            document.querySelector('[data-page="interview"]').click();

            try {
                button.disabled = true;
                await startInterview();
            } catch (error) {
                document.getElementById("setupMessage").textContent =
                    error.message;
                console.error("Unable to start/resume interview:", error);
            } finally {
                button.disabled = false;
            }
        }

        if (action === "close") {
            const confirmed = confirm(
                `Close interview #${interviewId}? Any submitted answers will be preserved. This interview cannot be resumed after closing.`
            );

            if (!confirmed) {
                return;
            }

            try {
                button.disabled = true;

                await apiRequest(`/interviews/${interviewId}/close`, {
                    method: "POST"
                });

                await Promise.all([
                    loadActiveInterviews(),
                    loadInterviewHistory(),
                    loadDashboardStats()
                ]);

                alert("Interview closed successfully. Submitted answers have been preserved.");

            } catch (error) {
                alert(`Unable to close interview: ${error.message}`);
                button.disabled = false;
            }
        }
    });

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
    const totalQuestions = Number(result.total_questions) || 5;

    document.getElementById("interviewProgress").value =
        result.progress;

    document.getElementById("progressPercentage").textContent =
        `${result.progress}%`;

    document.getElementById("questionProgress").textContent =
        `Question ${Math.min(result.answered_count + 1, totalQuestions)} of ${totalQuestions}`;

    if (result.status === "completed" || !result.current_question) {
        await stopMicrophone();

        interviewSetup.classList.add("hidden");
        interviewSession.classList.add("hidden");
        interviewCompleted.classList.remove("hidden");

        document.getElementById("completionMessage").textContent =
            result.interviewer_message ||
            `You have completed all ${totalQuestions} questions.`;

        await Promise.all([
            loadDashboardStats(),
            loadActiveInterviews(),
            loadInterviewHistory()
        ]);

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
        `Question ${result.answered_count + 1} of ${totalQuestions}`;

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
// SAVED EVALUATION REPORTS
// ==========================================

function ensureReportModal() {
    if (document.getElementById("reportModal")) return;
    const modal = document.createElement("div");
    modal.id = "reportModal";
    modal.className = "report-modal-backdrop hidden";
    modal.innerHTML = `
        <section class="report-modal" role="dialog" aria-modal="true" aria-labelledby="reportModalTitle">
            <div class="report-modal-header"><div><p class="report-kicker">INTERVIEW RESULTS</p><h2 id="reportModalTitle">Evaluation report</h2></div><button type="button" id="closeReportModal" aria-label="Close report">×</button></div>
            <div id="reportModalBody"><p class="loading-message">Loading report...</p></div>
        </section>`;
    document.body.appendChild(modal);
    modal.addEventListener("click", event => { if (event.target === modal) modal.classList.add("hidden"); });
    document.getElementById("closeReportModal").onclick = () => modal.classList.add("hidden");
}

function reportList(title, values) {
    const items = Array.isArray(values) ? values : [];
    return `<section class="report-section"><h3>${escapeHTML(title)}</h3>${items.length ? `<ul>${items.map(item => `<li>${escapeHTML(item)}</li>`).join("")}</ul>` : `<p>None recorded.</p>`}</section>`;
}

async function openSavedReport(interviewId) {
    ensureReportModal();
    const modal = document.getElementById("reportModal");
    const body = document.getElementById("reportModalBody");
    modal.classList.remove("hidden");
    body.innerHTML = `<p class="loading-message">Loading saved report...</p>`;
    try {
        const report = await apiRequest(`/interviews/${interviewId}/report`);
        const score = report.overall_score === null || report.overall_score === undefined ? "Not available" : `${Number(report.overall_score).toFixed(1)}/100`;
        body.innerHTML = `
            <div class="report-score-panel"><strong>${escapeHTML(score)}</strong><div><b>${escapeHTML(report.job_role || "Interview")}</b><p>${escapeHTML(report.report_type || "evaluation")} · ${Number(report.answered_count)||0}/${Number(report.total_questions)||0} answers</p></div></div>
            <section class="report-section"><h3>Overall feedback</h3><p>${escapeHTML(report.feedback || "No feedback available.")}</p></section>
            <div class="report-grid">${reportList("Strengths", report.strengths)}${reportList("Areas to improve", report.weaknesses)}</div>
            ${reportList("Suggestions", report.suggestions)}
            <p class="report-date">Created: ${escapeHTML(formatInterviewDate(report.created_at))}</p>`;
    } catch (error) {
        body.innerHTML = `<p class="error-message">Unable to load report: ${escapeHTML(error.message)}</p>`;
    }
}

ensureReportModal();
document.getElementById("historyInterviewsContainer").addEventListener("click", async event => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const id = Number(button.dataset.id);
    if (!Number.isInteger(id) || id <= 0) return;
    button.disabled = true;
    try {
        if (button.dataset.action === "view-report") {
            await openSavedReport(id);
        } else if (button.dataset.action === "generate-report") {
            const result = await apiRequest(`/interviews/${id}/generate-report`, { method: "POST" });
            if (result.status !== "generated") throw new Error(result.message || "Report generation failed.");
            await loadInterviewHistory();
            await openSavedReport(id);
        }
    } catch (error) {
        alert(`Report operation failed: ${error.message}`);
    } finally {
        button.disabled = false;
    }
});

// ==========================================
// INITIALIZE APPLICATION
// ==========================================

resetInterviewUI();
loadProfile();
