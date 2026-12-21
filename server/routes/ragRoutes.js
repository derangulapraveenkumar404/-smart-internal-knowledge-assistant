const express = require("express");

const protect = require("../middleware/authMiddleware");
const { askQuestion } = require("../controllers/ragController");
const createRateLimiter = require("../utils/rateLimit");

const router = express.Router();

const askLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 20,
    message: "Too many questions. Please wait a moment."
});

router.post("/ask", protect, askLimiter, askQuestion);

module.exports = router;