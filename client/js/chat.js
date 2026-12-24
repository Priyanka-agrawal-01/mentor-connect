// MentorConnect - Chat page
// Shows the logged-in user's conversations and sends messages over Socket.io.
// Names and messages are written by other users, so they are only ever added to the page as text.

const DEFAULT_AVATAR = 'assets/profile-placeholder.svg';
const MESSAGES_PER_PAGE = 50;
const OFFLINE_MESSAGE = 'You are offline, so your message was not sent. Try again when you are connected.';

// Words hidden behind asterisks until they are clicked
const HIDDEN_WORDS = [
    'damn', 'hell', 'shit', 'fuck', 'asshole', 'bitch',
    'bastard', 'crap', 'idiot', 'stupid', 'dumb',
    'loser', 'jerk', 'moron', 'bullshit'
];
const HIDDEN_WORD_PATTERN = new RegExp(`\\b(${HIDDEN_WORDS.join('|')})\\b`, 'i');

const chat = {
    currentUserId: null,
    conversations: [],

    // The open chat: { id, userId, name, profileImage, online }.
    // id is null for a new chat until its first message is sent.
    current: null,

    shownMessageIds: new Set(),
    oldestTimestamp: null,
    isLoadingEarlier: false,
    isSending: false,
    isAtBottom: true,

    async init() {
        const currentUser = await checkAuthStatus();
        if (!currentUser) {
            window.location.href = 'login.html';
            return;
        }

        this.currentUserId = currentUser.id;
        document.querySelector('.user-name').textContent = `${currentUser.firstName} ${currentUser.lastName}`;
        document.querySelector('.user-email').textContent = currentUser.email;

        this.messageInput = document.getElementById('message-input');
        this.messageList = document.getElementById('message-list');
        this.messageScroller = document.getElementById('chat-messages');

        this.setupEventListeners();

        // Handlers have to be added after connect(), which creates the socket
        window.socketClient.connect(this.currentUserId);
        this.setupSocketEvents();

        await this.openRequestedChat();
    },

    setupEventListeners() {
        document.getElementById('send-message').addEventListener('click', () => this.sendMessage());

        // Enter sends, Shift+Enter starts a new line, and Enter while composing (e.g. Hindi input) does neither
        this.messageInput.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
                event.preventDefault();
                this.sendMessage();
            }
        });

        document.getElementById('conversation-search').addEventListener('input', () => this.renderConversations());
        document.getElementById('load-earlier').addEventListener('click', () => this.loadEarlierMessages());
        document.getElementById('back-to-conversations').addEventListener('click', () => this.closeChat());

        // Stay on the newest message when the list grows after it is drawn (Tailwind adds its styles late),
        // but not if the user has scrolled up to read earlier ones
        let lastScrollTop = 0;
        this.messageScroller.addEventListener('scroll', () => {
            const { scrollHeight, scrollTop, clientHeight } = this.messageScroller;
            if (scrollHeight - scrollTop - clientHeight < 40) {
                this.isAtBottom = true;
            } else if (scrollTop < lastScrollTop) {
                this.isAtBottom = false;
            }
            lastScrollTop = scrollTop;
        });
        new ResizeObserver(() => {
            if (this.isAtBottom) {
                this.scrollToBottom();
            }
        }).observe(this.messageList);

        // Messages that arrive while this tab is in the background count as read once it is looked at
        document.addEventListener('visibilitychange', () => {
            this.markCurrentAsRead();
            this.renderConversations();
        });

        document.getElementById('user-menu-button').addEventListener('click', () => {
            document.getElementById('profile-dropdown').classList.toggle('hidden');
        });
        document.getElementById('mobile-menu-button').addEventListener('click', () => {
            document.getElementById('mobile-menu').classList.toggle('hidden');
        });
    },

    setupSocketEvents() {
        const socketClient = window.socketClient;

        // Runs on the first connection and every reconnection, to pick up anything missed while offline
        socketClient.on('connect', () => {
            if (document.getElementById('chat-error').textContent === OFFLINE_MESSAGE) {
                this.showError('');
            }
            socketClient.getConversations();
            this.loadMessages();
            this.loadNewChatStatus();
        });

        socketClient.on('connect_error', (error) => {
            if (error.message === 'Invalid token' || error.message === 'Authentication required') {
                handleLogout();
            }
        });

        socketClient.on('conversations-list', (conversations) => {
            this.conversations = conversations.map(conversation => ({
                ...conversation,
                name: conversation.isGroupChat
                    ? conversation.groupName || 'Group chat'
                    : `${conversation.firstName} ${conversation.lastName}`
            }));
            this.linkCurrentChat();
            this.renderConversations();
        });

        socketClient.on('messages-list', (data) => {
            if (this.current && data.conversationId === this.current.id) {
                this.showMessages(data.messages);
            }
        });

        // Sent to everyone in the conversation, including the sender's own tabs
        socketClient.on('new-message', (data) => {
            if (this.current && data.conversationId === this.current.id) {
                this.addMessage(data.message);
                this.markCurrentAsRead();
            }
            socketClient.getConversations();
        });

        socketClient.on('user-status-change', (data) => this.setOnline(data.userId, data.status === 'online'));

        socketClient.on('online-users-status', (statuses) => {
            Object.entries(statuses).forEach(([userId, status]) => this.setOnline(userId, status === 'online'));
        });

        socketClient.on('error', (error) => this.showError(error.message));
    },

    // Open the chat asked for by a Message button on another page
    async openRequestedChat() {
        const userId = new URLSearchParams(window.location.search).get('userId') ||
            sessionStorage.getItem('activeChatMentorId');
        sessionStorage.removeItem('activeChatMentorId');
        sessionStorage.removeItem('activeChatMentorName');

        if (!userId || userId === this.currentUserId) return;

        try {
            const response = await fetch(`/api/users/${encodeURIComponent(userId)}`, {
                headers: { 'x-auth-token': sessionStorage.getItem('token') }
            });
            const data = await response.json();
            if (!response.ok || !data.success) {
                throw new Error(data.message);
            }

            this.openChat({
                id: null,
                userId: data.user._id,
                name: `${data.user.firstName} ${data.user.lastName}`,
                profileImage: data.user.profileImage
            });
            this.loadNewChatStatus();
            // Use their existing conversation if the list has already arrived
            this.linkCurrentChat();
            this.renderConversations();
        } catch (error) {
            console.error('Error opening chat:', error);
            this.showError('Could not open that chat. The person may no longer be on MentorConnect.');
        }
    },

    openChat(conversation) {
        this.current = { ...conversation };
        this.messageInput.value = '';
        this.showError('');

        document.getElementById('empty-state').classList.add('hidden');
        document.getElementById('open-chat').classList.remove('hidden');
        // On phones only one of the two panels fits
        document.getElementById('conversations-panel').classList.add('hidden');
        document.getElementById('chat-panel').classList.remove('hidden');

        this.renderHeader();
        this.renderConversations();
        this.clearMessages();
        this.loadMessages();
        this.messageInput.focus();
    },

    closeChat() {
        this.current = null;
        this.showError('');
        document.getElementById('empty-state').classList.remove('hidden');
        document.getElementById('open-chat').classList.add('hidden');
        document.getElementById('conversations-panel').classList.remove('hidden');
        document.getElementById('chat-panel').classList.add('hidden');
        this.renderConversations();
    },

    // Match the open chat with its saved conversation once there is one
    linkCurrentChat() {
        if (!this.current) return;

        const isNewChat = !this.current.id;
        const saved = this.conversations.find(conversation => isNewChat
            ? !conversation.isGroupChat && conversation.userId === this.current.userId
            : conversation.id === this.current.id);
        if (!saved) return;

        Object.assign(this.current, saved);
        this.renderHeader();
        if (isNewChat) {
            this.loadMessages();
        }
    },

    // Saved conversations come with their online status; for a new chat it has to be asked for
    loadNewChatStatus() {
        if (this.current && !this.current.id && window.socketClient.connected) {
            window.socketClient.getUserStatuses([this.current.userId]);
        }
    },

    setOnline(userId, isOnline) {
        this.conversations.forEach(conversation => {
            if (!conversation.isGroupChat && conversation.userId === userId) {
                conversation.online = isOnline;
            }
        });
        if (this.current && !this.current.isGroupChat && this.current.userId === userId) {
            this.current.online = isOnline;
            this.renderHeader();
        }
        this.renderConversations();
    },

    renderHeader() {
        const { name, userId, profileImage, online, isGroupChat } = this.current;

        document.getElementById('header-name').textContent = name;
        document.getElementById('header-avatar').src = profileImage || DEFAULT_AVATAR;

        const status = document.getElementById('header-status');
        status.textContent = online ? 'Online' : 'Offline';
        status.className = `text-xs ${online ? 'text-leaf-800 font-medium' : 'text-leaf-600'}`;
        document.getElementById('header-dot').className =
            `absolute bottom-0 right-0 block h-2.5 w-2.5 rounded-full ring-2 ring-white ${online ? 'bg-green-500' : 'bg-leaf-400'}`;

        const profileLink = document.getElementById('header-profile');
        profileLink.href = `profile.html?id=${encodeURIComponent(userId)}`;
        profileLink.classList.toggle('hidden', Boolean(isGroupChat));
    },

    renderConversations() {
        const search = document.getElementById('conversation-search').value.trim().toLowerCase();
        const matches = this.conversations.filter(conversation => conversation.name.toLowerCase().includes(search));

        document.getElementById('conversations-list').replaceChildren(
            ...matches.map(conversation => this.createConversationItem(conversation))
        );

        const message = document.getElementById('conversations-message');
        message.textContent = search ? 'No conversations match your search.' : 'No conversations yet.';
        message.classList.toggle('hidden', matches.length > 0);
    },

    createConversationItem(conversation) {
        const isOpen = Boolean(this.current) && conversation.id === this.current.id;
        // The open chat is being read, even if the server has not saved that yet
        const unreadCount = isOpen && !document.hidden ? 0 : conversation.unreadCount;

        const item = document.createElement('li');
        item.className = isOpen ? 'bg-leaf-100' : '';

        const button = createElement('button', 'conversation-item w-full text-left px-4 py-3 hover:bg-leaf-50 transition duration-150 ease-in-out');
        button.type = 'button';
        button.dataset.conversationId = conversation.id;
        button.addEventListener('click', () => this.openChat(conversation));

        const avatar = createElement('div', 'flex-shrink-0 relative');
        avatar.append(
            createAvatar(conversation.profileImage, 'h-12 w-12'),
            createElement('span', `absolute bottom-0 right-0 block h-3 w-3 rounded-full ring-2 ring-white ${conversation.online ? 'bg-green-500' : 'bg-leaf-400'}`)
        );

        const firstLine = createElement('div', 'flex items-center justify-between');
        firstLine.append(
            createElement('p', 'text-sm font-medium text-leaf-950 truncate', conversation.name),
            createElement('p', 'ml-2 flex-shrink-0 text-xs text-leaf-600', formatTime(conversation.lastMessageTime))
        );

        const secondLine = createElement('div', 'flex items-center justify-between');
        secondLine.append(createElement(
            'p',
            `text-sm truncate ${unreadCount > 0 ? 'font-semibold text-leaf-950' : 'text-leaf-600'}`,
            hideWords(conversation.lastMessage || 'No messages yet')
        ));
        if (unreadCount > 0) {
            secondLine.append(createElement('span', 'unread-count ml-2 flex-shrink-0 bg-sun-400 text-leaf-950 font-medium text-xs rounded-full px-2 py-0.5', unreadCount));
        }

        const details = createElement('div', 'flex-1 min-w-0');
        details.append(firstLine, secondLine);

        const row = createElement('div', 'flex items-center space-x-3');
        row.append(avatar, details);
        button.append(row);
        item.append(button);
        return item;
    },

    clearMessages() {
        this.messageList.replaceChildren();
        this.shownMessageIds.clear();
        this.oldestTimestamp = null;
        this.isLoadingEarlier = false;
        document.getElementById('load-earlier').classList.add('hidden');
        // A chat with a saved conversation shows this only once its messages have loaded
        document.getElementById('no-messages').classList.toggle('hidden', Boolean(this.current && this.current.id));
    },

    // Load the latest messages of the open chat
    loadMessages() {
        // While offline this is skipped; the connect handler calls it again
        if (!this.current || !this.current.id || !window.socketClient.connected) return;

        this.clearMessages();
        window.socketClient.getMessages(this.current.id, MESSAGES_PER_PAGE);
        this.markCurrentAsRead();
    },

    loadEarlierMessages() {
        if (this.isLoadingEarlier || !window.socketClient.connected) return;

        this.isLoadingEarlier = true;
        window.socketClient.getMessages(this.current.id, MESSAGES_PER_PAGE, this.oldestTimestamp);
    },

    // Show a page of messages from the server above anything already on screen
    showMessages(messages) {
        const wasLoadingEarlier = this.isLoadingEarlier;
        this.isLoadingEarlier = false;

        const heightBefore = this.messageScroller.scrollHeight;
        const newMessages = messages.filter(message => !this.shownMessageIds.has(message._id));
        newMessages.forEach(message => this.shownMessageIds.add(message._id));
        this.messageList.prepend(...newMessages.map(message => this.createMessage(message)));

        if (messages.length > 0) {
            this.oldestTimestamp = messages[0].timestamp;
        }
        document.getElementById('load-earlier').classList.toggle('hidden', messages.length < MESSAGES_PER_PAGE);
        document.getElementById('no-messages').classList.toggle('hidden', this.shownMessageIds.size > 0);

        if (wasLoadingEarlier) {
            // Keep the messages that were on screen where they were
            this.messageScroller.scrollTop += this.messageScroller.scrollHeight - heightBefore;
        } else {
            this.scrollToBottom();
        }
    },

    // Add a new message to the end of the open chat
    addMessage(message) {
        if (this.shownMessageIds.has(message._id)) return;

        this.shownMessageIds.add(message._id);
        this.messageList.append(this.createMessage(message));
        document.getElementById('no-messages').classList.add('hidden');

        const isMine = Boolean(message.sender) && message.sender._id === this.currentUserId;
        if (isMine || this.isAtBottom) {
            this.scrollToBottom();
        }
    },

    createMessage(message) {
        const isMine = Boolean(message.sender) && message.sender._id === this.currentUserId;

        const text = createElement('p', 'message-text text-sm whitespace-pre-wrap break-words');
        addTextWithHiddenWords(text, message.content);

        const bubble = createElement('div', `min-w-0 rounded-2xl shadow-sm px-4 py-2 max-w-xs sm:max-w-md ${
            isMine ? 'bg-leaf-900 text-white rounded-br-none' : 'bg-white rounded-bl-none'
        }`);
        bubble.append(text, createElement('p', `text-xs mt-1 ${isMine ? 'text-leaf-200' : 'text-leaf-600'}`, formatTime(message.timestamp)));

        const row = createElement('div', `flex items-end ${isMine ? 'justify-end' : ''}`);
        if (!isMine) {
            const avatar = createElement('div', 'flex-shrink-0 mr-3');
            avatar.append(createAvatar(message.sender && message.sender.profileImage, 'h-8 w-8'));
            row.append(avatar);
        }
        row.append(bubble);
        return row;
    },

    sendMessage() {
        const content = this.messageInput.value.trim();
        if (!content || !this.current || this.isSending) return;

        if (!window.socketClient.connected) {
            this.showError(OFFLINE_MESSAGE);
            return;
        }

        const target = this.current;
        const conversationId = target.id || `${this.currentUserId}_${target.userId}`;
        this.setSending(true);
        this.messageInput.value = '';

        window.socketClient.sendMessage(conversationId, this.currentUserId, content, (result) => {
            this.setSending(false);

            if (!result.success) {
                this.showError(`Your message was not sent. ${result.error}.`);
                // Give the text back, unless they have moved on to something else
                if (this.current === target && !this.messageInput.value) {
                    this.messageInput.value = content;
                }
                return;
            }

            this.showError('');
            target.id = result.conversationId;
            if (this.current === target) {
                this.addMessage(result.message);
            }
        });
    },

    setSending(isSending) {
        this.isSending = isSending;
        const button = document.getElementById('send-message');
        button.disabled = isSending;
        button.classList.toggle('opacity-50', isSending);
    },

    markCurrentAsRead() {
        if (this.current && this.current.id && !document.hidden && window.socketClient.connected) {
            window.socketClient.markMessagesAsRead(this.current.id, this.currentUserId);
        }
    },

    scrollToBottom() {
        this.isAtBottom = true;
        this.messageScroller.scrollTop = this.messageScroller.scrollHeight;
    },

    // Show a message at the top of the page; an empty one hides it
    showError(message) {
        const banner = document.getElementById('chat-error');
        banner.textContent = message;
        banner.classList.toggle('hidden', !message);
    }
};

function createElement(tag, className, text) {
    const element = document.createElement(tag);
    element.className = className;
    if (text !== undefined) {
        element.textContent = text;
    }
    return element;
}

function createAvatar(profileImage, sizeClasses) {
    const avatar = createElement('img', `${sizeClasses} rounded-full`);
    avatar.src = profileImage || DEFAULT_AVATAR;
    avatar.alt = '';
    return avatar;
}

// Time for today's messages, date and time for older ones
function formatTime(timestamp) {
    const date = new Date(timestamp);
    const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (date.toDateString() === new Date().toDateString()) {
        return time;
    }
    return `${date.toLocaleDateString([], { day: 'numeric', month: 'short' })}, ${time}`;
}

// Splitting on a pattern with one group puts the matched words at the odd positions
function hideWords(text) {
    return text.split(HIDDEN_WORD_PATTERN)
        .map((part, index) => index % 2 === 0 ? part : '*'.repeat(part.length))
        .join('');
}

// Add text to an element, with hidden words that show for 3 seconds when clicked
function addTextWithHiddenWords(element, text) {
    text.split(HIDDEN_WORD_PATTERN).forEach((part, index) => {
        if (index % 2 === 0) {
            element.append(part);
            return;
        }

        const stars = '*'.repeat(part.length);
        const hiddenWord = createElement('span', 'censored-word text-leaf-950', stars);
        hiddenWord.addEventListener('click', () => {
            hiddenWord.textContent = part;
            setTimeout(() => {
                hiddenWord.textContent = stars;
            }, 3000);
        });
        element.append(hiddenWord);
    });
}

document.addEventListener('DOMContentLoaded', () => chat.init());
