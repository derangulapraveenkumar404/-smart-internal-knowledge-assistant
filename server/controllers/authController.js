const bcrypt = require("bcryptjs");
const User = require("../models/User");
const generateToken = require("../utils/jwt");
const { validateEmail, validatePassword, validateName } = require("../utils/validateAuth");
const { serverError } = require("../utils/safeClientError");

const normalizeEmail = (email) => email.trim().toLowerCase();

const escapeRegex = (value) =>
    value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const findUserByEmail = async (email) => {
    const normalizedEmail = normalizeEmail(email);

    const exactUser = await User.findOne({ email: normalizedEmail });
    if (exactUser) {
        return exactUser;
    }

    return User.findOne({
        email: {
            $regex: `^${escapeRegex(normalizedEmail)}$`,
            $options: "i"
        }
    });
};

const publicUser = (user) => ({
    id: user._id,
    _id: user._id,
    name: user.name,
    email: user.email,
    role: user.role
});

const registerUser = async (req, res) => {
    try {
        const { name, email, password } = req.body || {};

        const nameError = validateName(name);
        if (nameError) {
            return res.status(400).json({ message: nameError });
        }

        const emailError = validateEmail(email);
        if (emailError) {
            return res.status(400).json({ message: emailError });
        }

        const passwordError = validatePassword(password);
        if (passwordError) {
            return res.status(400).json({ message: passwordError });
        }

        const normalizedEmail = normalizeEmail(email);
        const existingUser = await findUserByEmail(normalizedEmail);

        if (existingUser) {
            return res.status(409).json({
                message: "User already exists"
            });
        }

        const hashedPassword = await bcrypt.hash(password, 12);

        const user = await User.create({
            name: name.trim(),
            email: normalizedEmail,
            password: hashedPassword
        });

        return res.status(201).json({
            message: "User registered successfully",
            user: publicUser(user),
            token: generateToken(user._id)
        });
    } catch (error) {
        if (error?.code === 11000) {
            return res.status(409).json({
                message: "User already exists"
            });
        }
        return serverError(res, "Registration error:", error);
    }
};

const loginUser = async (req, res) => {
    try {
        const { email, password } = req.body || {};

        const emailError = validateEmail(email);
        if (emailError) {
            return res.status(400).json({ message: "Email and password are required" });
        }

        if (typeof password !== "string" || !password) {
            return res.status(400).json({ message: "Email and password are required" });
        }

        const user = await findUserByEmail(email);

        if (!user) {
            return res.status(401).json({
                message: "Invalid email or password"
            });
        }

        const isPasswordCorrect = await bcrypt.compare(password, user.password);

        if (!isPasswordCorrect) {
            return res.status(401).json({
                message: "Invalid email or password"
            });
        }

        return res.status(200).json({
            message: "Login successful",
            token: generateToken(user._id),
            user: publicUser(user)
        });
    } catch (error) {
        return serverError(res, "Login error:", error);
    }
};

const getProfile = async (req, res) => {
    try {
        const user = await User.findById(req.userId).select("_id name email role");

        if (!user) {
            return res.status(404).json({
                message: "User not found"
            });
        }

        return res.status(200).json({ user: publicUser(user) });
    } catch (error) {
        return serverError(res, "Profile error:", error);
    }
};

module.exports = {
    registerUser,
    loginUser,
    getProfile
};
