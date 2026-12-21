const clientError = (res, status, message) => {
    return res.status(status).json({ message });
};

const serverError = (res, logLabel, error) => {
    console.error(logLabel, error?.message || error);
    return res.status(500).json({ message: "Internal server error" });
};

module.exports = {
    clientError,
    serverError
};
