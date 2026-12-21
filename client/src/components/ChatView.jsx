import { useState, useRef, useEffect } from "react";
import { Icons } from "./Icons";
import { ProfileMenu } from "./ProfileMenu";
import { MarkdownRenderer } from "./MarkdownRenderer";

export function ChatView({
    chatHistory,
    asking,
    onAsk,
    onRetry,
    documents = [],
    collections = [],
    selectedCollection,
    setSelectedCollection,
    selectedDocumentId,
    selectedDocumentIds = [],
    onSelectDocument,
    onToggleDocument,
    targetDocumentName,
    onInspectCitation,
    ragMode,
    setRagMode,
    speechRate = 1.0,
    onInspectDocument,
    onNavigateToUpload,
    onExportMarkdown,
    onStopGeneration,
    showToast,
    user,
    onLogout,
    onSwitchAccount,
    onOpenSettings
}) {
    const [inputValue, setInputValue] = useState("");
    const [isListening, setIsListening] = useState(false);
    const [speakingMsgId, setSpeakingMsgId] = useState(null);
    const [copiedId, setCopiedId] = useState(null);
    const [expandedSources, setExpandedSources] = useState({});

    // Document Picker Dropdown State
    const [showDocPicker, setShowDocPicker] = useState(false);
    const [docSearch, setDocSearch] = useState("");
    const docPickerRef = useRef(null);

    const textareaRef = useRef(null);
    const scrollEndRef = useRef(null);

    const effectiveSelectedIds = Array.isArray(selectedDocumentIds) && selectedDocumentIds.length > 0
        ? selectedDocumentIds
        : (selectedDocumentId ? [selectedDocumentId] : []);

    const selectedDocs = effectiveSelectedIds
        .map(id => documents.find(d => d._id === id) || { _id: id, fileName: targetDocumentName || "Selected Document", pageCount: 1, collectionName: "Document" });

    // Active single targeted document (when exactly 1 document is selected)
    const selectedDoc = selectedDocs.length === 1 ? selectedDocs[0] : null;
    const isMultiDocSelected = selectedDocs.length > 1;

    // Filter documents for the picker
    const filteredDocs = documents.filter(d =>
        d.fileName.toLowerCase().includes(docSearch.toLowerCase()) ||
        (d.collectionName && d.collectionName.toLowerCase().includes(docSearch.toLowerCase()))
    );

    // Close picker when clicking outside
    useEffect(() => {
        const handleClickOutside = (e) => {
            if (docPickerRef.current && !docPickerRef.current.contains(e.target)) {
                setShowDocPicker(false);
            }
        };
        if (showDocPicker) {
            document.addEventListener("mousedown", handleClickOutside);
        }
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, [showDocPicker]);

    // Auto-scroll on new message
    useEffect(() => {
        scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }, [chatHistory, asking]);

    // Handle submit
    const handleSubmit = (e) => {
        if (e) e.preventDefault();
        const text = inputValue.trim();
        if (!text || asking) return;
        setInputValue("");
        if (textareaRef.current) {
            textareaRef.current.style.height = "auto";
        }
        onAsk(text);
    };

    // Enter to submit, Shift+Enter for newline
    const handleKeyDown = (e) => {
        if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            handleSubmit();
        }
    };

    // Auto-expand textarea
    const handleInputChange = (e) => {
        setInputValue(e.target.value);
        e.target.style.height = "auto";
        e.target.style.height = Math.min(e.target.scrollHeight, 180) + "px";
    };

    // Copy to clipboard
    const handleCopy = async (text, id) => {
        try {
            if (!navigator.clipboard?.writeText) {
                throw new Error("Clipboard API is unavailable in this browser.");
            }
            await navigator.clipboard.writeText(text);
            setCopiedId(id);
            showToast("Answer copied to clipboard");
            setTimeout(() => setCopiedId(null), 2000);
        } catch (error) {
            console.error("Copy failed:", error);
            showToast("Could not copy to clipboard");
        }
    };

    // Text to Speech
    const handleSpeak = (text, id) => {
        if (!window.speechSynthesis) return;

        if (speakingMsgId === id) {
            window.speechSynthesis.cancel();
            setSpeakingMsgId(null);
            return;
        }

        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = speechRate;
        utterance.onend = () => setSpeakingMsgId(null);
        utterance.onerror = () => setSpeakingMsgId(null);

        setSpeakingMsgId(id);
        window.speechSynthesis.speak(utterance);
    };

    // Speech to Text (Web Speech API)
    const toggleVoiceInput = () => {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) {
            showToast("Speech recognition is not supported in this browser. Please use Chrome or Edge.");
            return;
        }

        if (isListening) {
            setIsListening(false);
            return;
        }

        const recognition = new SpeechRecognition();
        recognition.lang = "en-US";
        recognition.interimResults = false;
        recognition.maxAlternatives = 1;

        recognition.onstart = () => {
            setIsListening(true);
            showToast("Listening... Speak your question");
        };
        recognition.onend = () => setIsListening(false);
        recognition.onerror = () => setIsListening(false);

        recognition.onresult = (event) => {
            const transcript = event.results[0][0].transcript;
            setInputValue(prev => (prev ? prev + " " + transcript : transcript));
            setIsListening(false);
            showToast("Transcribed voice input");
        };

        recognition.start();
    };

    const toggleSources = (msgId) => {
        setExpandedSources(prev => ({
            ...prev,
            [msgId]: !prev[msgId]
        }));
    };

    return (
        <div className="documind-chat-view">
            {/* Top Workspace Control Bar */}
            <header className="chat-top-header">
                {/* Unified Scope & Document Focus Selector */}
                <div className="scope-selector-wrap">
                    <label className="scope-label" htmlFor="chat-scope-select">Scope</label>
                    <select
                        id="chat-scope-select"
                        className="scope-dropdown"
                        value={isMultiDocSelected ? "multi" : (selectedDoc ? `doc:${selectedDoc._id}` : selectedCollection)}
                        onChange={e => {
                            const val = e.target.value;
                            if (val === "multi") return;
                            if (val.startsWith("doc:")) {
                                const docId = val.replace("doc:", "");
                                onSelectDocument(docId);
                                setSelectedCollection("All");
                                const d = documents.find(item => item._id === docId);
                                if (d) showToast(`Focusing on "${d.fileName}"`);
                            } else {
                                onSelectDocument(null);
                                setSelectedCollection(val);
                                if (val === "All") showToast("Targeting all documents");
                                else showToast(`Targeting collection "${val}"`);
                            }
                        }}
                    >
                        <option value="All">All Documents ({documents.length})</option>
                        {isMultiDocSelected && (
                            <option value="multi">Multiple Documents ({selectedDocs.length} selected)</option>
                        )}
                        {collections.length > 0 && (
                            <optgroup label="Collections">
                                {collections.map(c => (
                                    <option key={c.name} value={c.name}>
                                        {c.name} ({c.count} docs)
                                    </option>
                                ))}
                            </optgroup>
                        )}
                        {documents.length > 0 && (
                            <optgroup label="Documents">
                                {documents.map(d => (
                                    <option key={d._id} value={`doc:${d._id}`}>
                                        {d.fileName}
                                    </option>
                                ))}
                            </optgroup>
                        )}
                    </select>
                </div>

                <div className="header-controls-group">
                    {/* Mode Selector */}
                    <div className="mode-toggle-pill">
                        <button
                            className={`mode-btn ${ragMode === "grounded" ? "active" : ""}`}
                            onClick={() => setRagMode("grounded")}
                            title="Strictly grounded in document facts"
                        >
                            Grounded
                        </button>
                        <button
                            className={`mode-btn ${ragMode === "synthesis" ? "active" : ""}`}
                            onClick={() => setRagMode("synthesis")}
                            title="Multi-perspective synthesis across excerpts"
                        >
                            Synthesis
                        </button>
                        <button
                            className={`mode-btn ${ragMode === "brief" ? "active" : ""}`}
                            onClick={() => setRagMode("brief")}
                            title="Direct takeaway with bullet points"
                        >
                            Brief
                        </button>
                    </div>

                    {/* Export Dropdown */}
                    <div className="export-actions-wrap">
                        <button
                            className="header-icon-btn"
                            onClick={onExportMarkdown}
                            title="Export session to Markdown"
                        >
                            <Icons.Download />
                            <span>Export</span>
                        </button>
                    </div>

                    {/* Profile Menu Trigger */}
                    <ProfileMenu
                        user={user}
                        onLogout={onLogout}
                        onSwitchAccount={onSwitchAccount}
                        onOpenSettings={onOpenSettings}
                        variant="header"
                    />
                </div>
            </header>

            {/* Conversation Stream */}
            <main className="chat-stream-viewport">
                {/* Empty State Welcome Stage */}
                {chatHistory.length === 0 && !asking && (
                    <div className="chat-empty-stage">
                        <div className="empty-badge">
                            <span>
                                {documents.length > 0
                                    ? `${documents.length} indexed ${documents.length === 1 ? "document" : "documents"} · ${collections.length} ${collections.length === 1 ? "collection" : "collections"}`
                                    : "Knowledge Workspace"}
                            </span>
                        </div>
                        <h1 className="empty-title">Ask your indexed documents.</h1>
                        <p className="empty-subtitle">
                            Retrieve passages from your PDF archive and inspect page-level citations for every answer.
                        </p>

                        {/* Interactive Document Chips */}
                        {documents.length > 0 && (
                            <div className="empty-documents-selection-shelf">
                                <div className="shelf-label">
                                    <Icons.Files />
                                    <span>Focus on a document (Ctrl/Cmd-click for multi-document query)</span>
                                </div>
                                <div className="shelf-pills-row">
                                    {documents.slice(0, 6).map(doc => {
                                        const isTargeted = selectedDocumentIds.includes(doc._id) || selectedDocumentId === doc._id;
                                        return (
                                            <button
                                                key={doc._id}
                                                type="button"
                                                className={`doc-shelf-pill ${isTargeted ? "targeted" : ""}`}
                                                onClick={(event) => {
                                                    if (event.ctrlKey || event.metaKey) {
                                                        if (typeof onToggleDocument === "function") {
                                                            onToggleDocument(doc._id);
                                                            showToast("Updated document selection");
                                                        }
                                                        return;
                                                    }
                                                    onSelectDocument(doc._id);
                                                    setInputValue(`Summarize the key findings and conclusions in ${doc.fileName}`);
                                                    showToast(`Focused on "${doc.fileName}"`);
                                                }}
                                                title={`Click to focus ${doc.fileName}. Ctrl/Cmd-click to toggle multi-document selection.`}
                                            >
                                                <Icons.FilePdf />
                                                <span className="pill-name">{doc.fileName}</span>
                                                {isTargeted && <span className="active-dot" />}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        {/* Asymmetric Prompt Starters */}
                        <div className="starter-prompts-grid">
                            <button
                                type="button"
                                className="starter-card"
                                onClick={() => {
                                    const name = selectedDoc ? selectedDoc.fileName : (documents[0] ? documents[0].fileName : "the uploaded document");
                                    onAsk(`Provide a structured executive summary of ${name}`);
                                }}
                            >
                                <div className="card-header-row">
                                    <span className="card-topic">Executive Summary</span>
                                    <Icons.ChevronRight />
                                </div>
                                <p className="card-prompt-text">
                                    {selectedDoc
                                        ? `Summarize the main sections and takeaways in ${selectedDoc.fileName}`
                                        : (documents[0] ? `Summarize the main sections and takeaways in ${documents[0].fileName}` : "Upload a document to generate an executive summary")}
                                </p>
                            </button>

                            <button
                                type="button"
                                className="starter-card"
                                onClick={() => {
                                    const name = selectedDoc ? selectedDoc.fileName : (documents[0] ? documents[0].fileName : "the uploaded document");
                                    onAsk(`What are the key methodologies, findings, and technical tradeoffs in ${name}?`);
                                }}
                            >
                                <div className="card-header-row">
                                    <span className="card-topic">Methodology &amp; Findings</span>
                                    <Icons.ChevronRight />
                                </div>
                                <p className="card-prompt-text">
                                    {selectedDoc
                                        ? `Extract methodologies, results, and tradeoffs from ${selectedDoc.fileName}`
                                        : (documents[0] ? `Extract methodologies, results, and tradeoffs from ${documents[0].fileName}` : "Analyze methodologies and experimental results")}
                                </p>
                            </button>

                            <button
                                type="button"
                                className="starter-card"
                                onClick={() => {
                                    const name = selectedDoc ? selectedDoc.fileName : (documents[0] ? documents[0].fileName : "the uploaded document");
                                    onAsk(`Extract all important definitions, formulas, and technical terminology from ${name}`);
                                }}
                            >
                                <div className="card-header-row">
                                    <span className="card-topic">Definitions &amp; Specs</span>
                                    <Icons.ChevronRight />
                                </div>
                                <p className="card-prompt-text">
                                    {selectedDoc
                                        ? `List key terminology and technical specs in ${selectedDoc.fileName}`
                                        : (documents[0] ? `List key terminology and technical specs in ${documents[0].fileName}` : "Extract key definitions and specifications")}
                                </p>
                            </button>

                            <button
                                type="button"
                                className="starter-card"
                                onClick={() => {
                                    if (documents.length > 1) {
                                        onAsk(`Synthesize and compare the core findings across all ${documents.length} uploaded sources`);
                                    } else if (documents.length === 1) {
                                        onAsk(`What practical conclusions and real-world recommendations does ${documents[0].fileName} suggest?`);
                                    } else {
                                        onAsk("Explain the main knowledge retrieval capabilities of DocuMind");
                                    }
                                }}
                            >
                                <div className="card-header-row">
                                    <span className="card-topic">{documents.length > 1 ? "Cross-Document Comparison" : "Recommendations"}</span>
                                    <Icons.ChevronRight />
                                </div>
                                <p className="card-prompt-text">
                                    {documents.length > 1
                                        ? `Compare core findings across ${documents.length} indexed documents`
                                        : (documents.length === 1 ? `Extract conclusions and recommendations from ${documents[0].fileName}` : "Query across uploaded PDFs with citations")}
                                </p>
                            </button>
                        </div>

                        {/* Direct Upload Prompt */}
                        <button type="button" className="empty-upload-hint" onClick={onNavigateToUpload}>
                            <Icons.Upload />
                            <span>Upload a PDF document ({documents.length} indexed)</span>
                        </button>
                    </div>
                )}

                {/* Message Cards List */}
                <div className="messages-flow-list">
                    {chatHistory.map((msg, index) => {
                        const isUser = msg.role === "user";
                        const isSpeaking = speakingMsgId === msg.id;

                        return (
                            <article
                                key={msg.id || index}
                                className={`message-card ${isUser ? "user" : "assistant"}`}
                            >
                                <div className="message-header">
                                    <div className="message-author">
                                        <div className="author-icon">
                                            {isUser ? <Icons.User /> : <Icons.Logo />}
                                        </div>
                                        <span className="author-name">
                                            {isUser ? "You" : "DocuMind Knowledge Assistant"}
                                        </span>
                                    </div>
                                    <div className="message-header-right">
                                        {msg.targetDocumentName && (
                                            <span className="doc-grounding-tag" title={`Grounded strictly in ${msg.targetDocumentName}`}>
                                                <Icons.FilePdf />
                                                <span>{msg.targetDocumentName}</span>
                                            </span>
                                        )}
                                        <time className="message-timestamp">{msg.time}</time>
                                    </div>
                                </div>

                                <div className="message-body">
                                    <div className="message-text-content">
                                        {isUser ? (
                                            msg.text || msg.content
                                        ) : (
                                            <MarkdownRenderer
                                                content={msg.text || msg.content}
                                                sources={msg.sources}
                                                onInspectCitation={onInspectCitation}
                                            />
                                        )}
                                    </div>

                                    {/* Grounded Vector Citations */}
                                    {!isUser && msg.sources && msg.sources.length > 0 && (
                                        <div className="citations-accordion">
                                            <button
                                                className="citations-toggle-button"
                                                onClick={() => toggleSources(msg.id)}
                                            >
                                                <Icons.Check />
                                                <span>
                                                    {msg.targetDocumentName
                                                        ? `Grounded in ${msg.sources.length} citations exclusively from "${msg.targetDocumentName}"`
                                                        : `Grounded in ${msg.sources.length} document citations`}
                                                </span>
                                                <div className={`chevron ${expandedSources[msg.id] ? "open" : ""}`}>
                                                    <Icons.ChevronDown />
                                                </div>
                                            </button>

                                            {expandedSources[msg.id] && (
                                                <div className="citations-grid">
                                                    {msg.sources.map((source, sIdx) => (
                                                        <div
                                                            key={sIdx}
                                                            className="citation-card interactive"
                                                            onClick={() => onInspectCitation ? onInspectCitation(source) : (source.documentId && onInspectDocument(source.documentId))}
                                                            title="Click to spotlight citation passage and page"
                                                        >
                                                            <div className="citation-card-header">
                                                                <div className="citation-source-name">
                                                                    <Icons.FilePdf />
                                                                    <span>{source.fileName || "Document"}</span>
                                                                </div>
                                                                <div className="citation-score-badge">
                                                                    <span>{(source.score * 100).toFixed(0)}% match</span>
                                                                    <span className="page-num">p. {source.pageNumber || 1}</span>
                                                                </div>
                                                            </div>
                                                            <div className="source-excerpt-text">
                                                                "{source.text}"
                                                            </div>
                                                            <div className="source-inspect-action">
                                                                <span className="inspect-doc-btn">
                                                                    <Icons.Eye />
                                                                    <span>Inspect document chunks</span>
                                                                </span>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {/* Action Bar for Assistant Messages */}
                                    {!isUser && (
                                        <div className="message-actions-bar">
                                            <button
                                                className="action-btn"
                                                onClick={() => handleCopy(msg.text || msg.content || "", msg.id)}
                                                title="Copy answer"
                                            >
                                                {copiedId === msg.id ? <Icons.Check /> : <Icons.Copy />}
                                                <span>{copiedId === msg.id ? "Copied" : "Copy"}</span>
                                            </button>

                                            <button
                                                className={`action-btn ${isSpeaking ? "active" : ""}`}
                                                onClick={() => handleSpeak(msg.text || msg.content || "", msg.id)}
                                                title={isSpeaking ? "Stop listening" : "Listen to answer"}
                                            >
                                                {isSpeaking ? <Icons.Stop /> : <Icons.Speaker />}
                                                <span>{isSpeaking ? "Stop" : "Listen"}</span>
                                            </button>

                                            <button
                                                className="action-btn"
                                                onClick={() => {
                                                    const prevUserMsg = chatHistory[index - 1];
                                                    const retryQuery = prevUserMsg ? (prevUserMsg.text || prevUserMsg.content || "") : "";
                                                    if (retryQuery) onRetry(retryQuery);
                                                }}
                                                title="Regenerate answer"
                                            >
                                                <Icons.Refresh />
                                                <span>Retry</span>
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </article>
                        );
                    })}

                    {/* Thinking / Loading Indicator */}
                    {asking && (
                        <div className="message-card assistant loading-state">
                            <div className="message-header">
                                <div className="message-author">
                                    <div className="author-icon">
                                        <Icons.Logo />
                                    </div>
                                    <span className="author-name">DocuMind</span>
                                </div>
                                <span className="telemetry-pill live">Retrieving sources and drafting answer...</span>
                            </div>
                            <div className="loading-dots-row" aria-label="Generating response">
                                <span className="dot" />
                                <span className="dot" />
                                <span className="dot" />
                            </div>
                        </div>
                    )}

                    <div ref={scrollEndRef} />
                </div>
            </main>

            {/* Bottom Message Composer */}
            <footer className="chat-composer-footer">
                {/* Active Targeted File Banner */}
                {selectedDocs.length > 0 && (
                    <div className="composer-active-file-strip">
                        <div className="strip-left">
                            <span className="target-indicator-tag">
                                {isMultiDocSelected ? `MULTI-DOC FOCUS (${selectedDocs.length})` : "ACTIVE FILE FOCUS"}
                            </span>
                            <Icons.FilePdf />
                            <span
                                className="target-file-title"
                                title={selectedDocs.map(d => d.fileName).join(", ")}
                            >
                                {isMultiDocSelected
                                    ? selectedDocs.map(d => d.fileName).join(", ")
                                    : selectedDoc.fileName}
                            </span>
                            {!isMultiDocSelected && selectedDoc && (
                                <span className="target-file-meta">
                                    ({selectedDoc.pageCount ?? 0} pages • {selectedDoc.collectionName || "General"})
                                </span>
                            )}
                        </div>
                        <button
                            type="button"
                            className="strip-clear-btn"
                            onClick={() => {
                                onSelectDocument(null);
                                showToast("Switched back to querying all documents");
                            }}
                            title="Remove file focus to search entire knowledge base"
                        >
                            <Icons.Close />
                            <span>Clear Focus (Search All)</span>
                        </button>
                    </div>
                )}

                <form className="composer-form" onSubmit={handleSubmit}>
                    <textarea
                        ref={textareaRef}
                        className="composer-textarea"
                        placeholder={
                            isMultiDocSelected
                                ? `Ask across ${selectedDocs.length} selected documents... (Enter to send)`
                                : (selectedDoc
                                    ? `Ask anything about "${selectedDoc.fileName}"... (Enter to send)`
                                    : "Ask anything about your documents... (Enter to send, Shift+Enter for newline)")
                        }
                        rows={1}
                        value={inputValue}
                        onChange={handleInputChange}
                        onKeyDown={handleKeyDown}
                        disabled={asking}
                    />

                    <div className="composer-actions-right">
                        {/* Select File from Library Button & Popover */}
                        <div className="doc-picker-anchor" ref={docPickerRef}>
                            <button
                                type="button"
                                className={`composer-file-picker-btn ${selectedDocs.length > 0 ? "has-target" : ""}`}
                                onClick={() => setShowDocPicker(prev => !prev)}
                                title={
                                    isMultiDocSelected
                                        ? `Targeting ${selectedDocs.length} documents — click to change`
                                        : (selectedDoc ? `Targeting ${selectedDoc.fileName} — click to change` : "Select one or more documents to query")
                                }
                            >
                                <Icons.Paperclip />
                                <span className="picker-btn-text">
                                    {isMultiDocSelected
                                        ? `${selectedDocs.length} Files`
                                        : (selectedDoc
                                            ? selectedDoc.fileName.slice(0, 16) + (selectedDoc.fileName.length > 16 ? "…" : "")
                                            : "Select File")}
                                </span>
                            </button>

                            {/* Dropdown Library Modal / Popover */}
                            {showDocPicker && (
                                <div className="composer-doc-picker-card">
                                    <div className="picker-card-header">
                                        <div className="picker-header-title">
                                            <Icons.Files />
                                            <span>Document Library ({documents.length})</span>
                                        </div>
                                        <button
                                            type="button"
                                            className="picker-close-icon"
                                            onClick={() => setShowDocPicker(false)}
                                        >
                                            <Icons.Close />
                                        </button>
                                    </div>

                                    <div className="picker-search-bar">
                                        <Icons.Search />
                                        <input
                                            type="text"
                                            placeholder="Search uploaded files..."
                                            value={docSearch}
                                            onChange={e => setDocSearch(e.target.value)}
                                            autoFocus
                                        />
                                    </div>

                                    <div className="picker-docs-scroll">
                                        {/* Query All Option */}
                                        <button
                                            type="button"
                                            className={`picker-doc-item ${effectiveSelectedIds.length === 0 ? "active" : ""}`}
                                            onClick={() => {
                                                onSelectDocument(null);
                                                setShowDocPicker(false);
                                                showToast("Targeting all workspace documents");
                                            }}
                                        >
                                            <div className="item-icon-box globe">
                                                <Icons.Globe />
                                            </div>
                                            <div className="item-text-stack">
                                                <span className="item-filename">All Documents Across Archive</span>
                                                <span className="item-details">Search across all {documents.length} indexed files</span>
                                            </div>
                                        </button>

                                        {filteredDocs.length === 0 ? (
                                            <div className="picker-empty-hint">
                                                <span>No matching documents found in library</span>
                                            </div>
                                        ) : (
                                            filteredDocs.map(doc => {
                                                const isSelected = effectiveSelectedIds.includes(doc._id);
                                                return (
                                                    <div key={doc._id} className={`picker-doc-row ${isSelected ? "active" : ""}`}>
                                                        <button
                                                            type="button"
                                                            className={`picker-doc-item ${isSelected ? "active" : ""}`}
                                                            onClick={() => {
                                                                onSelectDocument(doc._id);
                                                                setShowDocPicker(false);
                                                                showToast(`Focused on "${doc.fileName}". Ready for questions!`);
                                                            }}
                                                        >
                                                            <div className="item-icon-box pdf">
                                                                <Icons.FilePdf />
                                                            </div>
                                                            <div className="item-text-stack">
                                                                <span className="item-filename">{doc.fileName}</span>
                                                                <span className="item-details">
                                                                    {doc.collectionName || "General"} • {doc.pageCount ?? 0} pages
                                                                </span>
                                                            </div>
                                                        </button>
                                                        {typeof onToggleDocument === "function" && (
                                                            <button
                                                                type="button"
                                                                className={`picker-multi-toggle ${isSelected ? "checked" : ""}`}
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    onToggleDocument(doc._id);
                                                                }}
                                                                title={isSelected ? "Remove from multi-document selection" : "Add to multi-document selection"}
                                                                aria-label={isSelected ? `Remove ${doc.fileName} from selection` : `Add ${doc.fileName} to selection`}
                                                            >
                                                                {isSelected ? <Icons.Check /> : <Icons.Plus />}
                                                            </button>
                                                        )}
                                                    </div>
                                                );
                                            })
                                        )}
                                    </div>

                                    <div className="picker-footer-action">
                                        <button
                                            type="button"
                                            className="picker-upload-new-btn"
                                            onClick={() => {
                                                setShowDocPicker(false);
                                                onNavigateToUpload();
                                            }}
                                        >
                                            <Icons.Upload />
                                            <span>Upload New PDF Document</span>
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Voice Dictation */}
                        <button
                            type="button"
                            className={`composer-icon-btn ${isListening ? "active" : ""}`}
                            onClick={toggleVoiceInput}
                            title={isListening ? "Listening..." : "Dictate question"}
                        >
                            <Icons.Mic />
                        </button>

                        {/* Send Prompt or Stop Generation */}
                        {asking ? (
                            <button
                                type="button"
                                className="composer-stop-btn"
                                onClick={onStopGeneration}
                                title="Stop generating response"
                            >
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                                    <rect x="4" y="4" width="16" height="16" rx="2" />
                                </svg>
                                <span>Stop</span>
                            </button>
                        ) : (
                            <button
                                type="submit"
                                className="composer-send-btn"
                                disabled={!inputValue.trim()}
                                title="Send prompt"
                            >
                                <Icons.Send />
                            </button>
                        )}
                    </div>
                </form>

                <div className="composer-disclaimer">
                    {isMultiDocSelected
                        ? `Targeting ${selectedDocs.length} selected documents. DocuMind grounds answers in excerpts from these files.`
                        : (selectedDoc
                            ? `Targeting "${selectedDoc.fileName}". DocuMind grounds all answers directly in this document.`
                            : "DocuMind strictly grounds answers in vector chunks. Verifiable page citations provided for every claim.")}
                </div>
            </footer>
        </div>
    );
}
