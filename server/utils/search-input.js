// Turns what people type into a search into something safe to give MongoDB
const MAX_TEXT_LENGTH = 100;
const MAX_PAGE_SIZE = 50;
const MAX_PAGE = 1000;

// An address like ?batch[$ne]=x arrives as an object, which MongoDB would run as a command
function hasOnlyText(filters) {
    return Object.values(filters).every(value => value === undefined || typeof value === 'string');
}

// Matches the text exactly as typed, so characters like ( and * have no special meaning
function containsText(text) {
    const escaped = text.trim().slice(0, MAX_TEXT_LENGTH).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(escaped, 'i');
}

// "Sana Khan" becomes one pattern per word, so first and last names can each match a word
function containsEachWord(text) {
    return text.trim().slice(0, MAX_TEXT_LENGTH).split(/\s+/).map(containsText);
}

function wholeNumber(value, fallback, max) {
    const number = Number.parseInt(value, 10);
    return number >= 1 ? Math.min(number, max) : fallback;
}

function getPaging({ page, limit }) {
    const paging = {
        page: wholeNumber(page, 1, MAX_PAGE),
        limit: wholeNumber(limit, 20, MAX_PAGE_SIZE)
    };
    return { ...paging, skip: (paging.page - 1) * paging.limit };
}

module.exports = { hasOnlyText, containsText, containsEachWord, getPaging };
