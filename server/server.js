// MentorConnect - Main Server File
const express = require('express');
const dns = require('dns');
const http = require('http');
const cors = require('cors');
const morgan = require('morgan');
const path = require('path');
const dotenv = require('dotenv');
const { connectDB, mongoose } = require('./utils/database');
const createSocketServer = require('./socket');

// Import routes
const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const mentorshipRoutes = require('./routes/mentorships');
const messageRoutes = require('./routes/messages');
const goalRoutes = require('./routes/goals');
const badgeRoutes = require('./routes/badges');
const communityRoutes = require('./routes/communities');
const searchRoutes = require('./routes/search');

// Load environment variables
dotenv.config();

// Refuse to start without a JWT secret, since tokens could not be signed or verified
if (!process.env.JWT_SECRET) {
    console.error('JWT_SECRET is not set. Add it to your .env file before starting the server.');
    process.exit(1);
}

// On some Windows networks Node can't read the system's DNS servers and falls back to
// 127.0.0.1, so mongodb+srv:// addresses fail with "querySrv ECONNREFUSED".
// Use public DNS servers in that case.
if (process.platform === 'win32' && dns.getServers().join() === '127.0.0.1') {
    dns.setServers(['8.8.8.8', '1.1.1.1']);
}

// Initialize Express app
const app = express();
const server = http.createServer(app);

// Configure CORS options
const corsOptions = {
  origin: ['http://localhost:5000', 'http://127.0.0.1:5000', '*'],
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true
};

// Middleware
app.use(cors(corsOptions));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(morgan('dev'));

// Connect to MongoDB
connectDB()
  .then(() => console.log('MongoDB connection established'))
  .catch(err => console.error('MongoDB connection error:', err));

// Initialize Socket.io with explicit logging
console.log('Initializing Socket.io server...');
const io = createSocketServer(server);
app.set('io', io); // Lets routes send live updates
console.log('Socket.io server initialized');

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/mentorships', mentorshipRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/goals', goalRoutes);
app.use('/api/badges', badgeRoutes);
app.use('/api/communities', communityRoutes);
app.use('/api/search', searchRoutes);

// The host checks this to decide whether the app is working, which it isn't without its database
app.get('/api/health', (req, res) => {
  if (mongoose.connection.readyState !== mongoose.ConnectionStates.connected) {
    return res.status(503).json({ status: 'error', message: 'Database is not connected' });
  }
  res.status(200).json({ status: 'ok', message: 'MentorConnect API is running' });
});

// Serve static assets in production
if (process.env.NODE_ENV === 'production') {
    app.use(express.static(path.join(__dirname, '../client')));
    
    app.get('*', (req, res) => {
        res.sendFile(path.resolve(__dirname, '../client', 'index.html'));
    });
} else {
    app.use(express.static(path.join(__dirname, '../client')));
    app.get('*', (req, res) => {
        res.sendFile(path.join(__dirname, '../client/index.html'));
    });
}

// Error handling middleware
app.use((err, req, res, next) => {
    console.error(err.stack);
    res.status(500).json({
        success: false,
        message: 'Server Error',
        error: process.env.NODE_ENV === 'development' ? err.message : 'Something went wrong'
    });
});

// Start server
const PORT = process.env.PORT || 5000;
server.listen(PORT, () => console.log(`Server running on port ${PORT}`));

module.exports = { app, server };
