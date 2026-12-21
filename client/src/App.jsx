import { useEffect, useState, useCallback, useRef } from "react";
import "./App.css";

import {
    registerUser,
    loginUser,
    getProfile,
    uploadDocument,
    getMyDocuments,
    getCollections,
    updateDocument,
    deleteDocument,
    getDocumentChunks,
    askQuestion
} from "./services/documentService";

import { Sidebar } from "./components/Sidebar";
import { ChatView } from "./components/ChatView";
import { DocumentsView } from "./components/DocumentsView";
import { CollectionsView } from "./components/CollectionsView";
import { SettingsView } from "./components/SettingsView";
import { ChunkInspectorModal } from "./components/ChunkInspectorModal";
import { AuthView } from "./components/AuthView";

const emptySession = () => ({
    id: "session_" + Date.now(),
    title: "New Exploration",
    messages: [],
    targetDocumentId: null,
    targetDocumentIds: [],
    targetDocumentName: null,
    timestamp: Date.now()
});

const sessionsStorageKey = (userId) =>
    userId ? `documind_sessions_${userId}` : "documind_sessions";

const loadSessionsForUser = (userId) => {
    try {
        const saved = localStorage.getItem(sessionsStorageKey(userId));
        if (saved) {
            const parsed = JSON.parse(saved);
            if (Array.isArray(parsed) && parsed.length > 0) {
                return parsed;
            }
        }
    } catch (err) {
        console.warn("Failed to parse saved sessions from localStorage:", err);
    }
    return [emptySession()];
};

function App() {
    // Auth State
    const [token, setToken] = useState(() => localStorage.getItem("token") || "");
    const [user, setUser] = useState(null);
    const [authChecking, setAuthChecking] = useState(() => Boolean(localStorage.getItem("token")));
    const [authLoading, setAuthLoading] = useState(false);
    const [authError, setAuthError] = useState("");
    const justAuthenticatedRef = useRef(false);

    // View Navigation: "chat" | "documents" | "collections" | "settings"
    const [activeView, setActiveView] = useState("chat");
    const [sidebarOpen, setSidebarOpen] = useState(() => (typeof window !== "undefined" ? window.innerWidth > 768 : true));

    const [sessions, setSessions] = useState(() => [emptySession()]);
    const [activeSessionId, setActiveSessionId] = useState(null);

    // RAG Retrieval Parameters
    const [ragMode, setRagMode] = useState("grounded");
    const [topK, setTopK] = useState(6);
    const [minSimilarity, setMinSimilarity] = useState(0.25);
    const [selectedCollection, setSelectedCollection] = useState("All");
    const [selectedDocumentId, setSelectedDocumentId] = useState(null);
    const [speechRate, setSpeechRate] = useState(1.0);

    // Documents & Collections Data
    const [documents, setDocuments] = useState([]);
    const [collections, setCollections] = useState([]);
    const [uploading, setUploading] = useState(false);
    const [uploadStatus, setUploadStatus] = useState("");

    // Chunk Inspector Drawer
    const [selectedDocDetails, setSelectedDocDetails] = useState(null);
    const [loadingChunks, setLoadingChunks] = useState(false);

    // Chat Execution
    const [asking, setAsking] = useState(false);
    const [lastTelemetry, setLastTelemetry] = useState(null);
    const [benchmarkRunning, setBenchmarkRunning] = useState(false);
    const abortControllerRef = useRef(null);

    // Toast Notification
    const [toastMessage, setToastMessage] = useState("");
    const toastTimerRef = useRef(null);

    const showToast = useCallback((msg) => {
        if (toastTimerRef.current) {
            clearTimeout(toastTimerRef.current);
        }
        setToastMessage(msg);
        toastTimerRef.current = setTimeout(() => {
            setToastMessage("");
            toastTimerRef.current = null;
        }, 3500);
    }, []);

    const resetWorkspaceState = useCallback(() => {
        if (abortControllerRef.current) {
            abortControllerRef.current.abort();
            abortControllerRef.current = null;
        }
        setAsking(false);
        setDocuments([]);
        setCollections([]);
        setSelectedDocumentId(null);
        setSelectedCollection("All");
        setSelectedDocDetails(null);
        setLastTelemetry(null);
        setAuthError("");
        const fresh = [emptySession()];
        setSessions(fresh);
        setActiveSessionId(fresh[0].id);
    }, []);

    useEffect(() => {
        if (!user) return;
        localStorage.setItem(sessionsStorageKey(user.id || user._id), JSON.stringify(sessions));
    }, [sessions, user]);

    useEffect(() => {
        const onUnauthorized = () => {
            localStorage.removeItem("token");
            setToken("");
            setUser(null);
            setAuthChecking(false);
            resetWorkspaceState();
        };
        window.addEventListener("documind:unauthorized", onUnauthorized);
        return () => window.removeEventListener("documind:unauthorized", onUnauthorized);
    }, [resetWorkspaceState]);

    useEffect(() => {
        if (!token) {
            return;
        }

        if (justAuthenticatedRef.current) {
            justAuthenticatedRef.current = false;
            return;
        }

        let cancelled = false;

        getProfile(token)
            .then(data => {
                if (cancelled) return;
                setUser(data.user);
                const restored = loadSessionsForUser(data.user.id || data.user._id);
                setSessions(restored);
                setActiveSessionId(restored[0].id);
            })
            .catch(() => {
                if (cancelled) return;
                localStorage.removeItem("token");
                setToken("");
                setUser(null);
            })
            .finally(() => {
                if (!cancelled) setAuthChecking(false);
            });

        return () => {
            cancelled = true;
        };
    }, [token]);

    // Fetch documents & collections when authenticated
    const loadAppData = useCallback(async () => {
        if (!token) return;
        try {
            const [docsRes, collsRes] = await Promise.all([
                getMyDocuments(token),
                getCollections(token).catch(() => ({ collections: [] }))
            ]);
            setDocuments(docsRes.documents || []);
            setCollections(collsRes.collections || []);
        } catch (err) {
            console.error("Failed to load app data:", err);
        }
    }, [token]);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        loadAppData();
    }, [loadAppData]);

    // Active session and locked target document
    const currentSession = sessions.find(s => s.id === activeSessionId) || sessions[0];
    const chatHistory = currentSession ? currentSession.messages : [];
    const activeDocumentId = currentSession?.targetDocumentId !== undefined ? currentSession.targetDocumentId : selectedDocumentId;

    const updateSessionMessages = (newMessages, autoTitle = null) => {
        setSessions(prev =>
            prev.map(s => {
                if (s.id === (currentSession ? currentSession.id : activeSessionId)) {
                    return {
                        ...s,
                        messages: newMessages,
                        title: autoTitle || s.title,
                        timestamp: Date.now()
                    };
                }
                return s;
            })
        );
    };

    // Explicitly lock or clear document focus for the current session
    const handleSelectDocument = (docId) => {
        setSelectedDocumentId(docId);
        const doc = documents.find(d => d._id === docId);
        const docName = doc ? doc.fileName : null;

        setSessions(prev =>
            prev.map(s => {
                if (s.id === (currentSession ? currentSession.id : activeSessionId)) {
                    return {
                        ...s,
                        targetDocumentId: docId || null,
                        targetDocumentIds: docId ? [docId] : [],
                        targetDocumentName: docName,
                        timestamp: Date.now()
                    };
                }
                return s;
            })
        );
    };

    const handleToggleDocument = (docId) => {
        if (!docId) {
            handleSelectDocument(null);
            return;
        }

        const sessionId = currentSession ? currentSession.id : activeSessionId;
        const currentIds = Array.isArray(currentSession?.targetDocumentIds)
            ? currentSession.targetDocumentIds
            : (currentSession?.targetDocumentId ? [currentSession.targetDocumentId] : []);
        const nextIds = currentIds.includes(docId)
            ? currentIds.filter(id => id !== docId)
            : [...currentIds, docId];
        const names = nextIds
            .map(id => documents.find(d => d._id === id)?.fileName)
            .filter(Boolean);
        const singleId = nextIds.length === 1 ? nextIds[0] : null;

        setSelectedDocumentId(singleId);
        setSessions(prev =>
            prev.map(s => (s.id === sessionId
                ? {
                    ...s,
                    targetDocumentId: singleId,
                    targetDocumentIds: nextIds,
                    targetDocumentName: names.join(", ") || null,
                    timestamp: Date.now()
                }
                : s))
        );
    };

    // New Chat Action
    const handleNewChat = (specificDocId = null) => {
        const doc = specificDocId ? documents.find(d => d._id === specificDocId) : null;
        const newId = "session_" + Date.now();
        const newSession = {
            id: newId,
            title: doc ? `Chat: ${doc.fileName.slice(0, 24)}` : "New Exploration",
            messages: [],
            targetDocumentId: specificDocId || null,
            targetDocumentIds: specificDocId ? [specificDocId] : [],
            targetDocumentName: doc ? doc.fileName : null,
            timestamp: Date.now()
        };
        setSessions(prev => [newSession, ...prev]);
        setActiveSessionId(newId);
        setSelectedDocumentId(specificDocId || null);
        showToast(doc ? `Started chat locked to "${doc.fileName}"` : "Created new conversation thread");
    };

    const handleDeleteSession = (sessionId) => {
        if (sessions.length <= 1) {
            setSessions([emptySession()]);
            showToast("Conversation reset");
            return;
        }
        const filtered = sessions.filter(s => s.id !== sessionId);
        setSessions(filtered);
        if (activeSessionId === sessionId) {
            setActiveSessionId(filtered[0].id);
        }
        showToast("Thread removed");
    };

    const handleRenameSession = (sessionId, newTitle) => {
        setSessions(prev =>
            prev.map(s => (s.id === sessionId ? { ...s, title: newTitle } : s))
        );
        showToast("Thread renamed");
    };

    // Auth Handlers
    const handleLogin = async (email, password) => {
        setAuthLoading(true);
        setAuthError("");
        try {
            const data = await loginUser(email, password);
            justAuthenticatedRef.current = true;
            localStorage.setItem("token", data.token);
            setToken(data.token);
            setUser(data.user);
            const restored = loadSessionsForUser(data.user.id || data.user._id);
            setSessions(restored);
            setActiveSessionId(restored[0].id);
            showToast(`Welcome back, ${data.user.name}`);
        } catch (err) {
            setAuthError(err.message || "Login failed");
        } finally {
            setAuthLoading(false);
        }
    };

    const handleRegister = async (name, email, password) => {
        setAuthLoading(true);
        setAuthError("");
        try {
            const data = await registerUser(name, email, password);
            justAuthenticatedRef.current = true;
            localStorage.setItem("token", data.token);
            setToken(data.token);
            setUser(data.user);
            const fresh = [emptySession()];
            setSessions(fresh);
            setActiveSessionId(fresh[0].id);
            showToast(`Account created! Welcome, ${data.user.name}`);
        } catch (err) {
            setAuthError(err.message || "Registration failed");
        } finally {
            setAuthLoading(false);
        }
    };

    const handleLogout = () => {
        localStorage.removeItem("token");
        setToken("");
        setUser(null);
        resetWorkspaceState();
        showToast("Signed out successfully");
    };

    const handleSwitchAccount = () => {
        handleLogout();
    };

    // Ask Question (RAG Pipeline)
    const handleAsk = async (queryText) => {
        if (!queryText || asking) return;

        // Determine if this session is locked to specific PDF(s)
        const selectedIds = Array.isArray(currentSession?.targetDocumentIds) && currentSession.targetDocumentIds.length > 0
            ? currentSession.targetDocumentIds
            : ((currentSession?.targetDocumentId || selectedDocumentId)
                ? [currentSession?.targetDocumentId || selectedDocumentId]
                : []);
        const effectiveDocId = selectedIds.length === 1 ? selectedIds[0] : null;
        const effectiveDoc = documents.find(d => d._id === effectiveDocId);
        const effectiveDocLabel = selectedIds.length > 1
            ? `${selectedIds.length} selected documents`
            : (effectiveDoc?.fileName || null);

        const userMsg = {
            id: "msg_" + Date.now(),
            role: "user",
            text: queryText,
            targetDocumentId: effectiveDocId,
            targetDocumentName: effectiveDocLabel,
            time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
        };

        const updatedHistory = [...chatHistory, userMsg];
        const isFirstMessage = chatHistory.length === 0;
        const autoTitle = isFirstMessage
            ? (effectiveDoc ? `${effectiveDoc.fileName.slice(0, 16)}: ${queryText.slice(0, 18)}` : queryText.slice(0, 32))
            : null;
        updateSessionMessages(updatedHistory, autoTitle);
        setAsking(true);

        const controller = new AbortController();
        abortControllerRef.current = controller;

        try {
            const data = await askQuestion(queryText, token, {
                topK,
                minSimilarity,
                mode: ragMode,
                collectionName: selectedIds.length > 0 ? null : (selectedCollection !== "All" ? selectedCollection : null),
                documentId: effectiveDocId,
                documentIds: selectedIds.length > 0 ? selectedIds : undefined,
                history: chatHistory.slice(-8).map(m => ({ role: m.role, text: m.text || m.content || "" })),
                signal: controller.signal
            });

            const assistantMsg = {
                id: "msg_res_" + Date.now(),
                role: "assistant",
                text: data.answer,
                sources: data.sources || [],
                targetDocumentId: effectiveDocId,
                targetDocumentName: effectiveDocLabel,
                metrics: data.metrics || null,
                time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
            };

            if (data.metrics) {
                setLastTelemetry(data.metrics);
            }

            updateSessionMessages([...updatedHistory, assistantMsg]);
        } catch (err) {
            if (err.name === "AbortError") {
                const stoppedMsg = {
                    id: "msg_stop_" + Date.now(),
                    role: "assistant",
                    text: "Generation stopped by user.",
                    sources: [],
                    time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                };
                updateSessionMessages([...updatedHistory, stoppedMsg]);
                return;
            }

            const errorMsg = {
                id: "msg_err_" + Date.now(),
                role: "assistant",
                text: `Error retrieving grounded answer: ${err.message}`,
                sources: [],
                time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
            };
            updateSessionMessages([...updatedHistory, errorMsg]);
        } finally {
            abortControllerRef.current = null;
            setAsking(false);
        }
    };

    // Stop Ongoing Generation
    const handleStopGeneration = () => {
        if (abortControllerRef.current) {
            abortControllerRef.current.abort();
            abortControllerRef.current = null;
        }
        setAsking(false);
        showToast("Generation stopped");
    };

    // Document Ingestion
    const handleUpload = async (file, visibility, collectionName) => {
        if (!file) return;
        const isPdfMime = file.type === "application/pdf" || file.type === "application/x-pdf";
        const isPdfExt = file.name.toLowerCase().endsWith(".pdf");
        if (!isPdfMime && !isPdfExt) {
            showToast("Only PDF documents are supported for semantic indexing.");
            return;
        }
        if (file.size > 10 * 1024 * 1024) {
            showToast("PDF must be 10MB or smaller.");
            return;
        }

        try {
            setUploading(true);
            setUploadStatus(`Extracting text, chunking and generating embeddings for "${file.name}"...`);
            const res = await uploadDocument(file, token, visibility, collectionName);
            setUploadStatus(`Indexed ${res.totalChunks} chunks successfully`);
            await loadAppData();
            showToast(`Indexed ${file.name} (${res.totalChunks} chunks)`);
        } catch (err) {
            showToast(`Upload failed: ${err.message}`);
        } finally {
            setUploading(false);
            setUploadStatus("");
        }
    };

    // Delete Document
    const handleDeleteDocument = async (id, fileName) => {
        if (!window.confirm(`Delete "${fileName}"? This will permanently remove its vector chunks from the database.`)) {
            return;
        }
        try {
            await deleteDocument(id, token);
            await loadAppData();
            if (selectedDocumentId === id) {
                setSelectedDocumentId(null);
            }
            setSessions(prev =>
                prev.map(s => {
                    const nextIds = Array.isArray(s.targetDocumentIds)
                        ? s.targetDocumentIds.filter(docId => docId !== id)
                        : [];
                    const wasTarget = s.targetDocumentId === id || (Array.isArray(s.targetDocumentIds) && s.targetDocumentIds.includes(id));
                    if (!wasTarget) return s;
                    const names = nextIds
                        .map(docId => documents.find(d => d._id === docId)?.fileName)
                        .filter(Boolean);
                    return {
                        ...s,
                        targetDocumentId: nextIds.length === 1 ? nextIds[0] : null,
                        targetDocumentIds: nextIds,
                        targetDocumentName: names.join(", ") || null
                    };
                })
            );
            if (selectedDocDetails?.document?._id === id) {
                setSelectedDocDetails(null);
            }
            showToast(`Deleted ${fileName}`);
        } catch (err) {
            showToast(`Delete failed: ${err.message}`);
        }
    };

    // Update Document (e.g. rename, visibility, collection)
    const handleUpdateDocument = async (id, updates) => {
        try {
            await updateDocument(id, updates, token);
            await loadAppData();
            return true;
        } catch (err) {
            showToast(`Update failed: ${err.message}`);
            return false;
        }
    };

    // Inspect Document Chunks
    const handleInspectDocument = async (id) => {
        setLoadingChunks(true);
        setSelectedDocDetails({ document: null, chunks: [] });
        try {
            const data = await getDocumentChunks(id, token);
            setSelectedDocDetails(data);
        } catch (err) {
            showToast(`Failed to load chunks: ${err.message}`);
            setSelectedDocDetails(null);
        } finally {
            setLoadingChunks(false);
        }
    };

    // Move Document between Collections
    const handleMoveDocument = async (docId, newCollectionName) => {
        await handleUpdateDocument(docId, { collectionName: newCollectionName });
    };

    // Create New Collection
    const handleCreateCollection = (name) => {
        setCollections(prev => {
            if (prev.find(c => c.name.toLowerCase() === name.toLowerCase())) return prev;
            return [...prev, { name, count: 0, internalCount: 0, privateCount: 0 }];
        });
    };

    // Select collection to chat with
    const handleSelectCollectionForChat = (collectionName) => {
        setSelectedCollection(collectionName);
        setActiveView("chat");
        showToast(`Chat scope set to: ${collectionName}`);
    };

    // Live Benchmark Execution
    const handleRunBenchmark = async () => {
        if (documents.length === 0) {
            showToast("Upload at least one PDF document before running a live benchmark.");
            return;
        }
        setBenchmarkRunning(true);
        showToast("Executing live vector & LLM latency test...");
        try {
            const t0 = Date.now();
            const targetDoc = documents[0];
            const data = await askQuestion(`Summarize the main topic of ${targetDoc.fileName}`, token, {
                topK,
                minSimilarity,
                mode: "brief",
                documentId: targetDoc._id
            });
            const clientRoundTrip = Date.now() - t0;
            setLastTelemetry({
                ...data.metrics,
                clientRoundTripMs: clientRoundTrip
            });
            showToast(`Benchmark complete: ${data.metrics?.totalTimeMs ?? clientRoundTrip}ms response latency!`);
        } catch (err) {
            showToast(`Benchmark failed: ${err.message}`);
        } finally {
            setBenchmarkRunning(false);
        }
    };

    // Export Chat Markdown
    const handleExportMarkdown = () => {
        if (chatHistory.length === 0) {
            showToast("No messages to export");
            return;
        }
        let md = `# DocuMind Research Transcript\nExported: ${new Date().toLocaleString()}\nUser: ${user?.name}\nMode: ${ragMode}\nScope: ${selectedCollection}\n\n---\n\n`;
        chatHistory.forEach((msg) => {
            md += `### ${msg.role === "user" ? "Query" : "DocuMind Knowledge Response"}\n*${msg.time}*\n\n${msg.text}\n\n`;
            if (msg.sources && msg.sources.length > 0) {
                md += `**Grounded Citations:**\n`;
                msg.sources.forEach((s, sIdx) => {
                    md += `- Source ${sIdx + 1}: *${s.fileName}* (Page ${s.pageNumber || 1}) — Cosine Score: ${(s.score * 100).toFixed(1)}%\n`;
                });
                md += `\n`;
            }
            md += `---\n\n`;
        });

        const blob = new Blob([md], { type: "text/markdown" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `documind-session-${Date.now()}.md`;
        a.style.display = "none";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        showToast("Exported session to Markdown (.md)");
    };

    // Auth Screen
    if (token && !user && authChecking) {
        return (
            <div className="documind-auth-viewport" data-ui="true">
                <div className="auth-card-shell" style={{ textAlign: "center" }}>
                    <h2 style={{ margin: 0 }}>DocuMind</h2>
                    <p style={{ opacity: 0.75, marginTop: 8 }}>Verifying workspace session...</p>
                </div>
            </div>
        );
    }

    if (!token || !user) {
        return (
            <AuthView
                onLogin={handleLogin}
                onRegister={handleRegister}
                loading={authLoading}
                error={authError}
                showToast={showToast}
            />
        );
    }

    // Chat with Specific Document directly without re-uploading
    const handleChatWithDocument = (docId) => {
        const doc = documents.find(d => d._id === docId);
        const fileName = doc ? doc.fileName : "Document";

        // Check if an existing session is already scoped to this document and empty, or create a new dedicated thread
        const existingSession = sessions.find(s => s.targetDocumentId === docId && (!s.messages || s.messages.length === 0));

        let sessionIdToActivate;
        if (existingSession) {
            sessionIdToActivate = existingSession.id;
        } else {
            const newId = "session_" + Date.now();
            const newSession = {
                id: newId,
                title: `Chat: ${fileName.slice(0, 24)}`,
                messages: [],
                targetDocumentId: docId,
                targetDocumentIds: [docId],
                targetDocumentName: fileName,
                timestamp: Date.now()
            };
            setSessions(prev => [newSession, ...prev]);
            sessionIdToActivate = newId;
        }

        setSelectedDocumentId(docId);
        setSelectedCollection("All");
        setActiveSessionId(sessionIdToActivate);
        setActiveView("chat");
        showToast(`Locked chat to "${fileName}". All questions will reference this document only!`);
    };

    return (
        <div className="documind-application-shell" data-ui="true">
            {/* Sidebar Navigation */}
            <Sidebar
                activeView={activeView}
                setActiveView={setActiveView}
                sessions={sessions}
                activeSessionId={activeSessionId}
                setActiveSessionId={setActiveSessionId}
                onNewChat={handleNewChat}
                onDeleteSession={handleDeleteSession}
                onRenameSession={handleRenameSession}
                documentCount={documents.length}
                collectionCount={collections.length}
                user={user}
                onLogout={handleLogout}
                onSwitchAccount={handleSwitchAccount}
                isOpen={sidebarOpen}
                onToggleOpen={() => setSidebarOpen(prev => !prev)}
            />

            {/* Main Stage Viewport */}
            <div className="documind-main-viewport">
                <button
                    type="button"
                    className="mobile-sidebar-trigger"
                    onClick={() => setSidebarOpen(prev => !prev)}
                    aria-label={sidebarOpen ? "Close navigation menu" : "Open navigation menu"}
                >
                    <span>{sidebarOpen ? "✕ Close Menu" : "☰ Menu"}</span>
                </button>
                {activeView === "chat" && (
                    <ChatView
                        chatHistory={chatHistory}
                        asking={asking}
                        onAsk={handleAsk}
                        onRetry={(query) => handleAsk(query)}
                        documents={documents}
                        collections={collections}
                        selectedCollection={selectedCollection}
                        setSelectedCollection={setSelectedCollection}
                        selectedDocumentId={activeDocumentId}
                        selectedDocumentIds={currentSession?.targetDocumentIds || []}
                        onSelectDocument={handleSelectDocument}
                        onToggleDocument={handleToggleDocument}
                        targetDocumentName={currentSession?.targetDocumentName}
                        onInspectCitation={(source) => source?.documentId && handleInspectDocument(source.documentId)}
                        ragMode={ragMode}
                        setRagMode={setRagMode}
                        speechRate={speechRate}
                        onInspectDocument={handleInspectDocument}
                        onNavigateToUpload={() => setActiveView("documents")}
                        onExportMarkdown={handleExportMarkdown}
                        onStopGeneration={handleStopGeneration}
                        showToast={showToast}
                        user={user}
                        onLogout={handleLogout}
                        onSwitchAccount={handleSwitchAccount}
                        onOpenSettings={() => setActiveView("settings")}
                    />
                )}

                {activeView === "documents" && (
                    <DocumentsView
                        documents={documents}
                        collections={collections}
                        onUpload={handleUpload}
                        onDelete={handleDeleteDocument}
                        onUpdateDocument={handleUpdateDocument}
                        onInspectDocument={handleInspectDocument}
                        onChatWithDocument={handleChatWithDocument}
                        uploading={uploading}
                        uploadStatus={uploadStatus}
                        showToast={showToast}
                    />
                )}

                {activeView === "collections" && (
                    <CollectionsView
                        collections={collections}
                        documents={documents}
                        onSelectCollectionForChat={handleSelectCollectionForChat}
                        onCreateCollection={handleCreateCollection}
                        onMoveDocument={handleMoveDocument}
                        showToast={showToast}
                    />
                )}

                {activeView === "settings" && (
                    <SettingsView
                        user={user}
                        onLogout={handleLogout}
                        topK={topK}
                        setTopK={setTopK}
                        minSimilarity={minSimilarity}
                        setMinSimilarity={setMinSimilarity}
                        ragMode={ragMode}
                        setRagMode={setRagMode}
                        speechRate={speechRate}
                        setSpeechRate={setSpeechRate}
                        documentsCount={documents.length}
                        collectionsCount={collections.length}
                        onRunBenchmark={handleRunBenchmark}
                        benchmarkRunning={benchmarkRunning}
                        lastTelemetry={lastTelemetry}
                        showToast={showToast}
                    />
                )}
            </div>

            {/* Deep-Dive Chunk Inspector Drawer */}
            {selectedDocDetails && (
                <ChunkInspectorModal
                    details={selectedDocDetails}
                    loading={loadingChunks}
                    onClose={() => setSelectedDocDetails(null)}
                />
            )}

            {/* Toast Notification Banner */}
            {toastMessage && (
                <div className="documind-toast-notification">
                    <span>{toastMessage}</span>
                </div>
            )}
        </div>
    );
}

export default App;