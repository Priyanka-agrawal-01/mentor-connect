// MentorConnect - Find People Page JavaScript
const PEOPLE_PER_PAGE = 6;
const PAGE_BUTTONS = 5;
const PLACEHOLDER_IMAGE = 'assets/profile-placeholder.svg';
const BRANCH_NAMES = {
    CSE: 'Computer Science',
    ECE: 'Electronics & Communication',
    AIML: 'AI & Machine Learning',
    IT: 'Information Technology',
    MECH: 'Mechanical Engineering',
    CIVIL: 'Civil Engineering'
};

const searchForm = document.getElementById('search-form');
const quickSearchInput = document.getElementById('quick-search');
const searchResults = document.getElementById('search-results');
const resultsCount = document.getElementById('results-count');
const pagination = document.getElementById('pagination');

// The filters behind the people on screen, which can differ from a form that is still being filled in
let appliedFilters = new URLSearchParams();
let currentPage = 1;
let latestSearch = 0;

document.addEventListener('DOMContentLoaded', async () => {
    document.getElementById('mobile-menu-button').addEventListener('click', () => {
        document.getElementById('mobile-menu').classList.toggle('hidden');
    });

    const user = await checkAuthStatus();
    if (!user) {
        goToLogin();
        return;
    }

    connectOnlineStatus(user);
    await loadFilterChoices();
    restoreSearch();
    addSearchListeners();
});

function goToLogin() {
    sessionStorage.removeItem('token');
    sessionStorage.removeItem('currentUser');
    window.location.href = 'login.html';
}

function addSearchListeners() {
    searchForm.addEventListener('submit', event => {
        event.preventDefault();
        applyFilters();

        // On a phone the results are below the filters, so bring them into view
        const heading = document.querySelector('h1');
        if (heading.getBoundingClientRect().top > searchForm.getBoundingClientRect().bottom) {
            heading.scrollIntoView({ behavior: 'smooth' });
        }
    });

    // The browser clears the fields just after this event
    searchForm.addEventListener('reset', () => setTimeout(applyFilters));

    document.getElementById('sort-by').addEventListener('change', () => applyFilters());

    let typingTimer;
    quickSearchInput.addEventListener('input', () => {
        clearTimeout(typingTimer);
        typingTimer = setTimeout(() => {
            searchForm.elements.name.value = quickSearchInput.value;
            applyFilters();
        }, 300);
    });

    document.getElementById('prev-page').addEventListener('click', () => loadPeople(currentPage - 1));
    document.getElementById('next-page').addEventListener('click', () => loadPeople(currentPage + 1));
}

// Offer the batches, branches and interests that people actually have
async function loadFilterChoices() {
    const choices = [
        { field: 'batch', list: 'batches', label: batch => `Batch of ${batch}` },
        { field: 'branch', list: 'branches', label: branch => BRANCH_NAMES[branch] ? `${BRANCH_NAMES[branch]} (${branch})` : branch },
        { field: 'interest', list: 'interests', label: interest => interest }
    ];

    await Promise.all(choices.map(async ({ field, list, label }) => {
        try {
            const response = await axios.get(`/api/search/${list}`);
            const values = response.data[list].sort((a, b) => a.localeCompare(b));
            if (field === 'batch') values.reverse();
            values.forEach(value => searchForm.elements[field].add(new Option(label(value), value)));
        } catch (error) {
            // Searching still works without this filter
            console.error(`Error loading ${list}:`, error);
        }
    }));
}

// Repeat the search in the page's address, so going back from a profile returns to the same people
function restoreSearch() {
    const saved = new URLSearchParams(window.location.search);

    ['name', 'batch', 'branch', 'interest', 'userType', 'sort'].forEach(field => {
        const control = searchForm.elements[field];
        if (saved.has(field)) control.value = saved.get(field);
        // A choice that no longer exists leaves the list blank
        if (control.selectedIndex === -1) control.selectedIndex = 0;
    });
    searchForm.elements.available.checked = saved.get('available') === 'true';

    applyFilters(Number.parseInt(saved.get('page'), 10) || 1);
}

function applyFilters(page = 1) {
    quickSearchInput.value = searchForm.elements.name.value;
    appliedFilters = new URLSearchParams();
    new FormData(searchForm).forEach((value, field) => {
        if (value.trim()) appliedFilters.set(field, value.trim());
    });
    loadPeople(page);
}

async function loadPeople(page) {
    const searchNumber = ++latestSearch;
    const params = new URLSearchParams(appliedFilters);
    params.set('page', page);
    window.history.replaceState(null, '', `?${params}`);
    params.set('limit', PEOPLE_PER_PAGE);

    try {
        const response = await axios.get('/api/search/users', { params });
        if (searchNumber !== latestSearch) return; // A newer search has started

        const { users, pagination: paging } = response.data;
        if (users.length === 0 && paging.total > 0) {
            // This page no longer exists, so show the last one that does
            loadPeople(paging.pages);
            return;
        }

        currentPage = paging.page;
        renderPeople(users, paging);
        requestOnlineStatus();
    } catch (error) {
        if (searchNumber !== latestSearch) return;
        if (error.response?.status === 401) {
            goToLogin();
            return;
        }
        console.error('Error loading people:', error);
        showResultsMessage('Could not load people. Please check your connection and try again.');
    }
}

function renderPeople(users, paging) {
    if (users.length === 0) {
        const isFiltered = [...appliedFilters.keys()].some(field => field !== 'sort');
        showResultsMessage(isFiltered
            ? 'No one matches your search. Try fewer filters.'
            : 'No one else has joined yet.');
        return;
    }

    const first = (paging.page - 1) * paging.limit + 1;
    const people = paging.total === 1 ? '1 person' : `${paging.total} people`;
    resultsCount.textContent = paging.pages === 1
        ? `Showing ${people}`
        : `Showing ${first}-${first + users.length - 1} of ${people}`;

    searchResults.replaceChildren(...users.map(createPersonCard));
    renderPagination(paging);
}

function showResultsMessage(text) {
    const message = document.createElement('p');
    message.className = 'col-span-full text-center py-10 text-leaf-600';
    message.textContent = text;
    searchResults.replaceChildren(message);
    resultsCount.textContent = '';
    pagination.classList.add('hidden');
}

// People write their own profiles, so everything is added as text and never as HTML
function createPersonCard(person) {
    const template = document.getElementById('person-card-template');
    const card = template.content.firstElementChild.cloneNode(true);
    const find = name => card.querySelector(`.person-${name}`);
    const isMentor = person.userType === 'mentor';
    const id = encodeURIComponent(person._id);

    card.dataset.userId = person._id;

    const image = find('image');
    image.addEventListener('error', () => { image.src = PLACEHOLDER_IMAGE; }, { once: true });
    image.src = person.profileImage || PLACEHOLDER_IMAGE;

    find('name').textContent = `${person.firstName} ${person.lastName}`;
    find('title').textContent = [isMentor ? 'Mentor' : 'Student', person.title].filter(Boolean).join(' · ');
    find('batch').textContent = person.batch;
    find('branch').textContent = person.branch;
    find('tile').dataset.branch = person.branch;
    find('available').classList.toggle('hidden', !(isMentor && person.availableForMentorship));

    find('skills').append(...(person.skills || []).slice(0, 4).map(skill => {
        const tag = document.createElement('span');
        tag.className = 'px-3 py-1 bg-leaf-100 text-leaf-900 rounded-full text-xs font-medium break-words max-w-full';
        tag.textContent = skill;
        return tag;
    }));

    // Mentorship is requested from the profile page, which asks for the message, goals and duration
    find('profile').href = `profile.html?id=${id}`;
    find('message').href = `chat.html?userId=${id}`;

    return card;
}

function renderPagination({ page, pages }) {
    pagination.classList.toggle('hidden', pages <= 1);

    [['prev-page', page <= 1], ['next-page', page >= pages]].forEach(([id, isDisabled]) => {
        const button = document.getElementById(id);
        button.disabled = isDisabled;
        button.classList.toggle('opacity-50', isDisabled);
    });

    // A few page numbers, with the current one in the middle where possible
    const firstButton = Math.max(1, Math.min(page - Math.floor(PAGE_BUTTONS / 2), pages - PAGE_BUTTONS + 1));
    const lastButton = Math.min(pages, firstButton + PAGE_BUTTONS - 1);
    const buttons = [];
    for (let number = firstButton; number <= lastButton; number++) {
        const button = document.createElement('button');
        button.className = `px-4 py-2 rounded-full ${number === page
            ? 'bg-leaf-900 text-white'
            : 'bg-white hover:bg-leaf-100'}`;
        button.textContent = number;
        if (number === page) button.setAttribute('aria-current', 'page');
        button.addEventListener('click', () => loadPeople(number));
        buttons.push(button);
    }
    document.getElementById('pagination-numbers').replaceChildren(...buttons);
}

// The green dot comes from the live connection, which knows who has the site open right now
function connectOnlineStatus(user) {
    window.socketClient.connect(user.id);
    window.socketClient.on('connect', requestOnlineStatus);
    window.socketClient.on('user-status-change', data => setOnline(data.userId, data.status === 'online'));
    window.socketClient.on('online-users-status', statuses => {
        Object.entries(statuses).forEach(([userId, status]) => setOnline(userId, status === 'online'));
    });
}

function requestOnlineStatus() {
    const userIds = [...searchResults.querySelectorAll('[data-user-id]')].map(card => card.dataset.userId);
    if (userIds.length > 0) {
        window.socketClient.getUserStatuses(userIds);
    }
}

function setOnline(userId, isOnline) {
    const card = searchResults.querySelector(`[data-user-id="${CSS.escape(userId)}"]`);
    if (card) {
        card.querySelector('.person-online').classList.toggle('hidden', !isOnline);
    }
}
