import { useState, useEffect } from "react";
import { Icons } from "./Icons";

export function ChunkInspectorModal({
    details,
    loading,
    onClose
}) {
    const [searchChunkQuery, setSearchChunkQuery] = useState("");

    useEffect(() => {
        const handleKeyDown = (event) => {
            if (event.key === "Escape") {
                onClose();
            }
        };
        document.addEventListener("keydown", handleKeyDown);
        return () => document.removeEventListener("keydown", handleKeyDown);
    }, [onClose]);

    if (!details && !loading) return null;

    const doc = details?.document;
    const allChunks = details?.chunks || [];

    const filteredChunks = allChunks.filter(c =>
        c.text.toLowerCase().includes(searchChunkQuery.toLowerCase())
    );

    return (
        <div className="modal-backdrop" onClick={onClose}>
            <div className="inspector-drawer-card" onClick={e => e.stopPropagation()}>
                {/* Header */}
                <div className="drawer-header">
                    <div className="drawer-title-stack">
                        <div className="drawer-badge-row">
                            <span className="drawer-badge">Vector Inspection</span>
                            {doc?.visibility && (
                                <span className={`visibility-mini-pill ${doc.visibility}`}>
                                    {doc.visibility}
                                </span>
                            )}
                        </div>
                        <h2 className="drawer-filename" title={doc?.fileName}>
                            {doc?.fileName || "Document Chunks"}
                        </h2>
                        <span className="drawer-sub">
                            {doc?.pageCount || 1} pages • {allChunks.length} indexed vector chunks
                        </span>
                    </div>

                    <button className="drawer-close-btn" onClick={onClose} title="Close drawer">
                        <Icons.Close />
                    </button>
                </div>

                {/* Search Bar */}
                <div className="drawer-search-bar">
                    <Icons.Search />
                    <input
                        type="text"
                        placeholder="Filter chunks by keyword..."
                        value={searchChunkQuery}
                        onChange={e => setSearchChunkQuery(e.target.value)}
                    />
                </div>

                {/* Chunks Stream */}
                <div className="drawer-chunks-scroll">
                    {loading ? (
                        <div className="drawer-loading-box">
                            <Icons.Refresh />
                            <span>Retrieving vector chunks from MongoDB...</span>
                        </div>
                    ) : filteredChunks.length === 0 ? (
                        <div className="drawer-empty-box">
                            No chunks match your search query.
                        </div>
                    ) : (
                        filteredChunks.map((chunk, idx) => (
                            <div key={chunk._id || idx} className="chunk-inspector-card">
                                <div className="chunk-card-meta">
                                    <div className="chunk-id-tag">
                                        Chunk #{chunk.chunkIndex + 1} of {allChunks.length}
                                    </div>
                                    <div className="chunk-pill-group">
                                        <span className="page-tag">Page {chunk.pageNumber || 1}</span>
                                        <span className="vector-tag">Vector indexed</span>
                                    </div>
                                </div>
                                <div className="chunk-text-content">
                                    {chunk.text}
                                </div>
                            </div>
                        ))
                    )}
                </div>
            </div>
        </div>
    );
}
