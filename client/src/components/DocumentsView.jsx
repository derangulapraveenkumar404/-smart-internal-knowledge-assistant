import { useState, useRef } from "react";
import { Icons } from "./Icons";

export function DocumentsView({
    documents,
    collections,
    onUpload,
    onDelete,
    onUpdateDocument,
    onInspectDocument,
    onChatWithDocument,
    uploading,
    uploadStatus,
    showToast
}) {
    const [searchQuery, setSearchQuery] = useState("");
    const [selectedVisibilityFilter, setSelectedVisibilityFilter] = useState("all");
    const [selectedCollectionFilter, setSelectedCollectionFilter] = useState("all");
    const [uploadVisibility, setUploadVisibility] = useState("internal");
    const [uploadCollection, setUploadCollection] = useState("General");
    const [isDragging, setIsDragging] = useState(false);

    const fileInputRef = useRef(null);

    // Format bytes
    const formatSize = (bytes) => {
        if (!bytes) return "—";
        if (bytes < 1024) return bytes + " B";
        if (bytes < 1048576) return (bytes / 1024).toFixed(1) + " KB";
        return (bytes / 1048576).toFixed(1) + " MB";
    };

    // Filter documents
    const filteredDocs = documents.filter(doc => {
        const matchesQuery = doc.fileName.toLowerCase().includes(searchQuery.toLowerCase()) ||
            (doc.collectionName && doc.collectionName.toLowerCase().includes(searchQuery.toLowerCase()));
        const matchesVis = selectedVisibilityFilter === "all" || doc.visibility === selectedVisibilityFilter;
        const matchesColl = selectedCollectionFilter === "all" || (doc.collectionName || "General") === selectedCollectionFilter;
        return matchesQuery && matchesVis && matchesColl;
    });

    const handleFileSelected = (e) => {
        const file = e.target.files?.[0];
        if (file) {
            onUpload(file, uploadVisibility, uploadCollection);
            e.target.value = "";
        }
    };

    const handleDrop = (e) => {
        e.preventDefault();
        setIsDragging(false);
        const file = e.dataTransfer.files?.[0];
        if (file) {
            onUpload(file, uploadVisibility, uploadCollection);
        }
    };

    const toggleVisibility = async (doc) => {
        const newVis = doc.visibility === "internal" ? "private" : "internal";
        const updated = await onUpdateDocument(doc._id, { visibility: newVis });
        if (updated) {
            showToast(`Document visibility updated to ${newVis}`);
        }
    };

    const readyCount = documents.filter(d => d.status === "completed").length;
    const internalCount = documents.filter(d => d.visibility === "internal").length;
    const privateCount = documents.length - internalCount;

    return (
        <div className="documind-documents-view">
            {/* View Header */}
            <div className="doc-view-header">
                <div>
                    <h1 className="doc-view-title">Documents</h1>
                    <p className="doc-view-subtitle">
                        Upload PDFs, monitor indexing status, and manage internal or private access.
                    </p>
                </div>
                <button
                    className="primary-upload-button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploading}
                >
                    <Icons.Upload />
                    <span>{uploading ? "Uploading..." : "Upload PDF"}</span>
                </button>
            </div>

            {/* Factual Library Summary Strip */}
            <div className="doc-summary-strip" aria-label="Document library summary">
                <div className="summary-stat">
                    <span className="summary-stat-label">Total</span>
                    <span className="summary-stat-value">{documents.length}</span>
                </div>
                <div className="summary-stat">
                    <span className="summary-stat-label">Ready</span>
                    <span className="summary-stat-value">{readyCount}</span>
                </div>
                <div className="summary-stat">
                    <span className="summary-stat-label">Internal</span>
                    <span className="summary-stat-value">{internalCount}</span>
                </div>
                <div className="summary-stat">
                    <span className="summary-stat-label">Private</span>
                    <span className="summary-stat-value">{privateCount}</span>
                </div>
            </div>

            {/* Hidden File Input */}
            <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf"
                style={{ display: "none" }}
                onChange={handleFileSelected}
            />

            {/* Drag and Drop Ingestion Zone */}
            <div
                className={`dropzone-container ${isDragging ? "dragging" : ""}`}
                onDragOver={e => { e.preventDefault(); setIsDragging(true); }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
            >
                <div className="dropzone-icon">
                    <Icons.Upload />
                </div>
                <div className="dropzone-text-block">
                    <span className="dropzone-main-text">
                        {uploading ? uploadStatus : "Drop a PDF file here, or click to browse"}
                    </span>
                    <span className="dropzone-sub-text">
                        Text-based PDFs up to 10 MB. Text is extracted, chunked, and indexed automatically.
                    </span>
                    {uploading && (
                        <div className="upload-progress-track" role="progressbar" aria-busy="true">
                            <div className="upload-progress-fill" />
                        </div>
                    )}
                </div>

                <div className="dropzone-settings-row" onClick={e => e.stopPropagation()}>
                    <div className="dropzone-field">
                        <label>Visibility:</label>
                        <select
                            value={uploadVisibility}
                            onChange={e => setUploadVisibility(e.target.value)}
                        >
                            <option value="internal">Internal (Organization)</option>
                            <option value="private">Private (Only me)</option>
                        </select>
                    </div>

                    <div className="dropzone-field">
                        <label>Collection:</label>
                        <input
                            type="text"
                            placeholder="e.g. Telecom, TinyML"
                            value={uploadCollection}
                            onChange={e => setUploadCollection(e.target.value)}
                        />
                    </div>
                </div>
            </div>

            {/* Filters Bar */}
            <div className="doc-filters-bar">
                <div className="search-box">
                    <Icons.Search />
                    <input
                        type="text"
                        placeholder="Search by file name or collection..."
                        value={searchQuery}
                        onChange={e => setSearchQuery(e.target.value)}
                    />
                </div>

                <div className="filter-dropdowns">
                    <select
                        value={selectedVisibilityFilter}
                        onChange={e => setSelectedVisibilityFilter(e.target.value)}
                    >
                        <option value="all">All Visibilities</option>
                        <option value="internal">Internal Only</option>
                        <option value="private">Private Only</option>
                    </select>

                    <select
                        value={selectedCollectionFilter}
                        onChange={e => setSelectedCollectionFilter(e.target.value)}
                    >
                        <option value="all">All Collections</option>
                        {collections.map(c => (
                            <option key={c.name} value={c.name}>{c.name}</option>
                        ))}
                    </select>
                </div>
            </div>

            {/* Documents Table */}
            <div className="doc-table-wrap">
                <table className="documind-table">
                    <thead>
                        <tr>
                            <th>Document Name</th>
                            <th>Collection</th>
                            <th>Pages</th>
                            <th>Size</th>
                            <th>Visibility</th>
                            <th>Status</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filteredDocs.length === 0 ? (
                            <tr>
                                <td colSpan={7} className="empty-table-cell">
                                    No documents found matching your filter criteria.
                                </td>
                            </tr>
                        ) : (
                            filteredDocs.map(doc => {
                                const isReady = doc.status === "completed";
                                const isInternal = doc.visibility === "internal";

                                return (
                                    <tr key={doc._id}>
                                        <td className="doc-name-cell">
                                            <Icons.Files />
                                            <div className="doc-title-stack">
                                                <span className="doc-title-text" title={doc.fileName}>
                                                    {doc.fileName}
                                                </span>
                                                <span className="doc-date-sub">
                                                    {new Date(doc.createdAt).toLocaleDateString()}
                                                </span>
                                            </div>
                                        </td>
                                        <td>
                                            <span className="collection-tag">
                                                {doc.collectionName || "General"}
                                            </span>
                                        </td>
                                        <td>{doc.pageCount ?? 0} p.</td>
                                        <td>{formatSize(doc.fileSize)}</td>
                                        <td>
                                            <button
                                                className={`visibility-pill-btn ${isInternal ? "internal" : "private"}`}
                                                onClick={() => toggleVisibility(doc)}
                                                title={`Click to switch to ${isInternal ? "private" : "internal"}`}
                                            >
                                                {isInternal ? <Icons.Globe /> : <Icons.Lock />}
                                                <span>{isInternal ? "Internal" : "Private"}</span>
                                            </button>
                                        </td>
                                        <td>
                                            <span className={`status-pill ${isReady ? "ready" : (doc.status === "failed" ? "failed" : "processing")}`}>
                                                <span className="status-dot" />
                                                {isReady ? "Ready" : (doc.status === "failed" ? "Failed" : doc.status)}
                                            </span>
                                        </td>
                                        <td className="doc-actions-cell">
                                            <button
                                                className="table-action-btn chat-direct-btn"
                                                title={`Ask questions directly about "${doc.fileName}" without re-uploading`}
                                                onClick={() => onChatWithDocument && onChatWithDocument(doc._id)}
                                            >
                                                <Icons.Chat />
                                                <span>Chat with File</span>
                                            </button>
                                            <button
                                                className="table-action-btn"
                                                title="Inspect Chunks and Embeddings"
                                                onClick={() => onInspectDocument(doc._id)}
                                            >
                                                <Icons.Eye />
                                                <span>Chunks</span>
                                            </button>
                                            <button
                                                className="table-action-btn delete"
                                                title="Delete Document"
                                                onClick={() => onDelete(doc._id, doc.fileName)}
                                            >
                                                <Icons.Trash />
                                            </button>
                                        </td>
                                    </tr>
                                );
                            })
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
