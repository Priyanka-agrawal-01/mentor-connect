// JWT secret lookup
// There is deliberately no fallback secret: a known default would let anyone forge tokens.

/**
 * Get the secret used to sign and verify JWTs
 * @returns {String} - Value of the JWT_SECRET environment variable
 */
function getJwtSecret() {
    const secret = process.env.JWT_SECRET;

    if (!secret) {
        throw new Error('JWT_SECRET environment variable is not set');
    }

    return secret;
}

module.exports = {
    getJwtSecret
};
