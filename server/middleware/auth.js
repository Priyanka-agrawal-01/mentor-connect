// Authentication Middleware
const jwt = require('jsonwebtoken');
const { getJwtSecret } = require('../utils/jwt');

module.exports = function(req, res, next) {
    // Get token from header
    const token = req.header('x-auth-token');
    
    // Check if no token
    if (!token) {
        return res.status(401).json({ 
            success: false,
            message: 'No token, authorization denied'
        });
    }
    
    // Verify token
    try {
        const decoded = jwt.verify(token, getJwtSecret());
        
        // Add user from payload
        req.user = decoded.user;
        next();
    } catch (err) {
        res.status(401).json({ 
            success: false,
            message: 'Token is not valid'
        });
    }
};
