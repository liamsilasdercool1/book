const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

let gameState = {
    bookContent: {}, 
    chatHistory: [],
    chapters: [],
    currentPage: 0 // Add current page tracking
};

let users = new Map(); // Store user information

io.on('connection', (socket) => {
    socket.emit('init-data', gameState);

    socket.on('user-join', (data) => {
        users.set(socket.id, data);
        socket.broadcast.emit('user-joined', data);
    });

    socket.on('book-update', (data) => {
        gameState.bookContent[data.pageId] = data.text;
        socket.broadcast.emit('book-update', data);
    });

    socket.on('chapters-update', (chapters) => {
        gameState.chapters = chapters;
        socket.broadcast.emit('chapters-update', chapters);
    });

    socket.on('cursor-position', (data) => {
        socket.broadcast.emit('cursor-position', data);
    });

    socket.on('page-change', (data) => {
        gameState.currentPage = data.page;
        socket.broadcast.emit('page-change', data);
    });

    socket.on('message', (data) => {
        const messageData = {
            text: data.text,
            username: data.username || 'Anonymous'
        };
        gameState.chatHistory.push(messageData);
        if (gameState.chatHistory.length > 30) gameState.chatHistory.shift();
        io.emit('message', messageData);
    });

    socket.on('disconnect', () => {
        const user = users.get(socket.id);
        if (user) {
            socket.broadcast.emit('user-disconnected', user);
            users.delete(socket.id);
        }
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Server läuft: http://localhost:${PORT}`);
});