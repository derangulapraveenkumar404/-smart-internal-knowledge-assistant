import { useState } from "react";
import { Icons } from "./Icons";

export function CollectionsView({
    collections,
    documents,
    onSelectCollectionForChat,
    onCreateCollection,
    onMoveDocument,
    showToast
}) {
    const [showNewModal, setShowNewModal] = useState(false);
    const [newCollectionName, setNewCollectionName] = useState("");
    const [selectedCollectionDetails, setSelectedCollectionDetails] = useState(null);

    const handleCreate = (e) => {
        e.preventDefault();
        const trimmed = newCollectionName.trim();
        if (!trimmed) return;
        onCreateCollection(trimmed);
        setNewCollectionName("");
        setShowNewModal(false);
        showToast(`Created collection: ${trimmed}`);
    };

    return (
        <div className="documind-collections-view">
            {/* Header */}
            <div className="collections-header-row">
                <div>
                    <h1 className="collections-title">Knowledge Collections</h1>
                    <p className="collections-subtitle">
                        Group related engineering reports, whitepapers, and manuals into targeted research workspaces.
                    </p>
                </div>
                <button
                    className="primary-collection-button"
                    onClick={() => setShowNewModal(true)}
                >
                    <Icons.Plus />
                    <span>Create Collection</span>
                </button>
            </div>

            {/* Collections Grid */}
            {collections.length === 0 ? (
                <div className="collections-empty-state">
                    <h3>No collections yet</h3>
                    <p>Create a collection or assign a collection name when uploading a PDF to organize related documents.</p>
                </div>
            ) : (
            <div className="collections-grid">
                {collections.map(col => {
                    const colDocs = documents.filter(d => (d.collectionName || "General") === col.name);

                    return (
                        <div key={col.name} className="collection-card">
                            <div className="col-card-header">
                                <div className="col-icon-name">
                                    <Icons.Collections />
                                    <h3 className="col-name">{col.name}</h3>
                                </div>
                                <span className="col-count-pill">{col.count} {col.count === 1 ? "doc" : "docs"}</span>
                            </div>

                            <p className="col-description">
                                Dedicated knowledge space containing {col.count} indexed PDF documents with {col.internalCount ?? 0} organization-wide references.
                            </p>

                            {/* Documents Preview */}
                            <div className="col-docs-preview-list">
                                {colDocs.slice(0, 3).map(d => (
                                    <div key={d._id} className="preview-doc-chip" title={d.fileName}>
                                        <Icons.FilePdf />
                                        <span>{d.fileName}</span>
                                    </div>
                                ))}
                                {colDocs.length > 3 && (
                                    <span className="preview-more-chip">+{colDocs.length - 3} more</span>
                                )}
                            </div>

                            {/* Card Footer Actions */}
                            <div className="col-card-footer">
                                <button
                                    className="col-chat-action-btn"
                                    onClick={() => onSelectCollectionForChat(col.name)}
                                >
                                    <Icons.Chat />
                                    <span>Query Collection</span>
                                </button>
                                <button
                                    className="col-details-btn"
                                    onClick={() => setSelectedCollectionDetails(col.name)}
                                >
                                    <span>View Docs ({colDocs.length})</span>
                                </button>
                            </div>
                        </div>
                    );
                })}
            </div>
            )}

            {/* Create Collection Modal */}
            {showNewModal && (
                <div className="modal-backdrop" onClick={() => setShowNewModal(false)}>
                    <div className="modal-content-card" onClick={e => e.stopPropagation()}>
                        <div className="modal-header">
                            <h3>Create New Collection</h3>
                            <button className="modal-close-btn" onClick={() => setShowNewModal(false)}>
                                <Icons.Close />
                            </button>
                        </div>
                        <form onSubmit={handleCreate}>
                            <div className="modal-field">
                                <label>Collection Name:</label>
                                <input
                                    type="text"
                                    autoFocus
                                    placeholder="e.g. Signal Processing, Firmware Architecture"
                                    value={newCollectionName}
                                    onChange={e => setNewCollectionName(e.target.value)}
                                />
                            </div>
                            <div className="modal-actions-row">
                                <button
                                    type="button"
                                    className="modal-cancel-btn"
                                    onClick={() => setShowNewModal(false)}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="modal-submit-btn"
                                    disabled={!newCollectionName.trim()}
                                >
                                    Create Collection
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Collection Details Drawer / Modal */}
            {selectedCollectionDetails && (
                <div className="modal-backdrop" onClick={() => setSelectedCollectionDetails(null)}>
                    <div className="modal-content-card wide" onClick={e => e.stopPropagation()}>
                        <div className="modal-header">
                            <div>
                                <h3>Documents in "{selectedCollectionDetails}"</h3>
                                <p className="modal-sub">
                                    Reassign documents to other collections or trigger instant queries.
                                </p>
                            </div>
                            <button className="modal-close-btn" onClick={() => setSelectedCollectionDetails(null)}>
                                <Icons.Close />
                            </button>
                        </div>

                        <div className="modal-docs-list">
                            {documents
                                .filter(d => (d.collectionName || "General") === selectedCollectionDetails)
                                .map(d => (
                                    <div key={d._id} className="modal-doc-row">
                                        <div className="modal-doc-info">
                                            <Icons.FilePdf />
                                            <span className="modal-doc-name">{d.fileName}</span>
                                            <span className="modal-doc-meta">
                                                {d.pageCount || 1} pages • {d.visibility}
                                            </span>
                                        </div>

                                        <div className="modal-doc-actions">
                                            <select
                                                value={selectedCollectionDetails}
                                                onChange={e => {
                                                    onMoveDocument(d._id, e.target.value);
                                                    showToast(`Moved ${d.fileName} to ${e.target.value}`);
                                                }}
                                            >
                                                <option disabled value="">Move to...</option>
                                                {collections.map(c => (
                                                    <option key={c.name} value={c.name}>{c.name}</option>
                                                ))}
                                            </select>
                                        </div>
                                    </div>
                                ))}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
