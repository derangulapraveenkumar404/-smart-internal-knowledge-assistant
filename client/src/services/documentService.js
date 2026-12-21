const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

const notifyUnauthorized = () => {
    window.dispatchEvent(new CustomEvent("documind:unauthorized"));
};

const parseJson = async (response, { notifyOn401 = true } = {}) => {
    const data = await response.json().catch(() => ({}));

    if (response.status === 401 && notifyOn401) {
        notifyUnauthorized();
    }

    if (!response.ok) {
        throw new Error(data.message || "Request failed");
    }

    return data;
};

export const registerUser = async (name, email, password) => {
    const response = await fetch(`${API_URL}/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password })
    });
    return parseJson(response, { notifyOn401: false });
};

export const loginUser = async (email, password) => {
    const response = await fetch(`${API_URL}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password })
    });
    return parseJson(response, { notifyOn401: false });
};

export const getProfile = async (token) => {
    const response = await fetch(`${API_URL}/auth/profile`, {
        headers: { Authorization: `Bearer ${token}` }
    });
    return parseJson(response);
};

export const testBackend = async () => {
    const response = await fetch(`${API_URL}/test`);
    return parseJson(response);
};

export const uploadDocument = async (file, token, visibility = "internal", collectionName = "General") => {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("visibility", visibility);
    formData.append("collectionName", collectionName);

    const response = await fetch(`${API_URL}/documents/upload`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData
    });
    return parseJson(response);
};

export const getMyDocuments = async (token) => {
    const response = await fetch(`${API_URL}/documents/my-documents`, {
        headers: { Authorization: `Bearer ${token}` }
    });
    return parseJson(response);
};

export const getCollections = async (token) => {
    const response = await fetch(`${API_URL}/documents/meta/collections`, {
        headers: { Authorization: `Bearer ${token}` }
    });
    return parseJson(response);
};

export const updateDocument = async (id, updates, token) => {
    const response = await fetch(`${API_URL}/documents/${id}`, {
        method: "PATCH",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(updates)
    });
    return parseJson(response);
};

export const deleteDocument = async (id, token) => {
    const response = await fetch(`${API_URL}/documents/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` }
    });
    return parseJson(response);
};

export const getDocumentChunks = async (id, token) => {
    const response = await fetch(`${API_URL}/documents/${id}/chunks`, {
        headers: { Authorization: `Bearer ${token}` }
    });
    return parseJson(response);
};

export const askQuestion = async (question, token, options = {}) => {
    const response = await fetch(`${API_URL}/rag/ask`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`
        },
        signal: options.signal,
        body: JSON.stringify({
            question,
            topK: options.topK,
            minSimilarity: options.minSimilarity,
            mode: options.mode,
            collectionName: options.collectionName,
            documentId: options.documentId,
            documentIds: options.documentIds,
            history: options.history || []
        })
    });
    return parseJson(response);
};
