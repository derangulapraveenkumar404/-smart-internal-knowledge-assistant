import { Icons } from "./Icons";

export function SettingsView({
    user,
    onLogout,
    topK,
    setTopK,
    minSimilarity,
    setMinSimilarity,
    ragMode,
    setRagMode,
    speechRate,
    setSpeechRate,
    documentsCount,
    collectionsCount,
    onRunBenchmark,
    benchmarkRunning,
    lastTelemetry,
    showToast
}) {
    return (
        <div className="documind-settings-view">
            {/* Header */}
            <div className="settings-header">
                <h1 className="settings-title">System & Account Preferences</h1>
                <p className="settings-subtitle">
                    Configure semantic retrieval sensitivity, review active AI pipeline parameters, and manage account identity.
                </p>
            </div>

            <div className="settings-cards-stack">
                {/* User Profile Identity */}
                <div className="settings-card">
                    <div className="card-heading-row">
                        <Icons.Settings />
                        <h3>Account & Organizational Identity</h3>
                    </div>

                    <div className="settings-fields-grid">
                        <div className="field-group">
                            <label>Full Name</label>
                            <div className="field-value-text">{user?.name || "Authenticated User"}</div>
                        </div>

                        <div className="field-group">
                            <label>Email Address</label>
                            <div className="field-value-text">{user?.email || "internal@documind.ai"}</div>
                        </div>

                        <div className="field-group">
                            <label>Access Role</label>
                            <div className="role-badge-row">
                                <span className="role-badge">{user?.role || "user"}</span>
                                <span className="permission-badge">Internal Organization Access</span>
                            </div>
                        </div>

                        <div className="field-group">
                            <label>Indexed Knowledge Base</label>
                            <div className="field-value-text">
                                {documentsCount} PDF documents across {collectionsCount} collections
                            </div>
                        </div>
                    </div>

                    <div className="card-footer-action">
                        <button className="danger-logout-btn" onClick={onLogout}>
                            <Icons.Logout />
                            <span>Sign Out of DocuMind</span>
                        </button>
                    </div>
                </div>

                {/* Retrieval Hyperparameters */}
                <div className="settings-card">
                    <div className="card-heading-row">
                        <Icons.Sliders />
                        <h3>Semantic Retrieval Parameters</h3>
                    </div>

                    <div className="sliders-stack">
                        {/* Top-K */}
                        <div className="slider-control-group">
                            <div className="slider-label-row">
                                <label className="slider-name" htmlFor="setting-topk">Top-K Chunk Limit</label>
                                <span className="slider-value-pill">{topK} chunks</span>
                            </div>
                            <p className="slider-explanation">
                                Maximum number of passages sent to Gemini for context synthesis.
                            </p>
                            <input
                                id="setting-topk"
                                type="range"
                                min="2"
                                max="8"
                                value={topK}
                                onChange={e => {
                                    setTopK(Number(e.target.value));
                                    showToast(`Top-K set to ${e.target.value}`);
                                }}
                            />
                        </div>

                        {/* Similarity Threshold */}
                        <div className="slider-control-group">
                            <div className="slider-label-row">
                                <label className="slider-name" htmlFor="setting-similarity">Minimum Similarity Threshold</label>
                                <span className="slider-value-pill">{(minSimilarity * 100).toFixed(0)}%</span>
                            </div>
                            <p className="slider-explanation">
                                Minimum cosine similarity score required for passages. Lower values (20–30%) broaden recall; higher values (55%+) keep only close matches. Overview questions such as “summarize this document” bypass this filter and sample the whole document.
                            </p>
                            <input
                                id="setting-similarity"
                                type="range"
                                min="0.15"
                                max="0.80"
                                step="0.05"
                                value={minSimilarity}
                                onChange={e => {
                                    setMinSimilarity(Number(e.target.value));
                                    showToast(`Threshold set to ${(Number(e.target.value) * 100).toFixed(0)}%`);
                                }}
                            />
                        </div>

                        {/* Response Mode */}
                        <div className="slider-control-group">
                            <div className="slider-label-row">
                                <span className="slider-name">Default Answer Synthesis Mode</span>
                                <span className="slider-value-pill">{ragMode}</span>
                            </div>
                            <p className="slider-explanation">
                                Choose how Gemini constructs the answer: Strictly grounded (factual citations), synthesis (in-depth analysis), or executive brief (bullet points).
                            </p>
                            <div className="mode-selection-buttons">
                                {["grounded", "synthesis", "brief"].map(m => (
                                    <button
                                        key={m}
                                        type="button"
                                        className={`mode-select-btn ${ragMode === m ? "selected" : ""}`}
                                        onClick={() => {
                                            setRagMode(m);
                                            showToast(`Mode set to ${m}`);
                                        }}
                                    >
                                        {m.charAt(0).toUpperCase() + m.slice(1)}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Speech Rate */}
                        <div className="slider-control-group">
                            <div className="slider-label-row">
                                <label className="slider-name" htmlFor="setting-speech-rate">Audio Readout Rate (TTS)</label>
                                <span className="slider-value-pill">{speechRate}x</span>
                            </div>
                            <input
                                id="setting-speech-rate"
                                type="range"
                                min="0.8"
                                max="1.5"
                                step="0.1"
                                value={speechRate}
                                onChange={e => setSpeechRate(Number(e.target.value))}
                            />
                        </div>
                    </div>
                </div>

                {/* AI Pipeline Architecture Diagnostics */}
                <div className="settings-card">
                    <div className="card-heading-row">
                        <Icons.Sparkle />
                        <h3>AI Engine & Vector Store Architecture</h3>
                    </div>

                    <div className="pipeline-specs-grid">
                        <div className="spec-item">
                            <span className="spec-label">Vector Embedding Model</span>
                            <span className="spec-val">Google Gemini (3,072 dimensions)</span>
                        </div>
                        <div className="spec-item">
                            <span className="spec-label">LLM Reasoning Engine</span>
                            <span className="spec-val">gemini-3.5-flash-lite (Google GenAI)</span>
                        </div>
                        <div className="spec-item">
                            <span className="spec-label">Vector Store Configuration</span>
                            <span className="spec-val">ChromaDB + MongoDB Resilient Hybrid</span>
                        </div>
                        <div className="spec-item">
                            <span className="spec-label">Text Chunking Strategy</span>
                            <span className="spec-val">Page-Aware Windowing (500 words / 50 overlap)</span>
                        </div>
                        <div className="spec-item">
                            <span className="spec-label">Grounding Verification</span>
                            <span className="spec-val">Evidence-grounded prompt guardrails & citation filtering</span>
                        </div>
                        <div className="spec-item">
                            <span className="spec-label">Permission Enforcement</span>
                            <span className="spec-val">ABAC + Multitenant Isolation</span>
                        </div>
                    </div>

                    {/* Live Latency Benchmark */}
                    <div className="benchmark-box">
                        <div className="benchmark-text">
                            <h4>Real-Time Pipeline Benchmark</h4>
                            <p>Verify end-to-end vector retrieval and Gemini answer generation latencies.</p>
                        </div>
                        <button
                            className="benchmark-run-btn"
                            onClick={onRunBenchmark}
                            disabled={benchmarkRunning}
                        >
                            <Icons.Refresh />
                            <span>{benchmarkRunning ? "Benchmarking..." : "Execute Live Test"}</span>
                        </button>
                    </div>

                    {lastTelemetry && (
                        <div className="telemetry-results-panel">
                            <div className="telemetry-metric">
                                <span className="m-label">Retrieval Latency</span>
                                <span className="m-val">{lastTelemetry.retrievalTimeMs ?? 0}ms</span>
                            </div>
                            <div className="telemetry-metric">
                                <span className="m-label">LLM Generation</span>
                                <span className="m-val">{lastTelemetry.generationTimeMs ?? 0}ms</span>
                            </div>
                            <div className="telemetry-metric">
                                <span className="m-label">Total Round Trip</span>
                                <span className="m-val">{lastTelemetry.totalTimeMs ?? 0}ms</span>
                            </div>
                            <div className="telemetry-metric">
                                <span className="m-label">Chunks Retrieved</span>
                                <span className="m-val">{lastTelemetry.chunksRetrieved ?? 0} chunks</span>
                            </div>
                            <div className="telemetry-metric">
                                <span className="m-label">Model Deployed</span>
                                <span className="m-val">{lastTelemetry.modelUsed || "none (no evidence)"}</span>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
