// Slows down password guessing by limiting wrong logins.
// Counts are kept in memory, so they reset on a restart and suit a single server.
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

const WINDOW_MS = 15 * 60 * 1000;
const MAX_WRONG_PER_ACCOUNT = 10;
// Higher, because everyone on a campus network can share one address
const MAX_WRONG_PER_ADDRESS = 100;

// On Render every visitor comes through Cloudflare, which puts their address in this header and
// refuses requests that bring their own. Anywhere else it could be faked, so it is ignored.
function visitorAddress(req) {
    const forwarded = process.env.RENDER === 'true' && req.get('cf-connecting-ip');
    return ipKeyGenerator(forwarded || req.ip);
}

// Same clean-up as the User model, so "Me@x.com" and "me@x.com " count as one account
function accountName(req) {
    const email = req.body?.email;
    return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

function limitWrongLogins(limit, keyGenerator) {
    return rateLimit({
        windowMs: WINDOW_MS,
        limit,
        keyGenerator,
        standardHeaders: false,
        legacyHeaders: false,
        // Only a refused login (400) counts, not a successful one or a server error
        skipSuccessfulRequests: true,
        requestWasSuccessful: (req, res) => res.statusCode !== 400,
        handler: (req, res) => {
            const seconds = Math.max(1, Math.ceil((req.rateLimit.resetTime - Date.now()) / 1000));
            const minutes = Math.ceil(seconds / 60);
            res.set('Retry-After', String(seconds)).status(429).json({
                success: false,
                message: `Too many failed logins. Please try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`
            });
        }
    });
}

module.exports = [
    limitWrongLogins(MAX_WRONG_PER_ADDRESS, visitorAddress),
    limitWrongLogins(MAX_WRONG_PER_ACCOUNT, req => `${visitorAddress(req)} ${accountName(req)}`)
];
