import { useState, useRef, useEffect } from "react";
import { Icons } from "./Icons";

export function ProfileMenu({
    user,
    onLogout,
    onSwitchAccount,
    onOpenSettings,
    variant = "sidebar", // "sidebar" | "header"
    collapsed = false
}) {
    const [isOpen, setIsOpen] = useState(false);
    const containerRef = useRef(null);

    // Close when clicking outside
    useEffect(() => {
        const handleClickOutside = (e) => {
            if (containerRef.current && !containerRef.current.contains(e.target)) {
                setIsOpen(false);
            }
        };

        const handleEscape = (e) => {
            if (e.key === "Escape") {
                setIsOpen(false);
            }
        };

        if (isOpen) {
            document.addEventListener("mousedown", handleClickOutside);
            document.addEventListener("keydown", handleEscape);
        }

        return () => {
            document.removeEventListener("mousedown", handleClickOutside);
            document.removeEventListener("keydown", handleEscape);
        };
    }, [isOpen]);

    const handleAction = (callback) => {
        setIsOpen(false);
        if (typeof callback === "function") {
            callback();
        }
    };

    const initial = user?.name ? user.name.trim().charAt(0).toUpperCase() : "U";
    const userName = user?.name || "Authenticated User";
    const userEmail = user?.email || "internal@documind.ai";
    const userRole = user?.role || "Member";

    return (
        <div
            className={`documind-profile-widget-root variant-${variant} ${collapsed ? "is-collapsed" : ""} ${isOpen ? "menu-open" : ""}`}
            ref={containerRef}
        >
            {/* Trigger Button */}
            {variant === "sidebar" ? (
                <button
                    type="button"
                    className="sidebar-profile-trigger-btn"
                    onClick={() => setIsOpen(prev => !prev)}
                    title={collapsed ? `${userName} (${userEmail}) — Click for Profile, Login & Logout` : "Account & Profile"}
                    aria-haspopup="true"
                    aria-expanded={isOpen}
                >
                    <div className="user-avatar-initial">
                        <span>{initial}</span>
                        <span className="online-indicator-dot" title="Active Session" />
                    </div>

                    {!collapsed && (
                        <>
                            <div className="user-identity-text">
                                <span className="user-name-line">{userName}</span>
                                <span className="user-email-line">{userEmail}</span>
                            </div>
                            <div className={`profile-chevron-icon ${isOpen ? "flipped" : ""}`}>
                                <Icons.ChevronDown />
                            </div>
                        </>
                    )}
                </button>
            ) : (
                <button
                    type="button"
                    className="header-profile-trigger-btn"
                    onClick={() => setIsOpen(prev => !prev)}
                    title={`${userName} — Click for Profile, Login & Logout`}
                    aria-haspopup="true"
                    aria-expanded={isOpen}
                >
                    <div className="header-avatar-initial">
                        <span>{initial}</span>
                        <span className="online-indicator-dot" />
                    </div>
                    <span className="header-user-name">{userName}</span>
                    <div className={`header-chevron-icon ${isOpen ? "flipped" : ""}`}>
                        <Icons.ChevronDown />
                    </div>
                </button>
            )}

            {/* Popover Dropdown Menu */}
            {isOpen && (
                <div
                    className={`profile-dropdown-card ${variant === "sidebar" ? "placement-up" : "placement-down"}`}
                    role="menu"
                >
                    {/* User Header Details */}
                    <div className="profile-dropdown-header">
                        <div className="profile-header-avatar">
                            <span>{initial}</span>
                        </div>
                        <div className="profile-header-info">
                            <div className="profile-header-name">{userName}</div>
                            <div className="profile-header-email">{userEmail}</div>
                            <div className="profile-badge-row">
                                <span className="role-chip">{userRole.toUpperCase()}</span>
                                <span className="status-chip">
                                    <span className="status-dot" />
                                    Active
                                </span>
                            </div>
                        </div>
                    </div>

                    <div className="profile-dropdown-divider" />

                    {/* Actions List */}
                    <div className="profile-dropdown-actions">
                        {/* 1. Account Settings & Profile */}
                        {onOpenSettings && (
                            <button
                                type="button"
                                className="profile-action-item"
                                onClick={() => handleAction(onOpenSettings)}
                                role="menuitem"
                            >
                                <div className="action-icon-box">
                                    <Icons.Settings />
                                </div>
                                <div className="action-text-block">
                                    <span className="action-title">Account & Settings</span>
                                    <span className="action-subtitle">View profile details & permissions</span>
                                </div>
                            </button>
                        )}

                        {/* 2. Switch Account / Login */}
                        <button
                            type="button"
                            className="profile-action-item"
                            onClick={() => handleAction(onSwitchAccount)}
                            role="menuitem"
                            title="Sign in with a different account"
                        >
                            <div className="action-icon-box switch-icon">
                                <Icons.LogIn />
                            </div>
                            <div className="action-text-block">
                                <span className="action-title">Switch Account / Sign In</span>
                                <span className="action-subtitle">Log in as a different team member</span>
                            </div>
                        </button>

                        <div className="profile-dropdown-divider subtle" />

                        {/* 3. Logout */}
                        <button
                            type="button"
                            className="profile-action-item danger-item"
                            onClick={() => handleAction(onLogout)}
                            role="menuitem"
                            title="Sign out of DocuMind"
                        >
                            <div className="action-icon-box logout-icon">
                                <Icons.Logout />
                            </div>
                            <div className="action-text-block">
                                <span className="action-title">Log Out</span>
                                <span className="action-subtitle">Safely exit current session</span>
                            </div>
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
