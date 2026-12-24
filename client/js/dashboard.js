

document.addEventListener('DOMContentLoaded', initializeDashboard);

// The logged-in user's mentors or mentees, and the IDs of everyone online
let connections = [];
const onlineUserIds = new Set();

function initializeDashboard() {
    const currentUser = JSON.parse(sessionStorage.getItem('currentUser') || '{}');
    if (!currentUser.id || !sessionStorage.getItem('token')) {
        window.location.href = 'login.html';
        return;
    }

    window.socketClient.connect(currentUser.id);
    
    // Runs on the first connection and every reconnection, to pick up anything missed while offline
    window.socketClient.on('connect', () => {
        loadMentorshipRequests(currentUser);
        requestOnlineStatuses();
    });
    
    window.socketClient.on('connection-request', () => {
        loadMentorshipRequests(currentUser);
        showNotification('You have a new mentorship request', 'info');
    });
    
    window.socketClient.on('online-users-status', (statuses) => {
        Object.entries(statuses).forEach(([userId, status]) => setOnline(userId, status === 'online'));
    });
    
    window.socketClient.on('user-status-change', (data) => {
        setOnline(data.userId, data.status === 'online');
    });
    
    window.addEventListener('beforeunload', function() {
        window.socketClient.disconnect();
    });

    initializeTabs();
    
    initializeUserData(currentUser);
    
    loadProfileCompletion(currentUser);
    
    initializeProfileDropdown();
    
    initializeMobileMenu();
    
    loadPersonalizedContent(currentUser);
    
    loadMentorshipRequests(currentUser);
    
    setupLogoutFunctionality();
    
    initializeAiMatchFeature(currentUser);
    
    // Initialize mentor exam button
    const mentorExamBtn = document.querySelector('a[href="mentor-exam.html"]');
    if (mentorExamBtn) {
        mentorExamBtn.addEventListener('click', function(e) {
            e.preventDefault();
            
            // Check if user is already a mentor
            if (currentUser.isMentor) {
                showNotification('You are already a certified mentor!', 'info');
                return;
            }
            
            // Check if user has completed profile
            if (!currentUser.profileComplete) {
                showNotification('Please complete your profile before taking the mentor exam', 'warning');
                window.location.href = 'profile.html';
                return;
            }
            
            // Navigate to exam
            window.location.href = 'mentor-exam.html';
        });
    }

    // Initialize navigation tabs
    const tabs = document.querySelectorAll('.tab-content');
    tabs.forEach(tab => {
        tab.addEventListener('click', function() {
            // Remove active class from all tabs
            document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
            // Add active class to clicked tab
            this.classList.add('active');
        });
    });
}

function initializeAiMatchFeature(currentUser) {
    const aiMatchButton = document.getElementById('find-ai-match-btn');
    const aiMatchModal = document.getElementById('ai-match-modal');
    const aiMatchClose = document.getElementById('ai-match-close');
    const aiMatchSubmit = document.getElementById('ai-match-submit');
    const aiMatchReset = document.getElementById('ai-match-reset');
    const aiMatchForm = document.getElementById('ai-match-form');
    
    if (aiMatchButton) {
        // Mentors are never matched with mentors
        aiMatchButton.classList.toggle('hidden', currentUser.userType === 'mentor');
        aiMatchButton.addEventListener('click', function() {
            aiMatchModal.classList.remove('hidden');
            preloadUserPreferences();
        });
    }
    
    if (aiMatchClose) {
        aiMatchClose.addEventListener('click', function() {
            aiMatchModal.classList.add('hidden');
        });
    }
    
    aiMatchModal.addEventListener('click', function(e) {
        if (e.target === aiMatchModal || e.target.classList.contains('fixed')) {
            aiMatchModal.classList.add('hidden');
        }
    });
    
    if (aiMatchReset) {
        aiMatchReset.addEventListener('click', function() {
            aiMatchForm.reset();
            
            document.getElementById('ai-branches').selectedIndex = -1;
        });
    }
    
    if (aiMatchSubmit) {
        aiMatchSubmit.addEventListener('click', async function() {
            const originalText = aiMatchSubmit.innerHTML;
            aiMatchSubmit.innerHTML = '<i class="fas fa-spinner fa-spin mr-2"></i> Processing...';
            aiMatchSubmit.disabled = true;
            
            const branches = Array.from(document.getElementById('ai-branches').selectedOptions).map(option => option.value);
            
            try {
                const matchCount = await generateAiMatches({ branches });
                
                // Close modal and show the result
                aiMatchModal.classList.add('hidden');
                if (matchCount > 0) {
                    showNotification(`Found ${matchCount} mentor${matchCount === 1 ? '' : 's'} for you, best matches first.`, 'success');
                } else {
                    showNotification('No mentors match your preferences yet.', 'info');
                }
                
                // Switch to mentors tab
                document.getElementById('mentors-tab').click();
                
                // Scroll to recommendations
                setTimeout(() => {
                    document.getElementById('mentors-content').scrollIntoView({ behavior: 'smooth' });
                }, 300);
            } catch (error) {
                console.error('Error generating matches:', error);
                showNotification(error.message || 'Error generating matches. Please try again.', 'error');
            } finally {
                aiMatchSubmit.innerHTML = originalText;
                aiMatchSubmit.disabled = false;
            }
        });
    }
}

function preloadUserPreferences() {
    const currentUser = JSON.parse(sessionStorage.getItem('currentUser') || '{}');
    
    if (currentUser.branches && currentUser.branches.length > 0) {
        const branchSelect = document.getElementById('ai-branches');
        
        Array.from(branchSelect.options).forEach(option => {
            if (currentUser.branches.includes(option.value)) {
                option.selected = true;
            }
        });
    }
}

// Call the server as the logged-in user. Returns the response data; throws an error with a message for the user if it fails.
async function callApi(path, { method = 'GET', body, errorMessage = 'Something went wrong. Please try again.' } = {}) {
    const response = await fetch(path, {
        method,
        headers: {
            'Content-Type': 'application/json',
            'x-auth-token': sessionStorage.getItem('token') || ''
        },
        body: body && JSON.stringify(body)
    }).catch(() => {
        throw new Error('Could not reach the server. Please try again.');
    });
    const data = await response.json().catch(() => ({}));
    
    if (response.status === 401) {
        // The login has expired
        logout();
    }
    if (!response.ok || !data.success) {
        throw new Error(data.message || errorMessage);
    }
    return data;
}

// Load the server's mentor recommendations and show them as cards.
// Returns how many mentors were shown; throws an error with a message for the user if it fails.
async function generateAiMatches(preferences) {
    const mentorContainer = document.querySelector('#mentors-content .grid');
    
    if (!mentorContainer) {
        throw new Error('Could not find where to show your matches');
    }
    
    // The server returns mentors sorted by match score, highest first
    const data = await callApi('/api/mentorships/recommended', {
        errorMessage: 'Error generating matches. Please try again.'
    });
    
    // Keep only mentors from the chosen branches, if any were chosen
    let mentors = data.recommendations;
    if (preferences.branches && preferences.branches.length > 0) {
        mentors = mentors.filter(mentor => preferences.branches.includes(mentor.branch));
    }
    
    if (data.recommendations.length === 0) {
        mentorContainer.innerHTML = '<p class="col-span-full text-center py-8 text-leaf-600">No new mentors to recommend yet. Mentors appear here once they have completed their profiles.</p>';
    } else if (mentors.length === 0) {
        mentorContainer.innerHTML = '<p class="col-span-full text-center py-8 text-leaf-600">No mentors match your preferences. Try choosing more branches.</p>';
    } else {
        mentorContainer.replaceChildren(...mentors.map(createMentorCard));
    }
    
    return mentors.length;
}

// The branches that have their own tile colour in styles.css
const BRANCHES_WITH_COLOURS = ['CSE', 'ECE', 'AIML', 'IT', 'MECH', 'CIVIL'];

// Build a yearbook tile: the person's batch year on the colour of their branch
function batchTile(person, { small = false } = {}) {
    // escapeHtml doesn't escape quotes, so only known branches may go inside the attribute
    const colour = BRANCHES_WITH_COLOURS.includes(person.branch) ? person.branch : '';
    
    return `
        <div class="batch-tile flex-shrink-0 break-words ${small ? 'rounded-xl px-3 py-2 mr-4 text-center' : 'px-5 pt-5 pb-3'}" data-branch="${colour}">
            <p class="font-display font-semibold leading-none ${small ? 'text-xl' : 'text-5xl'}">${escapeHtml(person.batch)}</p>
            <p class="font-medium ${small ? 'text-xs mt-1' : 'mt-2'}">${escapeHtml(person.branch)}</p>
        </div>
    `;
}

// Build a card for a recommended mentor. Profile text is escaped because users write it themselves.
function createMentorCard(mentor) {
    const mentorName = `${mentor.firstName} ${mentor.lastName}`;
    const matchScore = Number(mentor.matchScore) || 0;
    
    const mentorCard = document.createElement('div');
    mentorCard.className = 'bg-white rounded-2xl overflow-hidden flex flex-col';
    mentorCard.setAttribute('data-user-id', mentor._id);
    
    mentorCard.innerHTML = `
        ${batchTile(mentor)}
        <div class="p-5 flex flex-col flex-1 break-words">
            <h3 class="font-semibold text-lg">${escapeHtml(mentorName)}</h3>
            ${mentor.title ? `<p class="text-leaf-600">${escapeHtml(mentor.title)}</p>` : ''}
            <p class="text-leaf-600 text-sm mt-2 mb-4">${escapeHtml(mentor.bio || 'This mentor has not added a bio yet.')}</p>
            <div class="flex flex-wrap gap-2 mb-5">
                ${(mentor.skills || []).slice(0, 4).map(skill => 
                    `<span class="bg-leaf-100 text-leaf-900 px-3 py-1 rounded-full text-xs font-medium">${escapeHtml(skill)}</span>`
                ).join('') || '<span class="text-leaf-600 text-xs">No skills listed yet</span>'}
                ${(mentor.interests || []).slice(0, 3).map(interest => 
                    `<span class="border border-leaf-200 text-leaf-900 px-3 py-1 rounded-full text-xs">${escapeHtml(interest)}</span>`
                ).join('')}
            </div>
            <div class="mt-auto">
                <p class="match-score font-medium mb-1">${matchScore}% match</p>
                <div class="bg-leaf-100 rounded-full h-2 overflow-hidden mb-5">
                    <div class="bg-sun-500 h-2 rounded-full" style="width: ${matchScore}%"></div>
                </div>
                <div class="flex flex-wrap gap-2">
                    <button class="view-mentor px-4 py-2 bg-leaf-900 text-white rounded-full hover:bg-leaf-800">View Profile</button>
                    <button class="message-mentor px-4 py-2 border border-leaf-900 text-leaf-900 rounded-full hover:bg-leaf-50">Message</button>
                </div>
            </div>
        </div>
    `;
    
    mentorCard.querySelector('.message-mentor').addEventListener('click', function() {
        sessionStorage.setItem('activeChatMentorId', mentor._id);
        sessionStorage.setItem('activeChatMentorName', mentorName);
        window.location.href = 'chat.html';
    });
    
    // Mentorship is requested from the profile page, which asks for the message, goals and duration
    mentorCard.querySelector('.view-mentor').addEventListener('click', function() {
        window.location.href = `profile.html?id=${encodeURIComponent(mentor._id)}`;
    });
    
    return mentorCard;
}

function escapeHtml(value) {
    const element = document.createElement('div');
    element.textContent = value;
    return element.innerHTML;
}


function setupLogoutFunctionality() {
    const logoutBtn = document.getElementById('logout-button');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', function(e) {
            e.preventDefault();
            logout();
        });
    }
    
    const mobileLogoutBtn = document.getElementById('mobile-logout-button');
    if (mobileLogoutBtn) {
        mobileLogoutBtn.addEventListener('click', function(e) {
            e.preventDefault();
            logout();
        });
    }
}


function logout() {
    if (window.socketClient && window.socketClient.connected) {
        window.socketClient.disconnect();
    }
    
    
    sessionStorage.clear();
    localStorage.clear();
    
    
    window.location.href = 'login.html';
}


function initializeTabs() {
    const tabButtons = [
        document.getElementById('mentors-tab'),
        document.getElementById('upcoming-tab'),
        document.getElementById('badges-tab'),
        document.getElementById('goals-tab')
    ];
    
    const tabContents = [
        document.getElementById('mentors-content'),
        document.getElementById('upcoming-content'),
        document.getElementById('badges-content'),
        document.getElementById('goals-content')
    ];
    
    if (!tabButtons[0] || !tabContents[0]) return;
    
    
    tabButtons.forEach((button, index) => {
        if (!button) return;
        
        button.addEventListener('click', () => {
            
            tabButtons.forEach(btn => {
                if (!btn) return;
                btn.classList.remove('border-leaf-900', 'text-leaf-900');
                btn.classList.add('border-transparent', 'text-leaf-600');
            });
            
            button.classList.remove('border-transparent', 'text-leaf-600');
            button.classList.add('border-leaf-900', 'text-leaf-900');
            
            
            tabContents.forEach((content, i) => {
                if (!content) return;
                if (i === index) {
                    content.classList.remove('hidden');
                } else {
                    content.classList.add('hidden');
                }
            });
        });
    });
}


function initializeUserData(user) {
    const userGreeting = document.querySelector('.user-greeting');
    const userName = document.querySelector('.user-name');
    const userEmail = document.querySelector('.user-email');
    const profileImages = document.querySelectorAll('img[src="assets/profile-placeholder.svg"]');
    
    
    if (userGreeting) {
        userGreeting.textContent = `Hello, ${user.firstName}!`;
    }
    
    if (userName) {
        userName.textContent = `${user.firstName} ${user.lastName}`;
    }
    
    if (userEmail) {
        userEmail.textContent = user.email;
    }
    
    
    if (profileImages.length > 0 && user.profileImage) {
        profileImages.forEach(img => {
            img.src = user.profileImage;
        });
    }
}


// Show how much of the profile is filled in, and what is still missing.
// Uses the same parts as isProfileComplete on the server, so 100% means the server counts it as complete too.
async function loadProfileCompletion(currentUser) {
    let user = currentUser;
    try {
        // The saved user can be out of date if the profile was edited in another tab
        ({ user } = await callApi(`/api/users/${currentUser.id}`));
    } catch (error) {
        console.error('Error loading profile completion:', error);
    }
    
    const isFilled = list => Boolean(list && list.length > 0);
    const parts = {
        name: Boolean(user.firstName && user.lastName),
        bio: Boolean(user.bio),
        skills: isFilled(user.skills),
        interests: isFilled(user.interests),
        'career goals': isFilled(user.careerGoals)
    };
    const missing = Object.keys(parts).filter(part => !parts[part]);
    const total = Object.keys(parts).length;
    const percent = Math.round((total - missing.length) / total * 100);
    
    const bar = document.getElementById('completion-bar');
    bar.style.width = `${percent}%`;
    bar.parentElement.setAttribute('aria-valuenow', percent);
    document.getElementById('completion-label').textContent = `Profile completion: ${percent}%`;
    document.getElementById('completion-hint').textContent = missing.length > 0
        ? `Still to add: ${missing.join(', ')}.`
        : 'Your profile is complete.';
}


function initializeProfileDropdown() {
    const userMenuButton = document.getElementById('user-menu-button');
    const profileDropdown = document.getElementById('profile-dropdown');
    
    if (userMenuButton && profileDropdown) {
        userMenuButton.addEventListener('click', function() {
            profileDropdown.classList.toggle('hidden');
            
            const activeUsersSection = document.getElementById('active-users-section');
            if (activeUsersSection && !activeUsersSection.classList.contains('hidden')) {
                activeUsersSection.classList.add('hidden');
            }
        });
        
        
        document.addEventListener('click', function(event) {
            if (!userMenuButton.contains(event.target) && !profileDropdown.contains(event.target)) {
                profileDropdown.classList.add('hidden');
            }
        });
    }
    
    
    initializeActiveUsersToggle();
}


function initializeActiveUsersToggle() {
    const activeUsersToggle = document.getElementById('active-users-toggle');
    const activeUsersSection = document.getElementById('active-users-section');
    
    if (activeUsersToggle && activeUsersSection) {
        activeUsersToggle.addEventListener('click', function() {
            activeUsersSection.classList.toggle('hidden');
            
            const profileDropdown = document.getElementById('profile-dropdown');
            if (profileDropdown && !profileDropdown.classList.contains('hidden')) {
                profileDropdown.classList.add('hidden');
            }
        });
        
        
        document.addEventListener('click', function(event) {
            if (!activeUsersToggle.contains(event.target) && !activeUsersSection.contains(event.target)) {
                activeUsersSection.classList.add('hidden');
            }
        });
    }
}


function initializeMobileMenu() {
    const mobileMenuButton = document.getElementById('mobile-menu-button');
    const mobileMenu = document.getElementById('mobile-menu');
    
    if (!mobileMenuButton || !mobileMenu) return;
    
    mobileMenuButton.addEventListener('click', function() {
        mobileMenu.classList.toggle('hidden');
    });
}


// Set the people shown in the Active Users menu: a student's mentors, or a mentor's mentees
function setConnections(people) {
    connections = people;
    renderActiveUsers();
    requestOnlineStatuses();
}


// Ask the server which connections are online; the answer arrives as an 'online-users-status' event
function requestOnlineStatuses() {
    if (connections.length > 0) {
        window.socketClient.getUserStatuses(connections.map(person => person._id));
    }
}


function setOnline(userId, isOnline) {
    if (isOnline) {
        onlineUserIds.add(userId);
    } else {
        onlineUserIds.delete(userId);
    }
    renderActiveUsers();
}


// List the connections who are online. Names are escaped because users write them themselves.
function renderActiveUsers() {
    const onlineConnections = connections.filter(person => onlineUserIds.has(person._id));
    const badge = document.getElementById('active-users-badge');
    
    document.getElementById('active-users-count').textContent = onlineConnections.length;
    badge.textContent = onlineConnections.length;
    badge.classList.toggle('hidden', onlineConnections.length === 0);
    
    document.getElementById('active-users-list').innerHTML = onlineConnections.map(person => `
        <div class="flex items-center">
            <div class="relative flex-shrink-0">
                <img src="assets/profile-placeholder.svg" alt="" class="w-10 h-10 rounded-full">
                <span class="absolute bottom-0 right-0 w-3 h-3 bg-green-500 rounded-full border-2 border-white"></span>
            </div>
            <div class="ml-3 min-w-0 break-words">
                <p class="text-sm font-medium">${escapeHtml(`${person.firstName} ${person.lastName}`)}</p>
                <p class="text-xs text-leaf-600">${person.userType === 'mentor' ? 'Mentor' : 'Student'}</p>
            </div>
            <a href="chat.html?userId=${encodeURIComponent(person._id)}" aria-label="Message" class="ml-auto pl-2 text-leaf-900 hover:text-leaf-800">
                <i class="fas fa-comment-dots"></i>
            </a>
        </div>
    `).join('') || '<p class="text-leaf-600 text-sm">None of your connections are online</p>';
}


// Show a mentor the students waiting for their answer
async function loadMentorshipRequests(currentUser) {
    if (currentUser.userType !== 'mentor') return;
    
    try {
        const { requests } = await callApi('/api/mentorships/requests');
        document.getElementById('mentorship-requests-list').replaceChildren(
            ...requests.map(request => createRequestCard(request, currentUser))
        );
        document.getElementById('mentorship-requests').classList.toggle('hidden', requests.length === 0);
    } catch (error) {
        console.error('Error loading mentorship requests:', error);
        showNotification(`Could not load your mentorship requests. ${error.message}`, 'error');
    }
}


// Build a card with a student's request and the buttons to answer it.
// The student's text is escaped because they write it themselves.
function createRequestCard(request, currentUser) {
    const student = request.student;
    const studentName = `${student.firstName} ${student.lastName}`;
    
    const card = document.createElement('div');
    card.className = 'bg-white rounded-2xl p-6';
    card.setAttribute('data-request-id', request._id);
    
    card.innerHTML = `
        <div class="flex items-center mb-4">
            ${batchTile(student, { small: true })}
            <div class="min-w-0 break-words">
                <h3 class="font-semibold text-lg">${escapeHtml(studentName)}</h3>
                ${student.title ? `<p class="text-leaf-600 text-sm">${escapeHtml(student.title)}</p>` : ''}
            </div>
            <span class="ml-auto pl-4 text-leaf-600 text-sm">${new Date(request.createdAt).toLocaleDateString()}</span>
        </div>
        <p class="text-leaf-950 mb-3 whitespace-pre-line break-words">${escapeHtml(request.message)}</p>
        <p class="text-leaf-600 text-sm mb-1 whitespace-pre-line break-words"><span class="font-medium">Goals:</span> ${escapeHtml(request.goals)}</p>
        <p class="text-leaf-600 text-sm mb-4"><span class="font-medium">Expected duration:</span> ${escapeHtml(request.duration)}</p>
        <div class="flex flex-wrap gap-2">
            <button class="accept-request px-4 py-2 bg-leaf-900 text-white rounded-full hover:bg-leaf-800 disabled:opacity-50">Accept</button>
            <button class="decline-request px-4 py-2 bg-leaf-100 text-leaf-950 rounded-full hover:bg-leaf-200 disabled:opacity-50">Decline</button>
            <a href="chat.html?userId=${encodeURIComponent(student._id)}" class="px-4 py-2 border border-leaf-900 text-leaf-900 rounded-full hover:bg-leaf-50">Message</a>
            <a href="profile.html?id=${encodeURIComponent(student._id)}" class="px-4 py-2 text-leaf-900 hover:underline">View Profile</a>
        </div>
    `;
    
    const buttons = card.querySelectorAll('button');
    const answer = async (status, successMessage) => {
        buttons.forEach(button => { button.disabled = true; });
        
        try {
            await callApi(`/api/mentorships/requests/${request._id}`, { method: 'PUT', body: { status } });
            showNotification(successMessage, 'success');
        } catch (error) {
            showNotification(error.message, 'error');
            buttons.forEach(button => { button.disabled = false; });
        }
        
        // Reload even after an error, since the request may have been answered in another tab
        loadMentorshipRequests(currentUser);
        loadMentees();
    };
    
    card.querySelector('.accept-request').addEventListener('click', () => {
        answer('accepted', `You are now mentoring ${studentName}`);
    });
    card.querySelector('.decline-request').addEventListener('click', () => {
        answer('declined', `You declined ${studentName}'s request`);
    });
    
    return card;
}


function loadPersonalizedContent(user) {
    
    if (user.userType === 'mentor') {
        fetchMenteeRecommendations(user);
        updateMentorDashboard(user);
    } else {
        fetchMentorRecommendations(user);
        loadMentors();
    }
    
    fetchUserBadges(user);
    fetchUserGoals(user);
    fetchRelevantCommunities(user);
}


function updateMentorDashboard(user) {
    
    const welcomeSection = document.querySelector('.mb-8.bg-white.rounded-lg.shadow.p-6');
    if (welcomeSection) {
        const welcomeTitle = welcomeSection.querySelector('h1');
        const welcomeDescription = welcomeSection.querySelector('p');
        
        if (welcomeTitle) {
            welcomeTitle.textContent = `Welcome back, ${user.firstName}!`;
        }
        
        if (welcomeDescription) {
            welcomeDescription.textContent = 'Your mentee dashboard is ready';
        }
    }
    
    
    const tabTitles = document.querySelectorAll('button[id$="-tab"]');
    if (tabTitles.length >= 4) {
        tabTitles[0].textContent = 'Your Mentees';
        tabTitles[1].textContent = 'Scheduled Sessions';
        
    }
}

// Load a student's mentors, to show which of them are online
async function loadMentors() {
    try {
        const { mentors } = await callApi('/api/mentorships/mentors');
        setConnections(mentors);
    } catch (error) {
        console.error('Error loading mentors:', error);
    }
}


function fetchMenteeRecommendations(user) {
    console.log('Fetching mentee recommendations for', user.firstName);
    
    
    if (user.userType === 'mentor') {
        const mentorsContent = document.getElementById('mentors-content');
        if (mentorsContent) {
            const header = mentorsContent.querySelector('h2');
            const description = mentorsContent.querySelector('p');
            
            if (header) {
                header.textContent = 'Your Current Mentees';
            }
            
            if (description) {
                description.textContent = 'Students you are currently mentoring';
            }
            
            
            loadMentees();
        }
    }
}


async function loadMentees() {
    const menteeContainer = document.querySelector('#mentors-content .grid');
    
    try {
        const { mentees } = await callApi('/api/mentorships/mentees');
        setConnections(mentees);
        
        if (mentees.length === 0) {
            menteeContainer.innerHTML = '<p class="col-span-full text-center py-8 text-leaf-600">No mentees yet. Students appear here once you accept their request.</p>';
        } else {
            menteeContainer.replaceChildren(...mentees.map(createMenteeCard));
        }
    } catch (error) {
        console.error('Error loading mentees:', error);
        menteeContainer.innerHTML = `<p class="col-span-full text-center py-8 text-leaf-600">Could not load your mentees. ${escapeHtml(error.message)}</p>`;
    }
}


// Build a card for one of a mentor's students. Profile text is escaped because users write it themselves.
function createMenteeCard(mentee) {
    const card = document.createElement('div');
    card.className = 'bg-white rounded-2xl overflow-hidden flex flex-col';
    card.setAttribute('data-user-id', mentee._id);
    
    card.innerHTML = `
        ${batchTile(mentee)}
        <div class="p-5 flex flex-col flex-1 break-words">
            <h3 class="font-semibold text-lg">${escapeHtml(`${mentee.firstName} ${mentee.lastName}`)}</h3>
            ${mentee.title ? `<p class="text-leaf-600">${escapeHtml(mentee.title)}</p>` : ''}
            <p class="text-leaf-600 text-sm mt-2 mb-5">${escapeHtml(mentee.bio || 'This student has not added a bio yet.')}</p>
            <div class="mt-auto flex flex-wrap gap-2">
                <a href="profile.html?id=${encodeURIComponent(mentee._id)}" class="px-4 py-2 bg-leaf-900 text-white rounded-full hover:bg-leaf-800">View Profile</a>
                <a href="chat.html?userId=${encodeURIComponent(mentee._id)}" class="px-4 py-2 border border-leaf-900 text-leaf-900 rounded-full hover:bg-leaf-50">Message</a>
            </div>
        </div>
    `;
    
    return card;
}


// Show a student their recommended mentors, best matches first
async function fetchMentorRecommendations(user) {
    const hasMatchDetails = [user.skills, user.interests, user.careerGoals].some(list => list && list.length > 0);
    if (!hasMatchDetails) {
        document.querySelector('#mentors-content p').textContent =
            'Add your skills, interests and career goals to your profile to see how well each mentor matches you';
    }
    
    try {
        await generateAiMatches({});
    } catch (error) {
        console.error('Error loading recommended mentors:', error);
        document.querySelector('#mentors-content .grid').innerHTML =
            `<p class="col-span-full text-center py-8 text-leaf-600">Could not load your recommended mentors. ${escapeHtml(error.message)}</p>`;
    }
}


function fetchUserBadges(user) {
    
    console.log('Fetching badges for', user.firstName);
    
    
    const badgesContent = document.getElementById('badges-content');
    if (badgesContent) {
        const badgeElements = badgesContent.querySelectorAll('.grid > div');
        
        
        if (user.userType === 'mentor') {
            
            if (badgeElements.length >= 5) {
                const badgeTitles = ['Mentor Star', 'Dedicated Guide', 'Knowledge Sharer', 'Session Expert', 'Community Leader'];
                const badgeDescriptions = ['Highly rated mentor', 'Consistent availability', 'Shared valuable resources', 'Conducted 10+ sessions', 'Active in communities'];
                
                badgeElements.forEach((badge, index) => {
                    const title = badge.querySelector('h3');
                    const description = badge.querySelector('p');
                    
                    if (title && index < badgeTitles.length) {
                        title.textContent = badgeTitles[index];
                    }
                    
                    if (description && index < badgeDescriptions.length) {
                        description.textContent = badgeDescriptions[index];
                    }
                    
                    
                    if (index < 3 && user.rating >= 4.0) {
                        badge.classList.remove('opacity-50');
                        const iconContainer = badge.querySelector('.bg-leaf-100');
                        if (iconContainer) {
                            iconContainer.classList.remove('bg-leaf-100');
                            iconContainer.classList.add('bg-leaf-200');
                        }
                        
                        const icon = badge.querySelector('.text-leaf-400');
                        if (icon) {
                            icon.classList.remove('text-leaf-400');
                            icon.classList.add('text-leaf-900');
                        }
                    }
                });
            }
        }
    }
}


function fetchUserGoals(user) {
    
    console.log('Fetching goals for', user.firstName);
    
    
    const goalsContent = document.getElementById('goals-content');
    if (goalsContent && user.userType === 'mentor') {
        const goalElements = goalsContent.querySelectorAll('.bg-white.rounded-2xl');
        
        if (goalElements.length >= 2) {
            
            const firstGoal = goalElements[0];
            if (firstGoal) {
                const title = firstGoal.querySelector('h3');
                const description = firstGoal.querySelector('p.text-leaf-600.text-sm');
                const status = firstGoal.querySelector('.bg-sun-200');
                const progress = firstGoal.querySelector('.bg-sun-500');
                const progressText = firstGoal.querySelector('span.font-semibold');
                
                if (title) title.textContent = 'Help 5 students with interview prep';
                if (description) description.textContent = 'Guide students through technical interview practice sessions';
                if (progress) progress.style.width = '60%';
                if (progressText) progressText.textContent = '3/5 completed';
            }
            
            
            const secondGoal = goalElements[1];
            if (secondGoal) {
                const title = secondGoal.querySelector('h3');
                const description = secondGoal.querySelector('p.text-leaf-600.text-sm');
                
                if (title) title.textContent = 'Create learning resources';
                if (description) description.textContent = 'Develop tutorials and guides for students in your area of expertise';
            }
        }
    }
    
    
    const goalDetailLinks = document.querySelectorAll('#goals-content a');
    goalDetailLinks.forEach(link => {
        link.addEventListener('click', function() {
            const goalName = this.closest('div.bg-white').querySelector('h3').textContent;
            showNotification(`Viewing details for goal: ${goalName}`, 'info');
        });
    });
}


function fetchRelevantCommunities(user) {
    console.log('Fetching communities for', user.firstName);
    
}


function showNotification(message, type = 'info') {
    const notification = document.createElement('div');
    notification.className = `fixed bottom-4 right-4 p-4 rounded-2xl shadow-lg max-w-md z-50 ${
        type === 'info' ? 'bg-leaf-950 text-white' : 
        type === 'success' ? 'bg-leaf-800 text-white' : 
        type === 'warning' ? 'bg-sun-900 text-white' : 
        'bg-red-600 text-white'
    }`;
    
    notification.innerHTML = `
        <div class="flex items-center">
            <i class="fas ${
                type === 'info' ? 'fa-info-circle' : 
                type === 'success' ? 'fa-check-circle' : 
                type === 'warning' ? 'fa-exclamation-triangle' : 
                'fa-times-circle'
            } mr-3 text-xl"></i>
            <div>${escapeHtml(message)}</div>
            <button class="ml-auto pl-4 text-white hover:text-sun-400" aria-label="Close" onclick="this.parentElement.parentElement.remove()">
                <i class="fas fa-times"></i>
            </button>
        </div>
    `;
    
    document.body.appendChild(notification);
    
    
    setTimeout(() => {
        notification.remove();
    }, 5000);
}
