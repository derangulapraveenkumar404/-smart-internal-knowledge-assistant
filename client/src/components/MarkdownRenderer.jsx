
import { useMemo } from "react";
import { marked } from "marked";
import DOMPurify from "dompurify";

// Escape HTML before inserting dynamic values into HTML attributes or content.
const escapeHtml = (value = "") => {
    return String(value).replace(/[&<>"']/g, (char) => {
        const entities = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        };

        return entities[char];
    });
};

// Custom Markdown code block renderer (copy button is injected safely post-sanitization).
const customRenderer = new marked.Renderer();

customRenderer.code = function ({ text = "", lang = "" }) {
    const language = String(lang || "code")
        .toLowerCase()
        .replace(/[^a-z0-9_+-]/g, "");

    const safeLanguage = escapeHtml(language || "code");
    const safeCode = escapeHtml(text);

    return `
        <div class="documind-code-box">
            <div class="code-box-header">
                <span class="code-box-lang">${safeLanguage}</span>
            </div>
            <pre><code class="language-${safeLanguage}">${safeCode}</code></pre>
        </div>
    `;
};

// Markdown configuration.
const markdownOptions = {
    renderer: customRenderer,
    breaks: true,
    gfm: true
};

const CITATION_REGEX = /\[(?:Source\s*)?(\d+)\](?!\()/gi;

const createCopyButtonElement = (doc) => {
    const btn = doc.createElement("button");
    btn.type = "button";
    btn.className = "copy-code-btn";
    btn.title = "Copy code to clipboard";
    btn.setAttribute("aria-label", "Copy code to clipboard");
    btn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg><span class="copy-label">Copy code</span>`;
    return btn;
};

const enhanceSanitizedHtml = (sanitizedHtml, sources) => {
    if (typeof document === "undefined") {
        return sanitizedHtml;
    }

    const container = document.createElement("div");
    container.innerHTML = sanitizedHtml;

    // Enforce safe external link attributes.
    container.querySelectorAll("a[href]").forEach((anchor) => {
        anchor.setAttribute("target", "_blank");
        anchor.setAttribute("rel", "noopener noreferrer");
    });

    // Attach copy button into sanitized code box headers.
    container.querySelectorAll(".documind-code-box .code-box-header").forEach((header) => {
        if (!header.querySelector(".copy-code-btn")) {
            header.appendChild(createCopyButtonElement(document));
        }
    });

    // Replace valid [1] / [Source 1] citations only in non-code, non-link text nodes.
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
            const parent = node.parentElement;
            if (!parent) return NodeFilter.FILTER_REJECT;
            if (parent.closest("pre, code, a, button")) return NodeFilter.FILTER_REJECT;
            return CITATION_REGEX.test(node.nodeValue || "")
                ? NodeFilter.FILTER_ACCEPT
                : NodeFilter.FILTER_SKIP;
        }
    });

    const textNodes = [];
    let current = walker.nextNode();
    while (current) {
        textNodes.push(current);
        current = walker.nextNode();
    }

    textNodes.forEach((node) => {
        const text = node.nodeValue || "";
        CITATION_REGEX.lastIndex = 0;
        const fragment = document.createDocumentFragment();
        let lastIndex = 0;
        let match;

        while ((match = CITATION_REGEX.exec(text)) !== null) {
            const fullMatch = match[0];
            const numberStr = match[1];
            const index = Number.parseInt(numberStr, 10) - 1;
            const source = Number.isInteger(index) && index >= 0 && index < sources.length
                ? sources[index]
                : null;

            if (match.index > lastIndex) {
                fragment.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
            }

            if (source) {
                const chip = document.createElement("button");
                chip.type = "button";
                chip.className = "inline-citation-chip";
                chip.setAttribute("data-citation-idx", String(index + 1));
                const pagePart = source.pageNumber ? `p. ${source.pageNumber}` : "";
                chip.title = `Click to inspect: ${source.fileName || "Document"} ${pagePart}`.trim();
                chip.setAttribute("aria-label", `Inspect source ${index + 1}`);
                chip.textContent = `[${index + 1}]`;
                fragment.appendChild(chip);
            } else {
                fragment.appendChild(document.createTextNode(fullMatch));
            }

            lastIndex = match.index + fullMatch.length;
        }

        if (lastIndex < text.length) {
            fragment.appendChild(document.createTextNode(text.slice(lastIndex)));
        }

        node.parentNode?.replaceChild(fragment, node);
    });

    return container.innerHTML;
};

export function MarkdownRenderer({
    content = "",
    sources = [],
    onInspectCitation = null
}) {
    const htmlContent = useMemo(() => {
        if (!content || typeof content !== "string") {
            return "";
        }

        try {
            const parsedHtml = marked.parse(content, markdownOptions);

            const sanitized = DOMPurify.sanitize(parsedHtml, {
                USE_PROFILES: { html: true },
                ADD_ATTR: ["target", "rel"],
                FORBID_TAGS: ["script", "iframe", "object", "embed", "form", "style", "button", "input", "textarea", "select"],
                FORBID_ATTR: ["onerror", "onload", "onclick", "style"],
                ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto):|[^a-z]|[a-z+.-]+(?:[^a-z+.:-]|$))/i
            });

            return enhanceSanitizedHtml(sanitized, Array.isArray(sources) ? sources : []);
        } catch (error) {
            console.error("Markdown rendering error:", error);

            // Do not inject unsanitized content as HTML.
            return `<p>${escapeHtml(content)}</p>`;
        }
    }, [content, sources]);

    // Handle code copying and citation inspection.
    const handleClick = async (event) => {
        const target = event.target;

        if (!(target instanceof Element)) {
            return;
        }

        // 1. Copy code button.
        const copyButton = target.closest(".copy-code-btn");

        if (copyButton) {
            event.preventDefault();
            event.stopPropagation();

            const codeBox = copyButton.closest(".documind-code-box");
            const codeElement = codeBox?.querySelector("pre code");
            const rawCode = codeElement?.textContent || "";

            if (!rawCode) {
                return;
            }

            try {
                if (!navigator.clipboard?.writeText) {
                    throw new Error("Clipboard API is unavailable in this browser.");
                }

                await navigator.clipboard.writeText(rawCode);

                const label =
                    copyButton.querySelector(".copy-label");

                if (label) {
                    label.textContent = "Copied!";
                }

                copyButton.classList.add("copied");

                // Restore original button appearance.
                window.setTimeout(() => {
                    if (!copyButton.isConnected) {
                        return;
                    }

                    if (label) {
                        label.textContent = "Copy code";
                    }

                    copyButton.classList.remove("copied");
                }, 2000);
            } catch (error) {
                console.error("Failed to copy code:", error);

                const label =
                    copyButton.querySelector(".copy-label");

                if (label) {
                    label.textContent = "Copy failed";

                    window.setTimeout(() => {
                        if (label.isConnected) {
                            label.textContent = "Copy code";
                        }
                    }, 2000);
                }
            }

            return;
        }

        // 2. Inline citation chip.
        const citationChip = target.closest(
            ".inline-citation-chip"
        );

        if (citationChip) {
            event.preventDefault();
            event.stopPropagation();

            const citationNumber = Number.parseInt(
                citationChip.getAttribute("data-citation-idx"),
                10
            );

            const index = citationNumber - 1;

            if (
                Number.isInteger(index) &&
                index >= 0 &&
                index < sources.length &&
                typeof onInspectCitation === "function"
            ) {
                onInspectCitation(sources[index]);
            }
        }
    };

    if (!content || typeof content !== "string") {
        return null;
    }

    return (
        <div
            className="documind-markdown-body"
            onClick={handleClick}
            dangerouslySetInnerHTML={{
                __html: htmlContent
            }}
        />
    );
}
