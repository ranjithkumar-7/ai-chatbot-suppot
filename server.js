const express = require('express');
const cors = require('cors');
const multer = require('multer');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const Groq = require('groq-sdk');
const path = require('path');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// Enable CORS and JSON parsing
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '.')));

const storage = multer.memoryStorage();
const upload = multer({ storage: storage });

const SYSTEM_INSTRUCTION = `You are a helpful and polite virtual assistant for "Ranjith Electronics". You should answer whatever the customer is asking you naturally and intelligently. If they ask about electronics, help them out. If they ask you general knowledge, coding, or casual questions, you can answer them too. Just remain friendly and helpful!`;

app.post('/api/chat', upload.single('image'), async (req, res) => {
    try {
        const textMessage = req.body.message || '';
        const historyJson = req.body.history || '[]';
        const apiKey = req.body.apiKey || req.headers['x-api-key'] || process.env.GEMINI_API_KEY;
        const apiProvider = req.body.apiProvider || 'gemini';

        if (!apiKey) {
            return res.status(400).json({ error: 'API key is missing. Please provide it in the settings.' });
        }

        const history = JSON.parse(historyJson);
        const imageFile = req.file;

        let responseText = "";

        if (apiProvider === 'meta') {
            // === META AI (GROQ) ROUTE ===
            const groq = new Groq({ apiKey: apiKey });

            // Convert standard history to OpenAI/Groq message format
            const messages = [{ role: "system", content: SYSTEM_INSTRUCTION }];

            history.forEach(msg => {
                messages.push({
                    role: msg.role === 'model' ? 'assistant' : 'user',
                    content: msg.parts[0].text
                });
            });

            if (imageFile) {
                // If there's an image, use the LLaVA vision model provided by Groq
                const base64Image = imageFile.buffer.toString("base64");
                const imageUrl = `data:${imageFile.mimetype};base64,${base64Image}`;

                messages.push({
                    role: "user",
                    content: [
                        { type: "text", text: textMessage || "Explain this image." },
                        { type: "image_url", image_url: { url: imageUrl } }
                    ]
                });

                const chatCompletion = await groq.chat.completions.create({
                    messages: messages,
                    model: "llama-3.2-11b-vision-preview",
                });
                responseText = chatCompletion.choices[0].message.content;

            } else {
                // Text only model: Llama 3.1 8B Instant
                messages.push({ role: "user", content: textMessage });

                const chatCompletion = await groq.chat.completions.create({
                    messages: messages,
                    model: "llama-3.1-8b-instant",
                });
                responseText = chatCompletion.choices[0].message.content;
            }

        } else {
            // === GOOGLE GEMINI ROUTE ===
            const genAI = new GoogleGenerativeAI(apiKey);
            const modelName = imageFile ? "gemini-pro-vision" : "gemini-pro";
            const model = genAI.getGenerativeModel({ model: modelName });

            let result;

            if (imageFile) {
                const prompt = textMessage ? textMessage : "Please identify this image and advise how you can help me with it.";
                const fullPrompt = `${SYSTEM_INSTRUCTION}\n\nUser Query: ${prompt}`;

                const imagePart = {
                    inlineData: {
                        data: imageFile.buffer.toString("base64"),
                        mimeType: imageFile.mimetype
                    }
                };
                result = await model.generateContent([fullPrompt, imagePart]);
            } else {
                const chat = model.startChat({
                    history: history.map(msg => ({
                        role: msg.role,
                        parts: [{ text: msg.parts[0].text }]
                    }))
                });
                const finalMessage = history.length === 0 ? `${SYSTEM_INSTRUCTION}\n\nUser Query: ${textMessage}` : textMessage;
                result = await chat.sendMessage([{ text: finalMessage }]);
            }
            responseText = result.response.text();
        }

        res.json({ response: responseText });

    } catch (error) {
        console.error("Error calling AI API:", error);
        res.status(500).json({ error: error.message || "Sorry, I encountered an error processing your request." });
    }
});

app.post('/api/complaints', (req, res) => {
    const { name, email, product, issue } = req.body;
    console.log(`--- NEW COMPLAINT RECEIVED ---`);
    console.log(`Name: ${name}`);
    console.log(`Email: ${email}`);
    console.log(`Product: ${product}`);
    console.log(`Issue: ${issue}`);
    console.log(`------------------------------`);

    res.json({ success: true, message: "Complaint received successfully. We will contact you soon." });
});

app.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
});
