const socket = io();
let currentPage = 0;
let bookData = {};
let username = '';
let userColor = '';
let remoteCursors = {};

const leftEditor = document.getElementById('editor-left');
const rightEditor = document.getElementById('editor-right');
const leftNum = document.getElementById('num-left');
const rightNum = document.getElementById('num-right');
const chatBox = document.getElementById('chat-messages');
const chatInput = document.getElementById('chat-msg');
const usernameModal = document.getElementById('username-modal');
const mainContent = document.getElementById('main-content');

// User colors for cursors
const userColors = ['#ff6b6b', '#4ecdc4', '#45b7d1', '#96ceb4', '#ffeaa7', '#dfe6e9', '#a29bfe', '#fd79a8'];

// Username submission
function submitUsername() {
    const input = document.getElementById('username-input');
    const name = input.value.trim();
    
    if (name && name.length >= 2) {
        username = name;
        userColor = userColors[Math.floor(Math.random() * userColors.length)];
        
        usernameModal.style.display = 'none';
        mainContent.style.display = 'flex';
        
        // Initialize connection with username
        socket.emit('user-join', { username, color: userColor });
        
        // Start cursor tracking
        initializeCursorTracking();
    } else {
        input.style.borderColor = '#ff6b6b';
        setTimeout(() => {
            input.style.borderColor = '#3d1f16';
        }, 1000);
    }
}

// Enter key support for username input
document.getElementById('username-input').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
        submitUsername();
    }
});

function updateDisplay() {
    leftEditor.value = bookData[currentPage] || "";
    rightEditor.value = bookData[currentPage + 1] || "";
    leftNum.innerText = "Seite " + (currentPage + 1);
    rightNum.innerText = "Seite " + (currentPage + 2);
}

// Funktion zur Überprüfung der Zeilenbegrenzung
function checkLineLimit(editor, pageIndex) {
    const maxLines = 17;
    const maxCharsPerLine = 36;
    const content = editor.value;
    const lines = content.split('\n');
    
    // Prüfe Zeilenlänge und kürze wenn nötig
    let fixedLines = lines.map(line => {
        if (line.length > maxCharsPerLine) {
            return line.substring(0, maxCharsPerLine);
        }
        return line;
    });
    
    // Prüfe Anzahl der Zeilen
    if (fixedLines.length > maxLines) {
        // Behalte nur die ersten 17 Zeilen
        const remainingContent = fixedLines.slice(maxLines).join('\n');
        fixedLines = fixedLines.slice(0, maxLines);
        
        // Setze den gekürzten Inhalt zurück
        editor.value = fixedLines.join('\n');
        
        // Speichere den überschüssigen Inhalt auf der nächsten Seite
        const nextPageIndex = currentPage + pageIndex + 1;
        if (nextPageIndex >= 0) {
            const currentNextPageContent = bookData[nextPageIndex] || "";
            bookData[nextPageIndex] = remainingContent + (currentNextPageContent ? "\n" + currentNextPageContent : "");
            
            // Synchronisiere mit Server
            socket.emit('book-update', { pageId: nextPageIndex, text: bookData[nextPageIndex] });
            
            // Springe zur nächsten Seite
            if (pageIndex === 0 && rightEditor) {
                rightEditor.focus();
            } else {
                nextPage();
                setTimeout(() => {
                    leftEditor.focus();
                }, 100);
            }
        }
    } else if (fixedLines.join('\n') !== content) {
        // Nur Zeilenlänge korrigiert
        editor.value = fixedLines.join('\n');
    }
    
    // Speichere den aktuellen Inhalt
    const pageId = currentPage + pageIndex;
    bookData[pageId] = editor.value;
    socket.emit('book-update', { pageId, text: editor.value });
}

// Cursor tracking system
function initializeCursorTracking() {
    [leftEditor, rightEditor].forEach((editor, index) => {
        // Track cursor position on all relevant events
        const updateCursor = () => {
            const pageId = currentPage + index;
            const cursorPos = editor.selectionStart;
            socket.emit('cursor-position', { 
                pageId, 
                position: cursorPos, 
                username, 
                color: userColor 
            });
        };
        
        // Check line limits on input
        const checkLimits = () => {
            checkLineLimit(editor, index);
            updateCursor();
        };
        
        // Track all cursor movement events
        editor.addEventListener('input', checkLimits);
        editor.addEventListener('click', updateCursor);
        editor.addEventListener('keyup', updateCursor);
        editor.addEventListener('mouseup', updateCursor);
        editor.addEventListener('focus', updateCursor);
        editor.addEventListener('select', updateCursor);
        
        // Track cursor movement with arrow keys
        editor.addEventListener('keydown', (e) => {
            if (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End') {
                setTimeout(updateCursor, 0); // Delay to get updated position
            }
        });
        
        // Track touch events for mobile
        editor.addEventListener('touchend', updateCursor);
    });
}

function updateRemoteCursor(data) {
    const { pageId, position, username, color } = data;
    
    // Determine which editor to update
    let editor, containerId;
    if (pageId === currentPage) {
        editor = leftEditor;
        containerId = 'cursor-left-container';
    } else if (pageId === currentPage + 1) {
        editor = rightEditor;
        containerId = 'cursor-right-container';
    } else {
        return; // Cursor not on current pages
    }
    
    const container = document.getElementById(containerId);
    
    // Remove existing cursor for this user
    const existingCursor = container.querySelector(`[data-user="${username}"]`);
    if (existingCursor) {
        existingCursor.remove();
    }
    
    // Create new cursor element
    const cursor = document.createElement('div');
    cursor.className = 'remote-cursor';
    cursor.setAttribute('data-user', username);
    cursor.setAttribute('data-username', username);
    cursor.style.background = color;
    
    // Calculate cursor position more accurately
    const text = editor.value.substring(0, position);
    const lines = text.split('\n');
    const currentLine = lines.length - 1;
    const currentColumn = lines[lines.length - 1].length;
    
    // Get accurate text metrics
    const computedStyle = getComputedStyle(editor);
    const fontSize = parseFloat(computedStyle.fontSize);
    const lineHeight = parseFloat(computedStyle.lineHeight) || fontSize * 1.6;
    
    // Create temporary element for accurate text measurement
    const measureElement = document.createElement('div');
    measureElement.style.cssText = `
        position: absolute;
        visibility: hidden;
        white-space: pre;
        font-family: ${computedStyle.fontFamily};
        font-size: ${fontSize}px;
        line-height: ${computedStyle.lineHeight};
        font-weight: ${computedStyle.fontWeight};
        font-style: ${computedStyle.fontStyle};
    `;
    document.body.appendChild(measureElement);
    
    // Measure text width
    measureElement.textContent = lines[lines.length - 1];
    const textWidth = measureElement.getBoundingClientRect().width;
    document.body.removeChild(measureElement);
    
    // Position cursor using accurate measurements
    cursor.style.left = `${textWidth}px`;
    cursor.style.top = `${currentLine * lineHeight}px`;
    cursor.style.height = `${lineHeight}px`;
    
    container.appendChild(cursor);
    
    // Store cursor reference
    remoteCursors[username] = cursor;
    
    // Remove cursor after 5 seconds of inactivity
    clearTimeout(cursor.timeout);
    cursor.timeout = setTimeout(() => {
        if (cursor.parentNode) {
            cursor.remove();
            delete remoteCursors[username];
        }
    }, 5000);
}

// Buch schreiben
[leftEditor, rightEditor].forEach((el, index) => {
    el.addEventListener('input', () => {
        const pageId = currentPage + index;
        
        // A5 page limits: ~45 characters per line, exactly 17 lines per page
        const maxCharsPerLine = 45;
        const maxLinesPerPage = 17; // Fixed to exactly 17 lines
        const maxCharsPerPage = maxCharsPerLine * maxLinesPerPage;
        
        let text = el.value;
        
        // Check total character limit first
        if (text.length > maxCharsPerPage) {
            text = text.substring(0, maxCharsPerPage);
            el.value = text;
            
            // Show warning that page is full
            el.style.borderColor = '#ff6b6b';
            setTimeout(() => {
                el.style.borderColor = 'transparent';
            }, 2000);
            
            // Stop further input
            return;
        }
        
        // Break lines that are too long
        const lines = text.split('\n');
        const formattedLines = lines.map(line => {
            if (line.length > maxCharsPerLine) {
                // Break long lines at word boundaries when possible
                let result = '';
                let currentLine = '';
                const words = line.split(' ');
                
                words.forEach(word => {
                    if ((currentLine + word).length <= maxCharsPerLine) {
                        currentLine += (currentLine ? ' ' : '') + word;
                    } else {
                        if (currentLine) result += currentLine + '\n';
                        currentLine = word;
                    }
                });
                
                if (currentLine) result += currentLine;
                return result;
            }
            return line;
        });
        
        text = formattedLines.join('\n');
        
        // STRICTLY enforce exactly 17 lines - no exceptions
        const totalLines = text.split('\n').length;
        if (totalLines > maxLinesPerPage) {
            const lines = text.split('\n');
            text = lines.slice(0, maxLinesPerPage).join('\n');
            el.value = text;
            
            // Show warning that page is full
            el.style.borderColor = '#ff6b6b';
            setTimeout(() => {
                el.style.borderColor = 'transparent';
            }, 2000);
            
            // Stop further input
            return;
        }
        
        // Update textarea if content was modified
        if (text !== el.value) {
            el.value = text;
        }
        
        bookData[pageId] = text;
        socket.emit('book-update', { pageId: pageId, text: text });
        
        // Update cursor position after content change
        const cursorPos = el.selectionStart;
        socket.emit('cursor-position', { 
            pageId, 
            position: cursorPos, 
            username, 
            color: userColor 
        });
    });
    
    // Prevent paste that exceeds limit
    el.addEventListener('paste', (e) => {
        e.preventDefault();
        const pastedText = (e.clipboardData || window.clipboardData).getData('text');
        const start = el.selectionStart;
        const end = el.selectionEnd;
        const currentText = el.value;
        const newText = currentText.substring(0, start) + pastedText + currentText.substring(end);
        
        // Check if paste would exceed limit
        const maxCharsPerPage = 45 * 17; // Updated to 17 lines
        if (newText.length > maxCharsPerPage) {
            // Truncate paste to fit
            const availableSpace = maxCharsPerPage - currentText.length + (end - start);
            const truncatedPaste = pastedText.substring(0, Math.max(0, availableSpace));
            el.value = currentText.substring(0, start) + truncatedPaste + currentText.substring(end);
        } else {
            el.value = newText;
        }
        
        // Trigger input event to enforce limits
        const event = new Event('input', { bubbles: true });
        el.dispatchEvent(event);
    });
    
    // Prevent typing that would exceed line limit
    el.addEventListener('keydown', (e) => {
        const currentText = el.value;
        const cursorPos = el.selectionStart;
        const lines = currentText.split('\n');
        const currentLineIndex = currentText.substring(0, cursorPos).split('\n').length - 1;
        
        // Prevent Enter if already at 17 lines
        if (e.key === 'Enter' && lines.length >= 17) {
            e.preventDefault();
            el.style.borderColor = '#ff6b6b';
            setTimeout(() => {
                el.style.borderColor = 'transparent';
            }, 1000);
            return;
        }
        
        // Prevent typing if current line is at max and we're at max lines
        if (lines.length >= 17 && lines[currentLineIndex].length >= 45) {
            // Only allow Backspace, Delete, Arrow keys, Tab
            const allowedKeys = ['Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'Tab'];
            if (!allowedKeys.includes(e.key)) {
                e.preventDefault();
                el.style.borderColor = '#ff6b6b';
                setTimeout(() => {
                    el.style.borderColor = 'transparent';
                }, 1000);
            }
        }
    });
});

function nextPage() { 
    currentPage += 2; 
    socket.emit('page-change', { page: currentPage });
    updateDisplay(); 
}

function prevPage() { 
    if (currentPage > 0) { 
        currentPage -= 2; 
        socket.emit('page-change', { page: currentPage });
        updateDisplay(); 
    } 
}


// Kapitel Management

// Export/Import Funktionen
function exportBook() {
    // Erstelle lesbare HTML-Version
    const exportData = {
        title: "Mein Buch",
        content: bookData,
        exportDate: new Date().toISOString()
    };
    
    const htmlContent = createReadableHTML(exportData);
    
    // Erstelle Download-Link für HTML
    const htmlBlob = new Blob([htmlContent], { type: 'text/html' });
    const htmlUrl = URL.createObjectURL(htmlBlob);
    const htmlLink = document.createElement('a');
    htmlLink.href = htmlUrl;
    htmlLink.download = `buch_${new Date().toISOString().split('T')[0]}.html`;
    htmlLink.click();
    
    // Cleanup
    setTimeout(() => {
        URL.revokeObjectURL(htmlUrl);
    }, 100);
}

function createReadableHTML(data) {
    let html = `<!DOCTYPE html>
<html lang="de">
<head>
    <meta charset="UTF-8">
    <title>${data.title}</title>
    <style>
        body {
            background: #3e2723 url('https://www.transparenttextures.com/patterns/wood-pattern.png');
            margin: 0; 
            height: 100vh;
            display: flex; 
            justify-content: center; 
            align-items: center; 
            font-family: 'Georgia', serif;
            padding: 20px;
        }
        
        .book-container {
            position: relative; 
            display: flex; 
            justify-content: center;
        }
        
        .book {
            width: 850px; 
            height: 550px; 
            background: #fdf6e3;
            display: flex; 
            position: relative;
            border: 15px solid #3d1f16; 
            border-radius: 10px;
            box-shadow: 0 40px 80px rgba(0,0,0,0.8);
            z-index: 2;
            overflow: hidden;
        }
        
        .bookmark {
            position: absolute; 
            top: -35px; 
            left: 150px;
            width: 35px; 
            height: 130px;
            background: #a31d1d; 
            z-index: 1;
            clip-path: polygon(0 0, 100% 0, 100% 100%, 50% 85%, 0 100%);
        }
        
        .page { 
            flex: 1; 
            padding: 40px; 
            display: flex; 
            flex-direction: column; 
            position: relative; 
        }
        
        .left-page { 
            border-right: 1px solid rgba(0,0,0,0.1); 
        }
        
        .page-content {
            flex: 1; 
            font-size: 1.15rem;
            line-height: 1.6; 
            color: #332b22;
            white-space: pre-wrap;
            overflow: hidden;
        }
        
        .page-number { 
            position: absolute; 
            bottom: 10px; 
            left: 50%; 
            transform: translateX(-50%); 
            font-size: 0.75rem; 
            color: #999; 
        }
        
        .chapter-title {
            text-align: center;
            color: #a31d1d;
            font-weight: bold;
            margin: 10px 0;
            font-size: 1.1rem;
            line-height: 1.3;
        }
        
        .chapter-end {
            text-align: center;
            color: #999;
            font-style: italic;
            margin-top: 30px;
            font-size: 0.9rem;
        }
        
        @media print {
            body { 
                background: white;
                padding: 0;
                display: block;
            }
            
            .book {
                width: 100%;
                height: auto;
                border: none;
                box-shadow: none;
                display: block;
                page-break-after: always;
            }
            
            .bookmark {
                display: none;
            }
            
            .page {
                border: none;
                min-height: 100vh;
                page-break-inside: avoid;
            }
        }
        
        @media (max-width: 768px) {
            .book {
                width: 90vw;
                max-width: 600px;
                height: 400px;
            }
            
            .page {
                padding: 25px;
            }
            
            .page-content {
                font-size: 1rem;
            }
        }
    </style>
</head>
<body>
    <div class="book-container">
        <div class="bookmark"></div>
        <div class="book">
`;

    // Funktion zum Aufteilen von Text auf max. 17 Zeilen mit je 36 Zeichen
    function splitContentToPages(content) {
        const maxLinesPerPage = 17;
        const maxCharsPerLine = 36;
        const lines = [];
        
        // Entferne HTML-Tags komplett für die Verarbeitung
        const cleanContent = content.replace(/<[^>]*>/g, '');
        
        // Zuerst den Text in Zeilen mit max. 36 Zeichen aufteilen
        const words = cleanContent.split(' ');
        let currentLine = '';
        let currentLineLength = 0;
        
        words.forEach(word => {
            if (currentLineLength === 0) {
                currentLine = word;
                currentLineLength = word.length;
            } else if (currentLineLength + 1 + word.length <= maxCharsPerLine) {
                currentLine += ' ' + word;
                currentLineLength += 1 + word.length;
            } else {
                lines.push(currentLine);
                currentLine = word;
                currentLineLength = word.length;
            }
        });
        
        if (currentLine) {
            lines.push(currentLine);
        }
        
        // Jetzt die Zeilen auf Seiten mit max. 17 Zeilen aufteilen
        const pages = [];
        for (let i = 0; i < lines.length; i += maxLinesPerPage) {
            pages.push(lines.slice(i, i + maxLinesPerPage).join('\n'));
        }
        
        return pages;
    }

    // Füge Inhalt hinzu
    const sortedPages = Object.keys(data.content).map(Number).sort((a, b) => a - b);
    let pageContentLeft = '';
    let pageContentRight = '';
    let leftPageNum = 1;
    let rightPageNum = 2;
    
    sortedPages.forEach((pageId, index) => {
        const content = data.content[pageId];
        if (!content) return;
        
        // Teile den Inhalt auf max. 17 Zeilen auf
        const contentPages = splitContentToPages(content);
        
        contentPages.forEach((pageContent, pageIndex) => {
            // Verteile auf linke/rechte Seiten
            if (pageIndex % 2 === 0) {
                pageContentLeft = pageContent;
            } else {
                pageContentRight = pageContent;
                
                // Erstelle beide Seiten
                html += `
                    <div class="page left-page">
                        <div class="page-content">${pageContentLeft}</div>
                        <div class="page-number">Seite ${leftPageNum}</div>
                    </div>
                    <div class="page right-page">
                        <div class="page-content">${pageContentRight}</div>
                        <div class="page-number">Seite ${rightPageNum}</div>
                    </div>
`;
                leftPageNum += 2;
                rightPageNum += 2;
                pageContentLeft = '';
                pageContentRight = '';
            }
        });
    });
    
    // Falls eine ungerade Anzahl Seiten, füge die letzte Seite hinzu
    if (pageContentLeft) {
        html += `
            <div class="page left-page">
                <div class="page-content">${pageContentLeft}</div>
                <div class="page-number">Seite ${leftPageNum}</div>
            </div>
            <div class="page right-page">
                <div class="page-content"></div>
                <div class="page-number">Seite ${rightPageNum}</div>
            </div>
`;
    }
    
    html += `
        </div>
    </div>
</body>
</html>`;
    
    return html;
}

function importBook() {
    const file = document.getElementById('import-file').files[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = function(e) {
        try {
            const content = e.target.result;
            
            // Parse HTML to extract content
            const parser = new DOMParser();
            const doc = parser.parseFromString(content, 'text/html');
            
            // Find all page content elements
            const pageElements = doc.querySelectorAll('.page-content');
            const importedContent = {};
            
            pageElements.forEach((element, index) => {
                let textContent = element.textContent || element.innerText || '';
                importedContent[index] = textContent.trim();
            });
            
            // Update book data
            bookData = importedContent;
            
            // Synchronisiere mit Server
            Object.keys(bookData).forEach(pageId => {
                socket.emit('book-update', { pageId: Number(pageId), text: bookData[pageId] });
            });
            
            // Update UI
            currentPage = 0;
            updateDisplay();
            
            alert('Buch erfolgreich importiert!');
        } catch (error) {
            alert('Fehler beim Import: ' + error.message);
        }
    };
    reader.readAsText(file);
}

// Socket Event Handlers
socket.on('init-data', (data) => {
    bookData = data.bookContent || {};
    currentPage = data.currentPage || 0;
    updateDisplay();
});

socket.on('book-update', (data) => {
    bookData[data.pageId] = data.text;
    if (data.pageId === currentPage || data.pageId === currentPage + 1) updateDisplay();
});

socket.on('page-change', (data) => {
    currentPage = data.page;
    updateDisplay();
});

socket.on('cursor-position', (data) => {
    if (data.username !== username) {
        updateRemoteCursor(data);
    }
});

socket.on('user-disconnected', (data) => {
    // Remove cursor of disconnected user
    const cursor = remoteCursors[data.username];
    if (cursor && cursor.parentNode) {
        cursor.remove();
        delete remoteCursors[data.username];
    }
});

// Chat
document.getElementById('send-btn').onclick = () => {
    if (chatInput.value.trim()) { 
        socket.emit('message', { text: chatInput.value, username }); 
        chatInput.value = ""; 
    }
};

socket.on('message', addMsg);
function addMsg(data) {
    const div = document.createElement('div');
    div.className = 'bubble';
    div.innerHTML = `<strong>${data.username}:</strong> ${data.text}`;
    chatBox.appendChild(div);
    chatBox.scrollTop = chatBox.scrollHeight;
}

// UHR & AKKU
function updateClock() {
    const now = new Date();
    document.getElementById('phone-time').innerText = now.getHours().toString().padStart(2, '0') + ":" + now.getMinutes().toString().padStart(2, '0');
}
setInterval(updateClock, 1000);
updateClock();

if (navigator.getBattery) {
    navigator.getBattery().then(bat => {
        const update = () => document.getElementById('phone-battery').innerText = Math.floor(bat.level * 100) + "% 🔋";
        update();
        bat.onlevelchange = update;
    });
}
