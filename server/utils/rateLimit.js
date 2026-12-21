const createRateLimiter = ({ windowMs = 15 * 60 * 1000, max = 20, message, maxEntries = 5000 } = {}) => {
    const hits = new Map();
    let lastPrune = 0;

    const prune = (now) => {
        if (now - lastPrune < windowMs && hits.size < maxEntries) {
            return;
        }
        lastPrune = now;
        for (const [key, entry] of hits.entries()) {
            if (now - entry.start > windowMs) {
                hits.delete(key);
            }
        }
        if (hits.size >= maxEntries) {
            const oldestKey = hits.keys().next().value;
            if (oldestKey !== undefined) {
                hits.delete(oldestKey);
            }
        }
    };

    return (req, res, next) => {
        const now = Date.now();
        prune(now);

        const key = req.ip || req.socket?.remoteAddress || "unknown";
        const current = hits.get(key);

        if (!current) {
            hits.set(key, { start: now, count: 1 });
            return next();
        }

        if (now - current.start > windowMs) {
            hits.set(key, { start: now, count: 1 });
            return next();
        }

        current.count += 1;

        if (current.count > max) {
            res.setHeader("Retry-After", Math.ceil(windowMs / 1000));
            return res.status(429).json({
                message: message || "Too many requests. Please try again later."
            });
        }

        return next();
    };
};

module.exports = createRateLimiter;
