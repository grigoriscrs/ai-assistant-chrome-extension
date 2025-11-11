document.addEventListener('DOMContentLoaded', () => {
    
    let domain = "current page";
    let isLoading = false;
    let pageContext = null; // populated by content_script via postMessage
    let chatMessages = []; // persisted per-domain chat history
    const MAX_MESSAGES = 200; // cap stored messages per domain
    let saveHistory = true; // user preference (default yes)
    const SAVE_HISTORY_KEY = 'pagepilot_save_history';

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }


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

            const numMatch = line.match(/^(\d+)[\.)]\s*(.*)$/);
            if (numMatch) {
                    const rest = numMatch[2] || '';
                    if (!inOl) { closeLists(); out.push('<ol>'); inOl = true; }
                    out.push(`<li>${rest}</li>`);
                continue;
            }

            const bulletMatch = line.match(/^[-\*•]\s+(.*)$/);
            if (bulletMatch) {
                const rest = bulletMatch[1];
                if (!inUl) { closeLists(); out.push('<ul>'); inUl = true; }
                out.push(`<li>${rest}</li>`);
                continue;
            }

            const linked = line.replace(/(https?:\/\/[^\s<>]+)/g, (m) => {
                const href = m;
                return `<a href="${href}" target="_blank" rel="noopener noreferrer">${href}</a>`;
            });

            closeLists();
            out.push(`<p>${linked}</p>`);
        }

        closeLists();

        const rawHtml = out.join('');
        return sanitizeHtml(rawHtml);
    }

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

        try {
                const headerLogo = document.getElementById('header-logo');
                if (headerLogo) {
                        const LOGO_SVG_INLINE = `
                            <svg width="64" height="64" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
                            <!-- I've changed the background from a <rect> to a <circle> -->
                            <circle cx="32" cy="32" r="32" fill="url(#bgGradient)"/>
                            <defs>
                            <linearGradient id="bgGradient" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
                            <stop stop-color="#4F46E5"/>
                            <stop offset="1" stop-color="#9333EA"/>
                            </linearGradient>
                            </defs>
                            <g>
                            <!-- The chat bubble icons are unchanged -->
                            <path d="M47 17.5C47 16.1193 45.8807 15 44.5 15H19.5C18.1193 15 17 16.1193 17 17.5V32.5C17 33.8807 18.1193 35 19.5 35H32.5L38 41V35H44.5C45.8807 35 47 33.8807 47 32.5V17.5Z" fill="url(#gradient1)"/>
                            <path d="M44.5 28C44.5 26.6193 43.3807 25.5 42 25.5H24C22.6193 25.5 21.5 26.6193 21.5 28V43C21.5 44.3807 22.6193 45.5 24 45.5H37L42.5 51V45.5H44.5C45.8807 45.5 47 44.3807 47 43V28H44.5Z" fill="url(#gradient2)"/>
                            </g>
                            <defs>
                            <linearGradient id="gradient1" x1="17" y1="15" x2="47" y2="35" gradientUnits="userSpaceOnUse">
                            <stop stop-color="#8B5CF6"/>
                            <stop offset="1" stop-color="#C084FC"/>
                            </linearGradient>
                            <linearGradient id="gradient2" x1="21.5" y1="25.5" x2="47" y2="45.5" gradientUnits="userSpaceOnUse">
                            <stop stop-color="#60A5FA"/>
                            <stop offset="1" stop-color="#3B82F6"/>
                            </linearGradient>
                            </defs>
                            </svg>                        
                            `;
                        headerLogo.outerHTML = LOGO_SVG_INLINE;
                }
        } catch (err) {
                // ignore — best-effort
        }

    // After initial load, attempt to load any persisted chat history for this domain
    // so the chat does not reset when navigating within the same site.
    try {
        // Load saveHistory preference first (default true) then render history and menu
        if (typeof chrome !== 'undefined' && chrome && chrome.storage && chrome.storage.sync) {
            chrome.storage.sync.get([SAVE_HISTORY_KEY], (res) => {
                if (res && typeof res[SAVE_HISTORY_KEY] !== 'undefined') {
                    saveHistory = !!res[SAVE_HISTORY_KEY];
                } else {
                    // default true
                    saveHistory = true;
                    const o = {}; o[SAVE_HISTORY_KEY] = true;
                    try { chrome.storage.sync.set(o, () => {}); } catch (e) {}
                }
                loadChatHistory();
            });
        } else {
            loadChatHistory();
        }
    } catch (e) {
        // ignore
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
        
        // Persist to local storage for this domain so chat survives same-site navigation
        try {
            // Use hostname (domain) as the key suffix
            if (typeof chrome !== 'undefined' && chrome && chrome.storage && domain) {
                chatMessages.push({ role, text, sources });
                // enforce max messages
                if (chatMessages.length > MAX_MESSAGES) {
                    // remove oldest messages
                    chatMessages.splice(0, chatMessages.length - MAX_MESSAGES);
                }
                const key = `pagepilot_chat_${domain}`;
                const toSave = {};
                toSave[key] = chatMessages;
                chrome.storage.local.set(toSave, () => {  });
            }
        } catch (e) {
            // ignore storage errors
        }
    }

    // Load persisted chat history for this domain (if any) and render it.
    function loadChatHistory() {
        try {
            if (typeof chrome !== 'undefined' && chrome && chrome.storage && domain) {
                const key = `pagepilot_chat_${domain}`;
                chrome.storage.local.get([key], (res) => {
                    const existing = res && res[key];
                    if (Array.isArray(existing) && existing.length) {
                        // render without causing another save
                            // trim to MAX_MESSAGES if needed
                            chatMessages = existing.slice(Math.max(0, existing.length - MAX_MESSAGES));
                        chatContainer.innerHTML = ''; // clear placeholder
                        for (const m of chatMessages) {
                            
                            const row = document.createElement('div');
                            row.className = `message-row ${m.role}`;
                            const bubble = document.createElement('div');
                            bubble.className = `message-bubble ${m.role}`;
                            const textElement = document.createElement('p');
                            if (m.role === 'assistant' && m.text) {
                                textElement.innerHTML = formatAssistantText(m.text);
                            } else {
                                textElement.textContent = m.text;
                            }
                            bubble.appendChild(textElement);
                            if (m.sources && m.sources.length) {
                                const sourcesContainer = document.createElement('div');
                                sourcesContainer.className = 'sources-container';
                                const sourcesTitle = document.createElement('h4');
                                sourcesTitle.className = 'sources-title';
                                sourcesTitle.textContent = 'Sources:';
                                sourcesContainer.appendChild(sourcesTitle);
                                const sourcesList = document.createElement('div');
                                sourcesList.className = 'sources-list';
                                m.sources.forEach(source => {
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
                        }
                        chatContainer.scrollTop = chatContainer.scrollHeight;
                        ensureHeaderMenu();
                    }
                });
            }
        } catch (e) {
            // ignore
        }

        try { ensureHeaderMenu(); } catch (e) {}
    }
    let headerMenu = null;
    function ensureHeaderMenu() {
        if (headerMenu) return headerMenu;
        try {
            const headerBar = document.querySelector('.header-bar');
            if (!headerBar) return null;

            // container for menu button and dropdown
            const container = document.createElement('div');
            container.className = 'header-menu-container';

            // menu button (three dots)
            const menuBtn = document.createElement('button');
            menuBtn.className = 'menu-btn';
            menuBtn.setAttribute('aria-label', 'Menu');
            menuBtn.innerHTML = '<span class="dot"></span><span class="dot"></span><span class="dot"></span>';

            // dropdown
            const dropdown = document.createElement('div');
            dropdown.className = 'menu-dropdown';
            dropdown.style.display = 'none';

            // Save history toggle
            const saveRow = document.createElement('label');
            saveRow.className = 'menu-row';
            const saveChk = document.createElement('input');
            saveChk.type = 'checkbox';
            saveChk.checked = saveHistory;
            saveChk.id = 'save-history-checkbox';
            const saveLabel = document.createElement('span');
            saveLabel.textContent = 'Save history';
            saveRow.appendChild(saveChk);
            saveRow.appendChild(saveLabel);

            // Delete history button
            const delBtn = document.createElement('button');
            delBtn.className = 'menu-delete-btn';
            delBtn.textContent = 'Delete chat history';

            dropdown.appendChild(saveRow);
            dropdown.appendChild(delBtn);

            container.appendChild(menuBtn);
            container.appendChild(dropdown);
            headerBar.appendChild(container);

            // events
            menuBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                dropdown.style.display = (dropdown.style.display === 'none') ? 'block' : 'none';
            });
            // close menu when clicking outside
            document.addEventListener('click', () => { dropdown.style.display = 'none'; });

            saveChk.addEventListener('change', () => {
                saveHistory = !!saveChk.checked;
                try {
                    if (typeof chrome !== 'undefined' && chrome && chrome.storage && chrome.storage.sync) {
                        const o = {};
                        o[SAVE_HISTORY_KEY] = saveHistory;
                        chrome.storage.sync.set(o, () => {});
                    }
                } catch (e) {}
            });

            delBtn.addEventListener('click', () => {
                // clear storage and UI
                chatMessages = [];
                try {
                    if (typeof chrome !== 'undefined' && chrome && chrome.storage && domain) {
                        const key = `pagepilot_chat_${domain}`;
                        chrome.storage.local.remove([key], () => {});
                    }
                } catch (e) {}
                chatContainer.innerHTML = '';
                const empty = document.createElement('div');
                empty.className = 'empty-chat';
                empty.innerHTML = '<div class="empty-chat-icon">👋</div><p>Ask a question about <span id="empty-chat-domain-span">this page</span> to begin.</p>';
                chatContainer.appendChild(empty);
                dropdown.style.display = 'none';
            });

            headerMenu = { container, menuBtn, dropdown, saveChk, delBtn };
            return headerMenu;
        } catch (e) {
            return null;
        }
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
        


    searchButton.addEventListener('click', handleSearch);
    
    chatInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault(); // Prevent new line
            handleSearch();
        }
    });
    

});
