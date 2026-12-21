const express = require("express");

const {
    registerUser,
    loginUser,
    getProfile
} = require("../controllers/authController");

const protect = require("../middleware/authMiddleware");
const createRateLimiter = require("../utils/rateLimit");

const router = express.Router();

const authLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: Number.parseInt(process.env.AUTH_RATE_LIMIT_MAX || "20", 10),
    message: "Too many authentication attempts. Please try again later."
});

router.post("/login", authLimiter, loginUser);
router.post("/register", authLimiter, registerUser);
router.get("/profile", protect, getProfile);

module.exports = router;
