/**
 * Single source of truth for document visibility.
 *
 * Every read path (listing, chunk inspection, retrieval) must build its filter
 * here, otherwise the rules drift apart and one path leaks what another hides.
 *
 * - admins read everything
 * - "private" documents are readable only by their owner
 * - "internal" documents are readable by every authenticated user *when sharing
 *   is enabled*; set ALLOW_INTERNAL_SHARING=false for strict per-account isolation
 */

const isInternalSharingEnabled = () => process.env.ALLOW_INTERNAL_SHARING !== "false";

const buildVisibilityFilter = ({ userId, role, allowInternal = isInternalSharingEnabled() } = {}) => {
    if (role === "admin") {
        return {};
    }

    if (allowInternal) {
        return {
            $or: [
                { userId },
                { visibility: "internal" }
            ]
        };
    }

    return { userId };
};

module.exports = {
    buildVisibilityFilter,
    isInternalSharingEnabled
};
