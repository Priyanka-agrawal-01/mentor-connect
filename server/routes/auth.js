// Authentication Routes
const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');
const User = require('../models/User');
const auth = require('../middleware/auth');
const loginLimit = require('../middleware/login-limit');
const { getJwtSecret } = require('../utils/jwt');

const googleClient = new OAuth2Client();

// Account types a user may pick when signing up; admins must be promoted in the database
const SELF_SIGNUP_USER_TYPES = ['student', 'mentor'];

// @route   POST api/auth/register
// @desc    Register a new user
// @access  Public
router.post('/register', async (req, res) => {
    try {
        const { firstName, lastName, email, password, userType, batch, branch } = req.body;

        // Reject non-string credentials so query operators like {"$ne": null} can't reach MongoDB
        if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
            return res.status(400).json({
                success: false,
                message: 'Email and password are required'
            });
        }

        if (userType && !SELF_SIGNUP_USER_TYPES.includes(userType)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid user type'
            });
        }

        // Check if user exists
        let user = await User.findOne({ email });
        if (user) {
            return res.status(400).json({ 
                success: false,
                message: 'User already exists'
            });
        }
        
        // Validate required fields
        if (!batch || !branch) {
            return res.status(400).json({
                success: false,
                message: 'Batch and branch are required fields'
            });
        }
        
        // Create new user
        user = new User({
            firstName,
            lastName,
            email,
            password,
            userType: userType || 'student',
            batch,
            branch,
            accountStatus: 'pending',
            verificationProgress: 0
        });
        
        // Hash password
        const salt = await bcrypt.genSalt(10);
        user.password = await bcrypt.hash(password, salt);
        
        // Save user
        await user.save();
        
        // Generate JWT token
        const payload = {
            user: {
                id: user.id
            }
        };
        
        jwt.sign(
            payload,
            getJwtSecret(),
            { expiresIn: '7d' },
            (err, token) => {
                if (err) throw err;
                res.json({
                    success: true,
                    token,
                    user: {
                        id: user.id,
                        firstName: user.firstName,
                        lastName: user.lastName,
                        email: user.email,
                        userType: user.userType,
                        batch: user.batch,
                        branch: user.branch,
                        accountStatus: user.accountStatus,
                        verificationProgress: user.verificationProgress
                    }
                });
            }
        );
    } catch (err) {
        console.error(err.message);
        res.status(500).json({ 
            success: false,
            message: 'Server error'
        });
    }
});

// @route   POST api/auth/login
// @desc    Login user and get token
// @access  Public
router.post('/login', loginLimit, async (req, res) => {
    try {
        const { email, password } = req.body;

        // Reject non-string credentials so query operators like {"$ne": null} can't reach MongoDB
        if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
            return res.status(400).json({
                success: false,
                message: 'Email and password are required'
            });
        }

        // Check if user exists
        const user = await User.findOne({ email });
        if (!user) {
            return res.status(400).json({ 
                success: false,
                message: 'Invalid credentials'
            });
        }
        
        // Verify password
        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            return res.status(400).json({ 
                success: false,
                message: 'Invalid credentials'
            });
        }
        
        // Update online status
        user.isOnline = true;
        user.lastSeen = Date.now();
        await user.save();
        
        // Generate JWT token
        const payload = {
            user: {
                id: user.id
            }
        };
        
        jwt.sign(
            payload,
            getJwtSecret(),
            { expiresIn: '7d' },
            (err, token) => {
                if (err) throw err;
                res.json({
                    success: true,
                    token,
                    user: {
                        id: user.id,
                        firstName: user.firstName,
                        lastName: user.lastName,
                        email: user.email,
                        userType: user.userType,
                        profileImage: user.profileImage,
                        batch: user.batch,
                        branch: user.branch,
                        accountStatus: user.accountStatus,
                        verificationProgress: user.verificationProgress,
                        documentsVerified: {
                            idCard: user.documents?.idCard?.verified || false,
                            marksheet: user.documents?.marksheet?.verified || false
                        }
                    }
                });
            }
        );
    } catch (err) {
        console.error(err.message);
        res.status(500).json({ 
            success: false,
            message: 'Server error'
        });
    }
});

// @route   GET api/auth/user
// @desc    Get user data
// @access  Private
router.get('/user', auth, async (req, res) => {
    try {
        const user = await User.findById(req.user.id).select('-password');
        if (!user) {
            return res.status(404).json({ 
                success: false,
                message: 'User not found'
            });
        }
        
        res.json({
            success: true,
            user
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).json({ 
            success: false,
            message: 'Server error'
        });
    }
});

// @route   POST api/auth/google
// @desc    Login/Register with Google
// @access  Public
router.post('/google', async (req, res) => {
    try {
        const { token, userType } = req.body;

        if (!process.env.GOOGLE_CLIENT_ID) {
            return res.status(503).json({
                success: false,
                message: 'Google sign-in is not configured'
            });
        }

        if (typeof token !== 'string' || !token) {
            return res.status(400).json({
                success: false,
                message: 'Google ID token is required'
            });
        }

        if (userType && !SELF_SIGNUP_USER_TYPES.includes(userType)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid user type'
            });
        }

        // Verify the ID token with Google; user info comes only from the verified token
        let googlePayload;
        try {
            const ticket = await googleClient.verifyIdToken({
                idToken: token,
                audience: process.env.GOOGLE_CLIENT_ID
            });
            googlePayload = ticket.getPayload();
        } catch (err) {
            return res.status(401).json({
                success: false,
                message: 'Invalid Google token'
            });
        }

        if (!googlePayload || !googlePayload.email || !googlePayload.email_verified) {
            return res.status(401).json({
                success: false,
                message: 'Google account email is not verified'
            });
        }

        const googleUser = {
            email: googlePayload.email,
            firstName: googlePayload.given_name || googlePayload.name,
            lastName: googlePayload.family_name,
            profileImage: googlePayload.picture
        };

        // Check if user exists
        let user = await User.findOne({ email: googleUser.email });

        if (!user) {
            // Create new user
            user = new User({
                firstName: googleUser.firstName,
                lastName: googleUser.lastName,
                email: googleUser.email,
                // Random password nobody knows, so this account can't be logged into via /login
                password: crypto.randomBytes(32).toString('hex'),
                userType: userType || 'student',
                profileImage: googleUser.profileImage
            });
            
            // Hash the password
            const salt = await bcrypt.genSalt(10);
            user.password = await bcrypt.hash(user.password, salt);
            
            await user.save();
        }
        
        // Update last active timestamp
        user.lastActive = Date.now();
        await user.save();
        
        // Generate JWT token
        const payload = {
            user: {
                id: user.id
            }
        };
        
        jwt.sign(
            payload,
            getJwtSecret(),
            { expiresIn: '7d' },
            (err, jwtToken) => {
                if (err) throw err;
                res.json({
                    success: true,
                    token: jwtToken,
                    user: {
                        id: user.id,
                        firstName: user.firstName,
                        lastName: user.lastName,
                        email: user.email,
                        userType: user.userType,
                        profileImage: user.profileImage,
                        isProfileComplete: user.isProfileComplete
                    }
                });
            }
        );
    } catch (err) {
        console.error(err.message);
        res.status(500).json({ 
            success: false,
            message: 'Server error'
        });
    }
});

// @route   POST api/auth/linkedin
// @desc    Login/Register with LinkedIn
// @access  Public
router.post('/linkedin', async (req, res) => {
    // Similar implementation to Google auth
    // Omitted for brevity
    res.json({
        success: true,
        message: 'LinkedIn authentication would be implemented here'
    });
});

module.exports = router;
