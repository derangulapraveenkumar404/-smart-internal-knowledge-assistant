const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "../.env") });

const mongoose = require("mongoose");
const User = require("../models/User");
const bcrypt = require("bcryptjs");

const createTestUser = async () => {
    try {
        await mongoose.connect(process.env.MONGO_URI);

        const email = process.env.TEST_USER_EMAIL || "testuser@example.com";
        const password = process.env.TEST_USER_PASSWORD;

        if (!password || password.length < 8) {
            console.error("Set TEST_USER_PASSWORD (>= 8 characters) in environment before running testRegister.js.");
            process.exitCode = 1;
            return;
        }

        const existingUser = await User.findOne({ email });

        if (existingUser) {
            console.log("Test user already exists.");
            return;
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        await User.create({
            name: "RAG Test User",
            email,
            password: hashedPassword
        });

        console.log("Test user created successfully.");
        console.log("Email:", email);
        console.log("Password:", password);

    } catch (error) {
        console.error("Error:", error.message);

    } finally {
        await mongoose.disconnect();
    }
};

createTestUser();