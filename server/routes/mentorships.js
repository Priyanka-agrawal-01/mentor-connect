// Mentorship Routes
const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const auth = require('../middleware/auth');
const User = require('../models/User');
const Goal = require('../models/Goal');
const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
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
 * Connect a student with a mentor
 * In a real app, this would wait for the mentor to accept; for the prototype it is accepted straight away
 */
async function connectStudentWithMentor(student, mentor) {
    student.mentors.push(mentor._id);
    await student.save();

    mentor.mentees.push(student._id);
    await mentor.save();
}

/**
 * Send a student's mentorship request note to the mentor as a chat message
 * @param {Object} student - Student user document
 * @param {Object} mentor - Mentor user document
 * @param {String} content - Message text
 */
async function sendMentorshipNote(student, mentor, content) {
    // Reuse their one-on-one conversation if they already have one
    let conversation = await Conversation.findOne({
        isGroupChat: false,
        participants: { $all: [student._id, mentor._id] }
    });

    if (!conversation) {
        conversation = new Conversation({
            participants: [student._id, mentor._id]
        });
        await conversation.save();

        await User.updateMany(
            { _id: { $in: conversation.participants } },
            { $push: { conversations: conversation._id } }
        );
    }

    const note = new Message({
        conversation: conversation._id,
        sender: student._id,
        content
    });
    await note.save();

    conversation.lastMessage = note._id;
    const mentorKey = mentor._id.toString();
    conversation.unreadCounts.set(mentorKey, (conversation.unreadCounts.get(mentorKey) || 0) + 1);
    await conversation.save();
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

// @route   POST api/mentorships/request/:id
// @desc    Request mentorship from a mentor
// @access  Private
router.post('/request/:id', auth, async (req, res) => {
    try {
        const pair = await loadMentorshipPair(req.user.id, req.params.id);

        if (!pair.student) {
            return res.status(pair.status).json({
                success: false,
                message: pair.message
            });
        }

        await connectStudentWithMentor(pair.student, pair.mentor);

        res.json({
            success: true,
            message: 'Mentorship connection established'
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
// @desc    Request mentorship from a mentor's profile page; the student's note is sent to the mentor in chat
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

        await sendMentorshipNote(pair.student, pair.mentor, [
            'Mentorship request',
            message.trim(),
            `My goals: ${goals.trim()}`,
            `Expected duration: ${duration}`
        ].join('\n\n'));

        await connectStudentWithMentor(pair.student, pair.mentor);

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
