document.addEventListener('DOMContentLoaded', () => {
    // UI Elements
    const chatMessages = document.getElementById('chat-messages');
    const userInput = document.getElementById('user-input');
    const sendBtn = document.getElementById('send-btn');

    // Attachments
    const attachBtn = document.getElementById('attach-btn');
    const imageUpload = document.getElementById('image-upload');
    const imagePreviewContainer = document.getElementById('image-preview');
    const previewImg = document.getElementById('preview-img');
    const removeImgBtn = document.getElementById('remove-img');

    // Complaint Modal
    const btnComplaint = document.getElementById('btn-complaint');
    const complaintModal = document.getElementById('complaint-modal');
    const closeComplaintBtn = document.getElementById('close-complaint');
    const submitComplaintBtn = document.getElementById('submit-complaint-btn');

    // Settings Modal
    const settingsModal = document.getElementById('settings-modal');
    const openSettingsBtn = document.getElementById('open-settings');
    const closeSettingsBtn = document.getElementById('close-settings');
    const saveSettingsBtn = document.getElementById('save-settings-btn');
    const apiKeyInput = document.getElementById('api-key');
    const apiProviderSelect = document.getElementById('api-provider');
    const apiKeyLabel = document.getElementById('api-key-label');
    const apiHint = document.getElementById('api-hint');

    // Chat Widget Toggle
    const chatFab = document.getElementById('chat-fab');
    const chatWidget = document.getElementById('chat-widget');
    const closeChatBtn = document.getElementById('close-chat');

    // State
    let isWaiting = false;
    let selectedImageFile = null;
    let apiKey = localStorage.getItem('gemini_api_key') || '';
    let apiProvider = localStorage.getItem('chat_api_provider') || 'gemini';

    // Widget Toggle Logic
    chatFab.addEventListener('click', () => {
        chatWidget.classList.remove('hidden');
    });

    closeChatBtn.addEventListener('click', () => {
        chatWidget.classList.add('hidden');
    });

    // Initialize Settings Modal
    apiProviderSelect.value = apiProvider;
    updateSettingsUI();

    if (!apiKey) {
        settingsModal.classList.add('active');
    } else {
        apiKeyInput.value = apiKey;
    }

    apiProviderSelect.addEventListener('change', () => {
        apiProvider = apiProviderSelect.value;
        updateSettingsUI();
    });

    function updateSettingsUI() {
        if (apiProvider === 'gemini') {
            apiKeyLabel.innerText = "Gemini API Key";
            apiHint.innerHTML = 'Hint: You can get a free API key from <a href="https://aistudio.google.com/app/apikey" target="_blank">Google AI Studio</a>.';
        } else {
            apiKeyLabel.innerText = "Groq API Key (For Meta AI)";
            apiHint.innerHTML = 'Hint: You can get a free Meta Llama 3 key from <a href="https://console.groq.com/keys" target="_blank">Groq Console</a>.';
        }
    }

    openSettingsBtn.addEventListener('click', () => settingsModal.classList.add('active'));

    closeSettingsBtn.addEventListener('click', () => {
        settingsModal.classList.remove('active');
    });

    saveSettingsBtn.addEventListener('click', () => {
        const key = apiKeyInput.value.trim();
        if (key) {
            apiKey = key;
            localStorage.setItem('gemini_api_key', apiKey);
            localStorage.setItem('chat_api_provider', apiProvider);
            settingsModal.classList.remove('active');
        } else {
            alert('Please enter a valid API key.');
        }
    });

    // Chat History Array for Context
    const conversationHistory = [];

    // --- Image Upload Logic ---
    attachBtn.addEventListener('click', () => {
        imageUpload.click();
    });

    imageUpload.addEventListener('change', (e) => {
        if (e.target.files && e.target.files[0]) {
            selectedImageFile = e.target.files[0];
            const reader = new FileReader();

            reader.onload = (e) => {
                previewImg.src = e.target.result;
                imagePreviewContainer.style.display = 'block';
            };

            reader.readAsDataURL(selectedImageFile);
        }
    });

    removeImgBtn.addEventListener('click', () => {
        clearImageSelection();
    });

    function clearImageSelection() {
        selectedImageFile = null;
        imageUpload.value = '';
        previewImg.src = '';
        imagePreviewContainer.style.display = 'none';
    }


    // --- Complaint Modal Logic ---
    btnComplaint.addEventListener('click', () => {
        complaintModal.classList.add('active');
    });

    closeComplaintBtn.addEventListener('click', () => {
        complaintModal.classList.remove('active');
    });

    submitComplaintBtn.addEventListener('click', async () => {
        const name = document.getElementById('complaint-name').value;
        const email = document.getElementById('complaint-email').value;
        const product = document.getElementById('complaint-product').value;
        const issue = document.getElementById('complaint-issue').value;

        if (!name || !email || !issue) {
            alert("Please fill in at least Name, Email, and Issue.");
            return;
        }

        try {
            const response = await fetch('/api/complaints', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name, email, product, issue })
            });
            const data = await response.json();

            if (data.success) {
                alert(data.message);
                complaintModal.classList.remove('active');
                // clear form
                document.getElementById('complaint-name').value = '';
                document.getElementById('complaint-email').value = '';
                document.getElementById('complaint-product').value = '';
                document.getElementById('complaint-issue').value = '';
            }
        } catch (error) {
            console.error("Error submitting complaint:", error);
            alert("Sorry, there was an issue submitting your complaint.");
        }
    });


    // --- Chat Logic ---
    sendBtn.addEventListener('click', handleSend);
    userInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') handleSend();
    });

    async function handleSend() {
        const text = userInput.value.trim();
        // Allow sending if there's text OR an image
        if ((!text && !selectedImageFile) || isWaiting) return;

        // 1. Prepare UI Message
        let displayHtml = text;
        if (selectedImageFile) {
            // Read image and display it locally before sending
            const reader = new FileReader();
            reader.onload = (e) => {
                const imgTag = `<img src="${e.target.result}" class="user-uploaded-image" alt="Uploaded Image">`;
                displayHtml = imgTag + (text ? `<p>${text}</p>` : '');
                addMessage(displayHtml, 'user', true);
            };
            reader.readAsDataURL(selectedImageFile);
        } else {
            addMessage(text, 'user');
        }

        // Keep a copy of the file before clearing UI
        const fileToSend = selectedImageFile;

        userInput.value = '';
        clearImageSelection();

        // 2. Add to conversation history
        // Note: Currently we only store text history for context due to complexity of multimodal history
        conversationHistory.push({
            "role": "user",
            "parts": [{ "text": text || "Uploaded an image." }]
        });

        // 3. Show Typing Indicator
        const typingId = showTypingIndicator();
        isWaiting = true;

        // 4. Call Local Node.js API (Backend handles multiple providers)
        try {
            const formData = new FormData();
            formData.append('message', text);
            formData.append('history', JSON.stringify(conversationHistory));
            formData.append('apiProvider', apiProvider);

            if (apiKey) {
                formData.append('apiKey', apiKey);
            } else {
                addMessage(`️⚠️ Error: API Key is missing. Please click the gear icon to add your Gemini API Key.`, 'bot');
                removeTypingIndicator(typingId);
                isWaiting = false;
                return;
            }

            if (fileToSend) {
                formData.append('image', fileToSend);
            }

            // Calls the local express server
            const response = await fetch('/api/chat', {
                method: 'POST',
                body: formData
            });

            const data = await response.json();

            if (!response.ok) {
                // Determine error message directly from backend response JSON
                const errorMessage = data.error || "An unknown error occurred on the server.";
                throw new Error(errorMessage);
            }

            // 5. Remove Typing Indicator
            removeTypingIndicator(typingId);

            // 6. Add Bot Message to UI
            addMessage(data.response, 'bot');

            // 7. Update conversation history
            conversationHistory.push({
                "role": "model",
                "parts": [{ "text": data.response }]
            });

        } catch (error) {
            removeTypingIndicator(typingId);
            // Display the specific error message to the user!
            addMessage(`️⚠️ Error: ${error.message}`, 'bot');
        } finally {
            isWaiting = false;
        }
    }

    function addMessage(content, sender, isHtml = false) {
        const msgDiv = document.createElement('div');
        msgDiv.className = `message ${sender}-message`;

        const contentDiv = document.createElement('div');
        contentDiv.className = 'message-content';

        if (isHtml) {
            contentDiv.innerHTML = content;
        } else if (sender === 'bot') {
            if (typeof marked !== 'undefined') {
                contentDiv.innerHTML = marked.parse(content);
            } else {
                contentDiv.innerText = content;
            }
        } else {
            contentDiv.innerText = content;
        }

        msgDiv.appendChild(contentDiv);
        chatMessages.appendChild(msgDiv);
        scrollToBottom();
    }

    function showTypingIndicator() {
        const id = 'typing-' + Date.now();
        const indicator = document.createElement('div');
        indicator.id = id;
        indicator.className = 'typing-indicator';
        indicator.style.display = 'flex'; // override the default none
        indicator.innerHTML = `
            <span></span>
            <span></span>
            <span></span>
        `;
        chatMessages.appendChild(indicator);
        scrollToBottom();
        return id;
    }

    function removeTypingIndicator(id) {
        const indicator = document.getElementById(id);
        if (indicator) {
            indicator.remove();
        }
    }

    function scrollToBottom() {
        chatMessages.scrollTop = chatMessages.scrollHeight;
    }
});
