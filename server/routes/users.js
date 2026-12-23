// User Routes
const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const auth = require('../middleware/auth');
const User = require('../models/User');
const { matchUserWithMentors, calculateMatchScore } = require('../utils/ai-helpers');
const { PUBLIC_PROFILE_FIELDS } = require('../utils/user-fields');

// Fields the profile edit form may change, with labels for error messages
const PROFILE_TEXT_FIELDS = {
    firstName: 'First name',
    lastName: 'Last name',
    title: 'Title',
    batch: 'Batch',
    branch: 'Branch',
    bio: 'Bio',
    linkedin: 'LinkedIn',
    github: 'GitHub'
};
const REQUIRED_TEXT_FIELDS = ['firstName', 'lastName', 'batch', 'branch'];
const URL_FIELDS = ['linkedin', 'github'];
const PROFILE_LIST_FIELDS = {
    skills: 'Skills',
    interests: 'Interests',
    careerGoals: 'Career goals'
};

/**
 * Load a user's profile with community names
 * @param {String} userId - ID of the user to load
 * @param {String} viewerId - ID of the logged-in user; only they see the email on their own profile
 * @returns {Object|null} - User document, or null if not found
 */
function getProfile(userId, viewerId) {
    const isOwnProfile = userId.toString() === viewerId;

    return User.findById(userId)
        .select(isOwnProfile ? `${PUBLIC_PROFILE_FIELDS} email` : PUBLIC_PROFILE_FIELDS)
        .populate('communities', 'name');
}

/**
 * Validate a profile edit request body
 * @param {Object} body - Request body from the profile edit form
 * @returns {Object} - { updates } with cleaned values, or { error } with a message
 */
function buildProfileUpdate(body) {
    const updates = {};

    for (const [field, label] of Object.entries(PROFILE_TEXT_FIELDS)) {
        if (body[field] === undefined) continue;

        if (typeof body[field] !== 'string') {
            return { error: `${label} must be text` };
        }

        let value = body[field].trim();
        if (!value && REQUIRED_TEXT_FIELDS.includes(field)) {
            return { error: `${label} is required` };
        }

        if (value && URL_FIELDS.includes(field)) {
            // The form suggests links like "linkedin.com/in/you", so add https:// when no scheme is given
            if (!/^[a-z][a-z0-9+.-]*:/i.test(value)) {
                value = `https://${value}`;
            }

            // Only allow web links, so a javascript: URL can't end up in a profile link
            if (!/^https?:\/\/\S+$/i.test(value)) {
                return { error: `${label} must be a web link, like linkedin.com/in/yourname` };
            }
        }

        updates[field] = value;
    }

    for (const [field, label] of Object.entries(PROFILE_LIST_FIELDS)) {
        if (body[field] === undefined) continue;

        if (!Array.isArray(body[field]) || !body[field].every(item => typeof item === 'string')) {
            return { error: `${label} must be a list of text` };
        }

        updates[field] = body[field].map(item => item.trim()).filter(Boolean);
    }

    if (body.availableForMentorship !== undefined) {
        if (typeof body.availableForMentorship !== 'boolean') {
            return { error: 'Mentorship availability must be true or false' };
        }
        updates.availableForMentorship = body.availableForMentorship;
    }

    return { updates };
}

// @route   GET api/users/profile
// @desc    Get current user's profile
// @access  Private
router.get('/profile', auth, async (req, res) => {
    try {
        const user = await User.findById(req.user.id)
            .select('-password')
            .populate('badges')
            .populate('goals')
            .populate({
                path: 'mentors',
                select: 'firstName lastName profileImage skills interests'
            })
            .populate({
                path: 'mentees',
                select: 'firstName lastName profileImage skills interests'
            });
        
        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }
        
        res.json({
            success: true,
            profile: user
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).json({
            success: false,
            message: 'Server error'
        });
    }
});

// @route   PUT api/users/profile
// @desc    Update user profile
// @access  Private
router.put('/profile', auth, async (req, res) => {
    try {
        const {
            firstName,
            lastName,
            skills,
            interests,
            careerGoals,
            bio,
            education,
            experience
        } = req.body;
        
        // Build profile object
        const profileFields = {};
        if (firstName) profileFields.firstName = firstName;
        if (lastName) profileFields.lastName = lastName;
        if (skills) profileFields.skills = skills;
        if (interests) profileFields.interests = interests;
        if (careerGoals) profileFields.careerGoals = careerGoals;
        if (bio) profileFields.bio = bio;
        if (education) profileFields.education = education;
        if (experience) profileFields.experience = experience;
        
        // Check if profile is complete
        const isComplete = 
            profileFields.firstName && 
            profileFields.lastName && 
            (profileFields.skills && profileFields.skills.length > 0) && 
            (profileFields.interests && profileFields.interests.length > 0) && 
            (profileFields.careerGoals && profileFields.careerGoals.length > 0) && 
            profileFields.bio;
            
        if (isComplete) {
            profileFields.isProfileComplete = true;
        }
        
        // Update user
        const updatedUser = await User.findByIdAndUpdate(
            req.user.id,
            { $set: profileFields },
            { new: true }
        ).select('-password');
        
        res.json({
            success: true,
            profile: updatedUser
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).json({
            success: false,
            message: 'Server error'
        });
    }
});

// @route   GET api/users/mentors
// @desc    Get recommended mentors for the current user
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
                message: 'Only students can view mentor recommendations'
            });
        }
        
        // Get all mentors
        const mentors = await User.find({ 
            userType: 'mentor',
            isProfileComplete: true,
            _id: { $nin: user.mentors } // Exclude existing mentors
        }).select('firstName lastName profileImage skills interests careerGoals bio');
        
        // Use AI to match mentors with the user
        const matchedMentors = await matchUserWithMentors(user, mentors);
        
        res.json({
            success: true,
            mentors: matchedMentors
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).json({
            success: false,
            message: 'Server error'
        });
    }
});

// @route   POST api/users/connect/:id
// @desc    Send connection request to a mentor
// @access  Private
router.post('/connect/:id', auth, async (req, res) => {
    try {
        const user = await User.findById(req.user.id);
        const mentor = await User.findById(req.params.id);
        
        if (!user || !mentor) {
            return res.status(404).json({
                success: false,
                message: 'User or mentor not found'
            });
        }
        
        if (mentor.userType !== 'mentor') {
            return res.status(400).json({
                success: false,
                message: 'Can only connect with mentors'
            });
        }
        
        // Check if already connected
        if (user.mentors.includes(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: 'Already connected with this mentor'
            });
        }
        
        // In a real app, this would send a connection request
        // For this prototype, we'll auto-accept
        user.mentors.push(req.params.id);
        await user.save();
        
        mentor.mentees.push(req.user.id);
        await mentor.save();
        
        res.json({
            success: true,
            message: 'Connected with mentor successfully'
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).json({
            success: false,
            message: 'Server error'
        });
    }
});

// @route   GET api/users/leaderboard
// @desc    Get user leaderboard
// @access  Private
router.get('/leaderboard', auth, async (req, res) => {
    try {
        // Get top users by engagement score
        const leaderboard = await User.find()
            .sort({ engagementScore: -1 })
            .limit(10)
            .select('firstName lastName profileImage userType engagementScore badges');
        
        res.json({
            success: true,
            leaderboard
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).json({
            success: false,
            message: 'Server error'
        });
    }
});

// @route   PUT api/users/password
// @desc    Update user password
// @access  Private
router.put('/password', auth, async (req, res) => {
    try {
        const { currentPassword, newPassword } = req.body;
        
        // Get user
        const user = await User.findById(req.user.id);
        
        // Verify current password
        const isMatch = await bcrypt.compare(currentPassword, user.password);
        if (!isMatch) {
            return res.status(400).json({
                success: false,
                message: 'Current password is incorrect'
            });
        }
        
        // Hash new password
        const salt = await bcrypt.genSalt(10);
        user.password = await bcrypt.hash(newPassword, salt);
        
        await user.save();
        
        res.json({
            success: true,
            message: 'Password updated successfully'
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).json({
            success: false,
            message: 'Server error'
        });
    }
});

// Routes with an :id parameter come last so they don't catch /profile, /mentors or /leaderboard

// @route   GET api/users/:id
// @desc    Get a user's public profile
// @access  Private
router.get('/:id', auth, async (req, res) => {
    try {
        if (!mongoose.isObjectIdOrHexString(req.params.id)) {
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }

        const user = await getProfile(req.params.id, req.user.id);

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

// @route   PUT api/users/:id
// @desc    Update your own profile from the profile edit form
// @access  Private
router.put('/:id', auth, async (req, res) => {
    try {
        if (req.params.id !== req.user.id) {
            return res.status(403).json({
                success: false,
                message: 'You can only edit your own profile'
            });
        }

        const { updates, error } = buildProfileUpdate(req.body);
        if (error) {
            return res.status(400).json({
                success: false,
                message: error
            });
        }

        const user = await User.findById(req.user.id);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }

        user.set(updates);

        // Recalculate from the saved values, so removing a field marks the profile incomplete again
        user.isProfileComplete = Boolean(
            user.firstName &&
            user.lastName &&
            user.skills.length > 0 &&
            user.interests.length > 0 &&
            user.careerGoals.length > 0 &&
            user.bio
        );

        await user.save();

        res.json({
            success: true,
            user: await getProfile(user._id, req.user.id)
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).json({
            success: false,
            message: 'Server error'
        });
    }
});

// @route   GET api/users/:id/match/:otherId
// @desc    Get the match score (0-1) between you and another user
// @access  Private
router.get('/:id/match/:otherId', auth, async (req, res) => {
    try {
        if (req.params.id !== req.user.id) {
            return res.status(403).json({
                success: false,
                message: 'You can only see your own match scores'
            });
        }

        if (!mongoose.isObjectIdOrHexString(req.params.otherId)) {
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }

        const [user, otherUser] = await Promise.all([
            User.findById(req.user.id).select('skills interests careerGoals'),
            User.findById(req.params.otherId).select('skills interests careerGoals')
        ]);

        if (!user || !otherUser) {
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }

        res.json({
            success: true,
            // Same scoring as mentor recommendations, which is 0-100
            matchScore: calculateMatchScore(user, otherUser) / 100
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
