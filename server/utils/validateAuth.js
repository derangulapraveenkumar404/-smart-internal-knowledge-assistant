const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;
const MAX_NAME_LENGTH = 80;

const validateEmail = (email) => {
    if (typeof email !== "string") {
        return "Email is required";
    }

    const normalized = email.trim().toLowerCase();

    if (!normalized) {
        return "Email is required";
    }

    if (normalized.length > 254 || !EMAIL_PATTERN.test(normalized)) {
        return "Enter a valid email address";
    }

    return null;
};

const validatePassword = (password) => {
    if (typeof password !== "string" || !password) {
        return "Password is required";
    }

    if (password.length < MIN_PASSWORD_LENGTH) {
        return `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
    }

    if (password.length > MAX_PASSWORD_LENGTH) {
        return `Password must be at most ${MAX_PASSWORD_LENGTH} characters`;
    }

    return null;
};

const validateName = (name) => {
    if (typeof name !== "string" || !name.trim()) {
        return "Name is required";
    }

    if (name.trim().length > MAX_NAME_LENGTH) {
        return `Name must be at most ${MAX_NAME_LENGTH} characters`;
    }

    return null;
};

module.exports = {
    EMAIL_PATTERN,
    MIN_PASSWORD_LENGTH,
    validateEmail,
    validatePassword,
    validateName
};
