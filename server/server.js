require("dotenv").config();

const fs = require("fs");
const path = require("path");
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");

const validateEnv = require("./config/validateEnv");
const connectDB = require("./config/db");
const authRoutes = require("./routes/authRoutes");
const documentRoutes = require("./routes/documentRoutes");
const ragRoutes = require("./routes/ragRoutes");
const createRateLimiter = require("./utils/rateLimit");

const app = express();

if (process.env.NODE_ENV === "production") {
    app.set("trust proxy", 1);
}

const allowedOrigins = (process.env.CLIENT_ORIGIN || "http://localhost:5173")
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean);

app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-DNS-Prefetch-Control", "off");
    next();
});

app.use(cors({
    origin: (origin, callback) => {
        if (!origin) {
            return callback(null, true);
        }

        const isLocalDev = process.env.NODE_ENV !== "production" &&
            /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin);
        if (isLocalDev || allowedOrigins.includes(origin)) {
            return callback(null, true);
        }

        return callback(new Error("Not allowed by CORS"));
    },
    credentials: true,
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"]
}));

app.use(express.json({ limit: "200kb" }));

const apiLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 120,
    message: "Too many API requests. Please slow down."
});

app.use("/api", apiLimiter);
app.use("/api/auth", authRoutes);
app.use("/api/documents", documentRoutes);
app.use("/api/rag", ragRoutes);

app.get("/api/test", (req, res) => {
    res.json({
        success: true,
        message: "DocuMind API is healthy",
        database: mongoose.connection.readyState === 1 ? "connected" : "disconnected",
        timestamp: new Date().toISOString()
    });
});

app.get("/", (req, res) => {
    res.send("DocuMind — Smart Internal Knowledge Assistant API");
});

app.use("/api", (req, res) => {
    res.status(404).json({ message: "API route not found" });
});

app.use((err, req, res, next) => {
    console.error("Server error:", err.message || err);

    if (err.type === "entity.parse.failed" || err instanceof SyntaxError) {
        return res.status(400).json({ message: "Invalid JSON request body" });
    }

    if (err.message === "Not allowed by CORS") {
        return res.status(403).json({ message: "Origin not allowed" });
    }

    if (err.name === "MulterError") {
        if (err.code === "LIMIT_FILE_SIZE") {
            return res.status(400).json({ message: "PDF must be 10MB or smaller" });
        }
        return res.status(400).json({ message: "File upload failed" });
    }

    if (err.message === "Only PDF files are allowed") {
        return res.status(400).json({ message: err.message });
    }

    return res.status(err.status || 500).json({
        message: "Internal server error"
    });
});

const PORT = process.env.PORT || 5000;

if (require.main === module) {
    validateEnv();

    const uploadsDir = path.resolve(__dirname, "uploads");
    if (!fs.existsSync(uploadsDir)) {
        fs.mkdirSync(uploadsDir, { recursive: true });
    }

    connectDB().then(() => {
        const httpServer = app.listen(PORT, () => {
            console.log(`Server running on http://localhost:${PORT}`);
        });

        const shutdown = (signal) => {
            console.log(`${signal} received. Closing server gracefully.`);
            httpServer.close(() => {
                mongoose.connection.close(false).finally(() => process.exit(0));
            });
            setTimeout(() => process.exit(1), 10000).unref();
        };

        process.on("SIGTERM", () => shutdown("SIGTERM"));
        process.on("SIGINT", () => shutdown("SIGINT"));
    });
}

module.exports = app;
