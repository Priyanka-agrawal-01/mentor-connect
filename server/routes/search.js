// Search Routes
const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const User = require('../models/User');
const Community = require('../models/Community');
const { hasOnlyText, containsText, getPaging } = require('../utils/search-input');

// @route   GET api/search/users
// @desc    Search users by various criteria
// @access  Private
router.get('/users', auth, async (req, res) => {
    try {
        const { name, batch, branch, interest, userType } = req.query;
        if (!hasOnlyText({ name, batch, branch, interest, userType })) {
            return res.status(400).json({
                success: false,
                message: 'Search filters must be plain text'
            });
        }
        const { page, limit, skip } = getPaging(req.query);
        
        // Build search criteria
        const searchQuery = {};
        
        if (userType) {
            searchQuery.userType = userType;
        }
        
        if (batch) {
            searchQuery.batch = batch;
        }
        
        if (branch) {
            searchQuery.branch = branch;
        }
        
        if (name) {
            const nameRegex = containsText(name);
            searchQuery.$or = [
                { firstName: nameRegex },
                { lastName: nameRegex }
            ];
        }
        
        if (interest) {
            searchQuery.interests = containsText(interest);
        }
        
        // Execute search
        const users = await User.find(searchQuery)
            .select('firstName lastName profileImage batch branch userType interests skills bio')
            .skip(skip)
            .limit(limit)
            .sort({ firstName: 1 });
        
        // Get total count for pagination
        const total = await User.countDocuments(searchQuery);
        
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
        const batches = await User.distinct('batch');
        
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
        const branches = await User.distinct('branch');
        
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
        // This is more complex since interests is an array
        const users = await User.find({}, { interests: 1 });
        const interestSet = new Set();
        
        users.forEach(user => {
            if (user.interests && user.interests.length) {
                user.interests.forEach(interest => {
                    if (interest) interestSet.add(interest);
                });
            }
        });
        
        const interests = Array.from(interestSet).sort();
        
        res.json({
            success: true,
            interests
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
