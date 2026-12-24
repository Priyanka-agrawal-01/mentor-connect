// Mentorship Routes
const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const auth = require('../middleware/auth');
const User = require('../models/User');
const Goal = require('../models/Goal');
const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const MentorshipRequest = require('../models/MentorshipRequest');
const { matchUserWithMentors } = require('../utils/ai-helpers');
const { PUBLIC_PROFILE_FIELDS } = require('../utils/user-fields');

// Options in the profile page's "Expected Duration" dropdown
const MENTORSHIP_DURATIONS = ['1-3 months', '3-6 months', '6-12 months', 'Over 1 year'];

/**
 * Load a student and mentor and check that the student can connect with the mentor
 * @param {String} studentId - ID of the requesting student
 * @param {String} mentorId - ID of the mentor
 * @returns {Object} - { student, mentor }, or { status, message } explaining why not
 */
async function loadMentorshipPair(studentId, mentorId) {
    const student = await User.findById(studentId);
    const mentor = await User.findById(mentorId);

    if (!student || !mentor) {
        return { status: 404, message: 'User not found' };
    }

    if (student.userType !== 'student') {
        return { status: 400, message: 'Only students can request mentorship' };
    }

    if (mentor.userType !== 'mentor') {
        return { status: 400, message: 'Can only request mentorship from mentors' };
    }

    // Check if already connected
    if (student.mentors.includes(mentor._id)) {
        return { status: 400, message: 'Already connected with this mentor' };
    }

    return { student, mentor };
}

/**
 * Connect a student with a mentor who has accepted their request
 * @param {String} studentId - ID of the student
 * @param {String} mentorId - ID of the mentor
 */
async function connectStudentWithMentor(studentId, mentorId) {
    // $addToSet never lists the same person twice
    await User.updateOne({ _id: studentId }, { $addToSet: { mentors: mentorId } });
    await User.updateOne({ _id: mentorId }, { $addToSet: { mentees: studentId } });
}

/**
 * Send a chat message about a mentorship request, and show it live in any tabs the two users have open.
 * The request itself is already saved, so a failure here is logged rather than reported to the user.
 * @param {Object} io - Socket.IO server
 * @param {Object} sender - User document of the sender
 * @param {Object} recipient - User document of the recipient
 * @param {String} content - Message text
 */
async function sendChatNote(io, sender, recipient, content) {
    try {
        // Reuse their one-on-one conversation if they already have one
        let conversation = await Conversation.findOne({
            isGroupChat: false,
            participants: { $all: [sender._id, recipient._id] }
        });

        if (!conversation) {
            conversation = new Conversation({
                participants: [sender._id, recipient._id]
            });
            await conversation.save();

            await User.updateMany(
                { _id: { $in: conversation.participants } },
                { $push: { conversations: conversation._id } }
            );
        }

        const note = new Message({
            conversation: conversation._id,
            sender: sender._id,
            content
        });
        await note.save();

        conversation.lastMessage = note._id;
        const recipientKey = recipient._id.toString();
        conversation.unreadCounts.set(recipientKey, (conversation.unreadCounts.get(recipientKey) || 0) + 1);
        await conversation.save();

        [sender, recipient].forEach(user => {
            io.to(`user:${user._id}`).emit('new-message', {
                conversationId: conversation._id,
                message: {
                    _id: note._id,
                    content: note.content,
                    sender: {
                        _id: sender._id,
                        firstName: sender.firstName,
                        lastName: sender.lastName,
                        profileImage: sender.profileImage
                    },
                    timestamp: note.timestamp,
                    isRead: user === sender
                }
            });
        });
    } catch (err) {
        console.error('Error sending mentorship chat note:', err.message);
    }
}

// @route   GET api/mentorships/mentors
// @desc    Get all mentors for a student
// @access  Private
router.get('/mentors', auth, async (req, res) => {
    try {
        const user = await User.findById(req.user.id);
        
        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }
        
        if (user.userType !== 'student') {
            return res.status(400).json({
                success: false,
                message: 'Only students can view their mentors'
            });
        }
        
        // Get user's mentors
        const mentors = await User.find({ 
            _id: { $in: user.mentors } 
        }).select(PUBLIC_PROFILE_FIELDS);
        
        res.json({
            success: true,
            mentors
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).json({
            success: false,
            message: 'Server error'
        });
    }
});

// @route   GET api/mentorships/mentees
// @desc    Get all mentees for a mentor
// @access  Private
router.get('/mentees', auth, async (req, res) => {
    try {
        const user = await User.findById(req.user.id);
        
        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }
        
        if (user.userType !== 'mentor') {
            return res.status(400).json({
                success: false,
                message: 'Only mentors can view their mentees'
            });
        }
        
        // Get user's mentees
        const mentees = await User.find({ 
            _id: { $in: user.mentees } 
        }).select(PUBLIC_PROFILE_FIELDS);
        
        res.json({
            success: true,
            mentees
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).json({
            success: false,
            message: 'Server error'
        });
    }
});

// @route   GET api/mentorships/requests
// @desc    Get the requests waiting for a mentor's answer
// @access  Private
router.get('/requests', auth, async (req, res) => {
    try {
        const user = await User.findById(req.user.id);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }

        if (user.userType !== 'mentor') {
            return res.status(400).json({
                success: false,
                message: 'Only mentors can view mentorship requests'
            });
        }

        const requests = await MentorshipRequest.find({ mentor: user._id, status: 'pending' })
            .sort({ createdAt: -1 })
            .populate('student', 'firstName lastName profileImage title batch branch');

        res.json({
            success: true,
            requests: requests.filter(request => request.student) // Skip students whose account is gone
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).json({
            success: false,
            message: 'Server error'
        });
    }
});

// @route   GET api/mentorships/status/:mentorId
// @desc    Get where you stand with a mentor: "connected", "pending" or "none"
// @access  Private
router.get('/status/:mentorId', auth, async (req, res) => {
    try {
        const { mentorId } = req.params;

        if (!mongoose.isObjectIdOrHexString(mentorId)) {
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }

        let status = 'none';
        if (await User.exists({ _id: req.user.id, mentors: mentorId })) {
            status = 'connected';
        } else if (await MentorshipRequest.exists({ student: req.user.id, mentor: mentorId, status: 'pending' })) {
            status = 'pending';
        }

        res.json({
            success: true,
            status
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).json({
            success: false,
            message: 'Server error'
        });
    }
});

// @route   POST api/mentorships/requests
// @desc    Request mentorship from a mentor's profile page. They are connected once the mentor accepts;
//          the student's note is also sent to the mentor in chat
// @access  Private
router.post('/requests', auth, async (req, res) => {
    try {
        const { mentorId, message, goals, duration } = req.body;

        if (!mongoose.isObjectIdOrHexString(mentorId)) {
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }

        if (typeof message !== 'string' || !message.trim() || typeof goals !== 'string' || !goals.trim()) {
            return res.status(400).json({
                success: false,
                message: 'Please include a message and your goals'
            });
        }

        if (!MENTORSHIP_DURATIONS.includes(duration)) {
            return res.status(400).json({
                success: false,
                message: 'Please choose an expected duration'
            });
        }

        const pair = await loadMentorshipPair(req.user.id, mentorId);

        if (!pair.student) {
            return res.status(pair.status).json({
                success: false,
                message: pair.message
            });
        }

        if (!pair.mentor.availableForMentorship) {
            return res.status(400).json({
                success: false,
                message: 'This mentor is not taking new mentees right now'
            });
        }

        try {
            await MentorshipRequest.create({
                student: pair.student._id,
                mentor: pair.mentor._id,
                message,
                goals,
                duration
            });
        } catch (err) {
            // The unique index allows one unanswered request per mentor
            if (err.code === 11000) {
                return res.status(400).json({
                    success: false,
                    message: 'You have already sent this mentor a request. Please wait for their answer.'
                });
            }
            throw err;
        }

        const io = req.app.get('io');
        io.to(`user:${pair.mentor._id}`).emit('connection-request');

        await sendChatNote(io, pair.student, pair.mentor, [
            'Mentorship request',
            message.trim(),
            `My goals: ${goals.trim()}`,
            `Expected duration: ${duration}`
        ].join('\n\n'));

        res.json({
            success: true,
            message: 'Mentorship request sent'
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).json({
            success: false,
            message: 'Server error'
        });
    }
});

// @route   PUT api/mentorships/requests/:id
// @desc    Accept or decline a mentorship request. Only the mentor it was sent to can answer it.
// @access  Private
router.put('/requests/:id', auth, async (req, res) => {
    try {
        const { status } = req.body;

        if (!['accepted', 'declined'].includes(status)) {
            return res.status(400).json({
                success: false,
                message: 'Status must be "accepted" or "declined"'
            });
        }

        // Looking for a pending request means it can only be answered once, even from two tabs
        const request = mongoose.isObjectIdOrHexString(req.params.id) && await MentorshipRequest.findOneAndUpdate(
            { _id: req.params.id, mentor: req.user.id, status: 'pending' },
            { status, respondedAt: new Date() },
            { new: true }
        );

        if (!request) {
            return res.status(404).json({
                success: false,
                message: 'This request was not found or has already been answered'
            });
        }

        if (status === 'accepted') {
            try {
                await connectStudentWithMentor(request.student, request.mentor);
            } catch (err) {
                // Put the request back so the mentor can try again
                request.status = 'pending';
                request.respondedAt = undefined;
                await request.save();
                throw err;
            }
        }

        const student = await User.findById(request.student);
        const mentor = await User.findById(request.mentor);
        if (student && mentor) {
            await sendChatNote(req.app.get('io'), mentor, student, `Mentorship request ${status}`);
        }

        res.json({
            success: true,
            message: `Mentorship request ${status}`
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).json({
            success: false,
            message: 'Server error'
        });
    }
});

// @route   DELETE api/mentorships/disconnect/:id
// @desc    End mentorship relationship
// @access  Private
router.delete('/disconnect/:id', auth, async (req, res) => {
    try {
        const user = await User.findById(req.user.id);
        const otherUser = await User.findById(req.params.id);
        
        if (!user || !otherUser) {
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }
        
        // Check relationship type
        if (user.userType === 'student' && otherUser.userType === 'mentor') {
            // Remove mentor from student's mentors
            user.mentors = user.mentors.filter(id => id.toString() !== req.params.id);
            await user.save();
            
            // Remove student from mentor's mentees
            otherUser.mentees = otherUser.mentees.filter(id => id.toString() !== req.user.id);
            await otherUser.save();
        } else if (user.userType === 'mentor' && otherUser.userType === 'student') {
            // Remove student from mentor's mentees
            user.mentees = user.mentees.filter(id => id.toString() !== req.params.id);
            await user.save();
            
            // Remove mentor from student's mentors
            otherUser.mentors = otherUser.mentors.filter(id => id.toString() !== req.user.id);
            await otherUser.save();
        } else {
            return res.status(400).json({
                success: false,
                message: 'Invalid mentorship relationship'
            });
        }
        
        res.json({
            success: true,
            message: 'Mentorship relationship ended'
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).json({
            success: false,
            message: 'Server error'
        });
    }
});

// @route   GET api/mentorships/recommended
// @desc    Get AI-recommended mentors
// @access  Private
router.get('/recommended', auth, async (req, res) => {
    try {
        const user = await User.findById(req.user.id);
        
        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }
        
        if (user.userType !== 'student') {
            return res.status(400).json({
                success: false,
                message: 'Only students can receive mentor recommendations'
            });
        }
        
        // Get all available mentors (excluding those already connected)
        const availableMentors = await User.find({ 
            userType: 'mentor',
            isProfileComplete: true,
            _id: { $nin: user.mentors }
        }).select(PUBLIC_PROFILE_FIELDS);
        
        // Use AI to match mentors with the user
        const recommendedMentors = await matchUserWithMentors(user, availableMentors);
        
        res.json({
            success: true,
            recommendations: recommendedMentors
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).json({
            success: false,
            message: 'Server error'
        });
    }
});

// @route   GET api/mentorships/sessions
// @desc    Get upcoming mentorship sessions
// @access  Private
router.get('/sessions', auth, async (req, res) => {
    // In a real app, this would fetch scheduled sessions
    // For prototype, return mock data
    try {
        const user = await User.findById(req.user.id);
        
        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }
        
        // Mock data for prototype
        const now = new Date();
        const oneDay = 24 * 60 * 60 * 1000;
        
        // Get connected users (mentors or mentees)
        let connectedUsers = [];
        if (user.userType === 'student') {
            connectedUsers = await User.find({ _id: { $in: user.mentors } })
                .select('firstName lastName profileImage');
        } else {
            connectedUsers = await User.find({ _id: { $in: user.mentees } })
                .select('firstName lastName profileImage');
        }
        
        // Generate mock sessions
        const sessions = connectedUsers.map((otherUser, index) => {
            return {
                id: `session-${index}`,
                title: `Career Discussion with ${otherUser.firstName}`,
                description: 'Review career goals and discuss next steps',
                date: new Date(now.getTime() + ((index + 1) * oneDay)),
                duration: 30, // minutes
                participant: {
                    id: otherUser._id,
                    name: `${otherUser.firstName} ${otherUser.lastName}`,
                    profileImage: otherUser.profileImage
                },
                status: 'upcoming',
                joinUrl: '#',
                createdAt: new Date(now.getTime() - (oneDay * 2))
            };
        });
        
        res.json({
            success: true,
            sessions
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).json({
            success: false,
            message: 'Server error'
        });
    }
});

module.exports = router;
