document.addEventListener('DOMContentLoaded', () => {
    
    let domain = "current page";
    let isLoading = false;
    let pageContext = null; // populated by content_script via postMessage

    // Helper: escape user/model text to HTML-safe text
    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    // Convert plaintext (possibly containing **bold** or numbered/bulleted lists)
    // into a small subset of safe HTML. This function escapes input first,
    // then selectively inserts allowed tags (strong, ol, ul, li, p, br, a).
    function formatAssistantText(text) {
        if (!text) return '';

        // 1) Escape everything first to avoid XSS
        let s = escapeHtml(text);

        // 2) Convert Markdown bold (**bold**) to <strong>...</strong>
        s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

        // 3) Normalize line endings and split into lines
        const lines = s.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');

        const out = [];
        let inOl = false;
        let inUl = false;

        function closeLists() {
            if (inOl) { out.push('</ol>'); inOl = false; }
            if (inUl) { out.push('</ul>'); inUl = false; }
        }

        for (let rawLine of lines) {
            const line = rawLine.trim();
            if (!line) {
                // blank line -> paragraph break
                closeLists();
                out.push('<p></p>');
                continue;
            }

            // Numbered list: lines starting with '1.' or '2)' etc
            const numMatch = line.match(/^(\d+)[\.)]\s*(.*)$/);
            if (numMatch) {
                const num = numMatch[1];
                const rest = numMatch[2] || '';
                if (!inOl) { closeLists(); out.push('<ol>'); inOl = true; }
                // bold the number inside the list item
                out.push(`<li><strong>${num}.</strong> ${rest}</li>`);
                continue;
            }

            // Bulleted list: -, *, •
            const bulletMatch = line.match(/^[-\*•]\s+(.*)$/);
            if (bulletMatch) {
                const rest = bulletMatch[1];
                if (!inUl) { closeLists(); out.push('<ul>'); inUl = true; }
                out.push(`<li>${rest}</li>`);
                continue;
            }

            // Auto-link simple URLs (http/https)
            const linked = line.replace(/(https?:\/\/[^\s<>]+)/g, (m) => {
                const href = m;
                return `<a href="${href}" target="_blank" rel="noopener noreferrer">${href}</a>`;
            });

            // Regular paragraph line
            closeLists();
            out.push(`<p>${linked}</p>`);
        }

        closeLists();

        // Join output and perform a final sanitize pass allowing only a small tag set
        const rawHtml = out.join('');
        return sanitizeHtml(rawHtml);
    }

    // Minimal sanitizer: allow only a small set of tags and a safe href on <a>
    function sanitizeHtml(html) {
        const template = document.createElement('template');
        template.innerHTML = html || '';
        const allowedTags = new Set(['STRONG','B','I','EM','P','BR','UL','OL','LI','A']);

        function walk(node) {
            const children = Array.from(node.childNodes);
            for (const child of children) {
                if (child.nodeType === Node.TEXT_NODE) continue;
                if (child.nodeType === Node.ELEMENT_NODE) {
                    if (!allowedTags.has(child.tagName)) {
                        // unwrap the element but keep its children
                        const frag = document.createDocumentFragment();
                        while (child.firstChild) frag.appendChild(child.firstChild);
                        child.parentNode.replaceChild(frag, child);
                    } else {
                        // sanitize attributes
                        if (child.tagName === 'A') {
                            const href = child.getAttribute('href') || '';
                            if (!href.match(/^https?:\/\//) && !href.startsWith('mailto:')) {
                                child.removeAttribute('href');
                            }
                            child.setAttribute('target', '_blank');
                            child.setAttribute('rel', 'noopener noreferrer');
                        } else {
                            // remove all other attributes
                            const attrs = Array.from(child.attributes);
                            for (const a of attrs) child.removeAttribute(a.name);
                        }
                        walk(child);
                    }
                } else {
                    // remove comments, processing instructions, etc.
                    child.parentNode.removeChild(child);
                }
            }
        }

        walk(template.content);
        return template.innerHTML;
    }

    const chatContainer = document.getElementById('chat-container');
    const chatInput = document.getElementById('chat-input');
    const searchButton = document.getElementById('search-button');
    const formContainer = document.querySelector('.chat-input-form');
    const headerDomainSpan = document.getElementById('header-domain-span');
    const emptyChatDomainSpan = document.getElementById('empty-chat-domain-span');
    const headerIcon = document.querySelector('.header-icon'); // Using 'R' for Robot

    try {
        const urlParams = new URLSearchParams(window.location.search);
        domain = urlParams.get('domain') || "current page";
        headerDomainSpan.textContent = domain;
        emptyChatDomainSpan.textContent = domain;
    } catch (e) {
        console.error("Could not parse domain:", e);
    }

    function setLoading(loading) {
        isLoading = loading;
    searchButton.disabled = loading;
        chatInput.disabled = loading;

        if (loading) {
            //show loading on pressed button
        } else {
            searchButton.innerHTML = '➤';
        }
    }

    function addMessageToUI(role, text, sources = []) {
        // Remove empty chat placeholder
        const emptyChat = document.querySelector('.empty-chat');
        if (emptyChat) {
            emptyChat.remove();
        }
        
        // Remove existing loading indicator
        const loadingIndicator = document.getElementById('loading-indicator');
        if (loadingIndicator) {
            loadingIndicator.remove();
        }
        
        const row = document.createElement('div');
        row.className = `message-row ${role}`;
        
        const bubble = document.createElement('div');
        bubble.className = `message-bubble ${role}`;
        
        const textElement = document.createElement('p');
        if (role === 'assistant' && text) {
            // Format assistant text into safe HTML (bold, lists, links). This converts
            // **bold** to <strong> and bolds numbered steps as requested.
            textElement.innerHTML = formatAssistantText(text);
        } else {
            textElement.textContent = text;
        }
        bubble.appendChild(textElement);
                
        // Add sources
        if (sources && sources.length > 0) {
            const sourcesContainer = document.createElement('div');
            sourcesContainer.className = 'sources-container';
            
            const sourcesTitle = document.createElement('h4');
            sourcesTitle.className = 'sources-title';
            sourcesTitle.textContent = 'Sources:';
            sourcesContainer.appendChild(sourcesTitle);
            
            const sourcesList = document.createElement('div');
            sourcesList.className = 'sources-list';
            
            sources.forEach(source => {
                const link = document.createElement('a');
                link.className = 'source-link';
                link.href = source.uri;
                link.target = '_blank';
                link.rel = 'noopener noreferrer';
                link.title = source.title;
                
                link.innerHTML = `<span>${source.title}</span>`;
                sourcesList.appendChild(link);
            });
            
            sourcesContainer.appendChild(sourcesList);
            bubble.appendChild(sourcesContainer);
        }
        
        row.appendChild(bubble);
        chatContainer.appendChild(row);
        
        // Scroll to bottom
        chatContainer.scrollTop = chatContainer.scrollHeight;
    }

    function showLoadingIndicator() {
        const emptyChat = document.querySelector('.empty-chat');
        if (emptyChat) {
            emptyChat.remove();
        }

        const row = document.createElement('div');
        row.className = 'message-row assistant';
        row.id = 'loading-indicator';
        
        const bubble = document.createElement('div');
        bubble.className = 'message-bubble assistant';
        
        const loadingDots = document.createElement('div');
        loadingDots.className = 'loading-bubble';
        loadingDots.innerHTML = '<div class="loading-dot"></div><div class="loading-dot"></div><div class="loading-dot"></div>';
        
        bubble.appendChild(loadingDots);
        row.appendChild(bubble);
        chatContainer.appendChild(row);
        chatContainer.scrollTop = chatContainer.scrollHeight;
    }

    // Build a short textual prefix from the page context to include in prompts.
    function buildContextPrefix(maxChars = 4000) {
        if (!pageContext) return '';
        const parts = [];
        if (pageContext.title) parts.push(`Page title: ${pageContext.title}`);
        if (pageContext.url) parts.push(`Page URL: ${pageContext.url}`);
        if (pageContext.description) parts.push(`Description: ${pageContext.description}`);
        if (pageContext.headings && pageContext.headings.length) parts.push(`Headings: ${pageContext.headings.slice(0,8).join(' | ')}`);
        if (pageContext.textSnippet) parts.push(`Page excerpt: ${pageContext.textSnippet.slice(0, Math.min(pageContext.textSnippet.length, maxChars))}`);
        return parts.join('\n') + '\n\n';
    }

    // Receive page context from the content script
    window.addEventListener('message', (e) => {
        try {
            const msg = e.data;
            if (msg && msg.type === 'pageContext' && msg.data) {
                pageContext = msg.data;
                // Optionally update the header domain if missing
                // headerDomainSpan.textContent = pageContext.title || domain;
            }
        } catch (err) {
            // ignore
        }
    });

    // (Prompt-instruction block removed — prompts will use only page context + the user's query)
    
    async function handleSearch() {
        const query = chatInput.value.trim();
        if (!query || isLoading) return;
        
        setLoading(true);
        searchButton.innerHTML = '<span class="spinner"></span>';
        addMessageToUI('user', query);
        showLoadingIndicator();
        
    const contextPrefix = buildContextPrefix(2000);
    const finalSearchQuery = `${contextPrefix}${query} site:${domain}`;
        
        try {
            const response = await chrome.runtime.sendMessage({
                type: "geminiSearch",
                query: finalSearchQuery
            });
            if (response.error) throw new Error(response.error);
            addMessageToUI('assistant', response.text, response.sources);
        } catch (error) {
            console.error("Search error:", error);
            addMessageToUI('assistant', `Sorry, an error occurred: ${error.message}`);
        } finally {
            setLoading(false);
            chatInput.value = ''; 
        }
    }
    
    // brainstorm button removed — creative/brainstorm flow disabled
    


    searchButton.addEventListener('click', handleSearch);
    // brainstorm button removed
    
    chatInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault(); // Prevent new line
            handleSearch();
        }
    });
    

});
