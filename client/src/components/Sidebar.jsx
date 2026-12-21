import { useState } from "react";
import { Icons } from "./Icons";
import { ProfileMenu } from "./ProfileMenu";

export function Sidebar({
    activeView,
    setActiveView,
    sessions,
    activeSessionId,
    setActiveSessionId,
    onNewChat,
    onDeleteSession,
    onRenameSession,
    documentCount,
    collectionCount,
    user,
    onLogout,
    onSwitchAccount,
    isOpen,
    onToggleOpen
}) {
    const [editingId, setEditingId] = useState(null);
    const [editTitle, setEditTitle] = useState("");
    const [searchQuery, setSearchQuery] = useState("");

    const startRename = (session, e) => {
        e.stopPropagation();
        setEditingId(session.id);
        setEditTitle(session.title);
    };

    const saveRename = (sessionId) => {
        if (editTitle.trim()) {
            onRenameSession(sessionId, editTitle.trim());
        }
        setEditingId(null);
    };

    const filteredSessions = sessions.filter(s =>
        s.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (s.targetDocumentName && s.targetDocumentName.toLowerCase().includes(searchQuery.toLowerCase()))
    );

    return (
        <aside className={`documind-sidebar ${isOpen ? "open" : "collapsed"}`}>
            {/* Brand Header */}
            <div className="sidebar-brand-row">
                <div className="brand-lockup" onClick={() => setActiveView("chat")}>
                    <div className="brand-icon-box">
                        <Icons.Logo />
                    </div>
                    <div className="brand-text-block">
                        <span className="brand-name">DocuMind</span>
                        <span className="brand-tag">Knowledge Engine</span>
                    </div>
                </div>
                <button
                    className="sidebar-collapse-toggle"
                    onClick={onToggleOpen}
                    title={isOpen ? "Collapse sidebar" : "Expand sidebar"}
                    aria-label="Toggle Sidebar"
                >
                    <Icons.Sidebar />
                </button>
            </div>

            {/* Primary Action: New Chat */}
            <div className="sidebar-action-wrap">
                <button
                    className="new-chat-button"
                    onClick={() => {
                        onNewChat();
                        setActiveView("chat");
                    }}
                >
                    <Icons.Plus />
                    <span>New Chat</span>
                </button>
            </div>

            {/* Core View Navigation */}
            <nav className="sidebar-nav-section">
                <button
                    className={`nav-tab-item ${activeView === "chat" ? "active" : ""}`}
                    onClick={() => setActiveView("chat")}
                >
                    <Icons.Chat />
                    <span className="nav-label">Chats</span>
                </button>

                <button
                    className={`nav-tab-item ${activeView === "documents" ? "active" : ""}`}
                    onClick={() => setActiveView("documents")}
                >
                    <Icons.Files />
                    <span className="nav-label">Documents</span>
                    {documentCount > 0 && <span className="nav-badge">{documentCount}</span>}
                </button>

                <button
                    className={`nav-tab-item ${activeView === "collections" ? "active" : ""}`}
                    onClick={() => setActiveView("collections")}
                >
                    <Icons.Collections />
                    <span className="nav-label">Collections</span>
                    {collectionCount > 0 && <span className="nav-badge">{collectionCount}</span>}
                </button>

                <button
                    className={`nav-tab-item ${activeView === "settings" ? "active" : ""}`}
                    onClick={() => setActiveView("settings")}
                >
                    <Icons.Settings />
                    <span className="nav-label">Settings</span>
                </button>
            </nav>

            {/* Recent Conversation Threads */}
            <div className="sidebar-threads-section">
                <div className="threads-header-row">
                    <span className="threads-header-label">Recent Conversations</span>
                    <span className="threads-count-badge">{sessions.length}</span>
                </div>

                {sessions.length > 2 && (
                    <div className="threads-search-bar">
                        <Icons.Search />
                        <input
                            type="text"
                            className="threads-search-input"
                            placeholder="Filter chats..."
                            value={searchQuery}
                            onChange={e => setSearchQuery(e.target.value)}
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                className="threads-search-clear"
                                onClick={() => setSearchQuery("")}
                                title="Clear filter"
                            >
                                <Icons.Close />
                            </button>
                        )}
                    </div>
                )}

                <div className="threads-scroll-container">
                    {filteredSessions.length === 0 ? (
                        <div className="threads-empty-state">
                            <span>No chats found</span>
                        </div>
                    ) : (
                        filteredSessions.map(s => {
                            const isActive = s.id === activeSessionId && activeView === "chat";
                            const isEditing = editingId === s.id;

                            return (
                                <div
                                    key={s.id}
                                    className={`thread-item-row ${isActive ? "active" : ""}`}
                                    onClick={() => {
                                        setActiveSessionId(s.id);
                                        setActiveView("chat");
                                    }}
                                >
                                    {s.targetDocumentName ? <Icons.FilePdf /> : <Icons.Chat />}
                                    {isEditing ? (
                                        <input
                                            type="text"
                                            className="thread-rename-input"
                                            value={editTitle}
                                            autoFocus
                                            onChange={e => setEditTitle(e.target.value)}
                                            onBlur={() => saveRename(s.id)}
                                            onKeyDown={e => {
                                                if (e.key === "Enter") saveRename(s.id);
                                                if (e.key === "Escape") setEditingId(null);
                                            }}
                                            onClick={e => e.stopPropagation()}
                                        />
                                    ) : (
                                        <span className="thread-title-text" title={s.targetDocumentName ? `${s.title} (Locked to ${s.targetDocumentName})` : s.title}>
                                            {s.title}
                                        </span>
                                    )}

                                    <div className="thread-hover-actions">
                                        <button
                                            className="thread-action-btn"
                                            title="Rename"
                                            onClick={e => startRename(s, e)}
                                        >
                                            <Icons.Edit />
                                        </button>
                                        <button
                                            className="thread-action-btn"
                                            title="Delete"
                                            onClick={e => {
                                                e.stopPropagation();
                                                onDeleteSession(s.id);
                                            }}
                                        >
                                            <Icons.Trash />
                                        </button>
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>
            </div>

            {/* User Profile Footer */}
            <div className="sidebar-user-footer">
                <ProfileMenu
                    user={user}
                    onLogout={onLogout}
                    onSwitchAccount={onSwitchAccount}
                    onOpenSettings={() => setActiveView("settings")}
                    variant="sidebar"
                    collapsed={!isOpen}
                />
            </div>
        </aside>
    );
}
