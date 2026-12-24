// Search Routes
const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const User = require('../models/User');
const Community = require('../models/Community');
const { hasOnlyText, containsText, containsEachWord, getPaging } = require('../utils/search-input');

// Compares text without regard to capitals, so "cse" and "CSE" are the same branch
const IGNORE_CASE = { locale: 'en', strength: 2 };

// _id comes last so people with equal values keep their order from page to page
const USER_SORTS = {
    name: { firstName: 1, lastName: 1, _id: 1 },
    batch: { batch: -1, firstName: 1, lastName: 1, _id: 1 },
    recent: { lastSeen: -1, _id: 1 }
};

// @route   GET api/search/users
// @desc    Search other users by name, batch, branch, interest, type and availability
// @access  Private
router.get('/users', auth, async (req, res) => {
    try {
        const { name, batch, branch, interest, userType, available, sort } = req.query;
        if (!hasOnlyText({ name, batch, branch, interest, userType, available, sort })) {
            return res.status(400).json({
                success: false,
                message: 'Search filters must be plain text'
            });
        }
        const { page, limit, skip } = getPaging(req.query);
        
        // Everyone except the person searching, narrowed down by each filter
        const conditions = [{ _id: { $ne: req.user.id } }];
        
        if (userType) conditions.push({ userType });
        if (batch) conditions.push({ batch });
        if (branch) conditions.push({ branch });
        if (interest) conditions.push({ interests: interest });
        
        // Only mentors can be asked for mentorship, whatever a student's profile says
        if (available === 'true') conditions.push({ userType: 'mentor', availableForMentorship: true });
        
        if (name) {
            containsEachWord(name).forEach(word => {
                conditions.push({ $or: [{ firstName: word }, { lastName: word }] });
            });
        }
        
        const searchQuery = { $and: conditions };
        
        // Execute search
        const users = await User.find(searchQuery)
            .select('firstName lastName profileImage title batch branch userType interests skills bio availableForMentorship')
            .collation(IGNORE_CASE)
            .sort(Object.hasOwn(USER_SORTS, sort) ? USER_SORTS[sort] : USER_SORTS.name)
            .skip(skip)
            .limit(limit);
        
        // Get total count for pagination
        const total = await User.countDocuments(searchQuery).collation(IGNORE_CASE);
        
        res.json({
            success: true,
            users,
            pagination: {
                total,
                page,
                limit,
                pages: Math.ceil(total / limit)
            }
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).json({
            success: false,
            message: 'Server error'
        });
    }
});

// @route   GET api/search/communities
// @desc    Search communities by various criteria
// @access  Private
router.get('/communities', auth, async (req, res) => {
    try {
        const { name, type, category } = req.query;
        if (!hasOnlyText({ name, type, category })) {
            return res.status(400).json({
                success: false,
                message: 'Search filters must be plain text'
            });
        }
        const { page, limit, skip } = getPaging(req.query);
        
        // Build search criteria
        const searchQuery = {};
        
        if (type) {
            searchQuery.type = type;
        }
        
        if (category) {
            searchQuery.category = category;
        }
        
        if (name) {
            searchQuery.name = containsText(name);
        }
        
        // Execute search
        const communities = await Community.find(searchQuery)
            .select('name description type category coverImage members')
            .skip(skip)
            .limit(limit)
            .sort({ name: 1 })
            .populate({
                path: 'members',
                select: 'firstName lastName profileImage',
                options: { limit: 5 }
            });
        
        // Get total count for pagination
        const total = await Community.countDocuments(searchQuery);
        
        res.json({
            success: true,
            communities,
            pagination: {
                total,
                page,
                limit,
                pages: Math.ceil(total / limit)
            }
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).json({
            success: false,
            message: 'Server error'
        });
    }
});

// @route   GET api/search/batches
// @desc    Get all unique batch values
// @access  Private
router.get('/batches', auth, async (req, res) => {
    try {
        const batches = await User.distinct('batch').collation(IGNORE_CASE);
        
        res.json({
            success: true,
            batches: batches.filter(batch => batch) // Filter out null/empty values
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).json({
            success: false,
            message: 'Server error'
        });
    }
});

// @route   GET api/search/branches
// @desc    Get all unique branch values
// @access  Private
router.get('/branches', auth, async (req, res) => {
    try {
        const branches = await User.distinct('branch').collation(IGNORE_CASE);
        
        res.json({
            success: true,
            branches: branches.filter(branch => branch) // Filter out null/empty values
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).json({
            success: false,
            message: 'Server error'
        });
    }
});

// @route   GET api/search/interests
// @desc    Get all unique interest values
// @access  Private
router.get('/interests', auth, async (req, res) => {
    try {
        const interests = await User.distinct('interests').collation(IGNORE_CASE);
        
        res.json({
            success: true,
            interests: interests.filter(interest => interest) // Filter out null/empty values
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
